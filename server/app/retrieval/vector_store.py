"""Pluggable vector database abstraction supporting persistent local FAISS and optional Pinecone.

Both providers strictly enforce tenant (`org_id`) and knowledge base (`kb_id`) isolation.
"""

from __future__ import annotations

import json
import math
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence

from server.app.core.config import Settings, get_settings
from server.app.ingestion.chunker import TextChunk


@dataclass
class VectorHit:
  chunk: TextChunk
  score: float


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
  dot = sum(x * y for x, y in zip(a, b))
  norm_a = math.sqrt(sum(x * x for x in a))
  norm_b = math.sqrt(sum(y * y for y in b))
  if norm_a == 0.0 or norm_b == 0.0:
    return 0.0
  return max(0.0, min(1.0, dot / (norm_a * norm_b)))


class VectorStoreBase(ABC):
  provider: str

  @abstractmethod
  def upsert(self, chunks: List[TextChunk], vectors: List[List[float]]) -> int:
    raise NotImplementedError

  @abstractmethod
  def delete_document(self, org_id: str, doc_id: str) -> int:
    raise NotImplementedError

  @abstractmethod
  def delete_knowledge_base(self, org_id: str, kb_id: str) -> int:
    raise NotImplementedError

  @abstractmethod
  def search(
      self,
      org_id: str,
      query_vector: List[float],
      kb_ids: Optional[List[str]] = None,
      top_k: int = 21,
  ) -> List[VectorHit]:
    raise NotImplementedError

  @abstractmethod
  def health_check(self) -> Dict[str, object]:
    raise NotImplementedError


class FAISSVectorStore(VectorStoreBase):
  """Local FAISS vector store using IndexFlatIP with disk persistence.

  Persists the binary FAISS index (`index_path`) and metadata/vector sidecar
  (`index_path.meta.json`) so indexed vectors survive container restarts.
  Falls back to pure-Python cosine similarity if `faiss-cpu` is absent.
  """

  provider = "faiss"

  def __init__(self, index_path: str = "server/artifacts/faiss.index", persist: bool = True):
    self.index_path = Path(index_path)
    self.meta_path = Path(f"{index_path}.meta.json")
    self.persist = persist
    self._records: Dict[str, tuple[TextChunk, List[float]]] = {}
    self._faiss_index = None
    self._faiss_ids: List[str] = []
    if self.persist:
      self._load_from_disk()

  def _load_from_disk(self) -> None:
    if not self.meta_path.exists():
      return
    try:
      payload = json.loads(self.meta_path.read_text(encoding="utf-8"))
      records: Dict[str, tuple[TextChunk, List[float]]] = {}
      for cid, item in payload.items():
        chunk = TextChunk(**item["chunk"])
        vec = [float(x) for x in item["vector"]]
        records[cid] = (chunk, vec)
      self._records = records
      self._rebuild_faiss_index(save=False)
    except Exception:
      self._records = {}

  def _save_to_disk(self) -> None:
    if not self.persist:
      return
    self.index_path.parent.mkdir(parents=True, exist_ok=True)
    serializable = {
        cid: {"chunk": asdict(chunk), "vector": vec}
        for cid, (chunk, vec) in self._records.items()
    }
    self.meta_path.write_text(json.dumps(serializable), encoding="utf-8")
    if self._faiss_index is not None:
      try:
        import faiss  # type: ignore

        faiss.write_index(self._faiss_index, str(self.index_path))
      except ImportError:
        pass

  def _rebuild_faiss_index(self, save: bool = True) -> None:
    if not self._records:
      self._faiss_index = None
      self._faiss_ids = []
      if save:
        self._save_to_disk()
      return
    try:
      import faiss  # type: ignore
      import numpy as np  # type: ignore

      ids = list(self._records.keys())
      matrix = np.array([self._records[i][1] for i in ids], dtype="float32")
      faiss.normalize_L2(matrix)
      index = faiss.IndexFlatIP(matrix.shape[1])
      index.add(matrix)
      self._faiss_index = index
      self._faiss_ids = ids
    except ImportError:
      self._faiss_index = None
      self._faiss_ids = []
    if save:
      self._save_to_disk()

  def upsert(self, chunks: List[TextChunk], vectors: List[List[float]]) -> int:
    if len(chunks) != len(vectors):
      raise ValueError("chunks and vectors must have the same length")
    for chunk, vec in zip(chunks, vectors):
      self._records[chunk.chunk_id] = (chunk, [float(v) for v in vec])
    self._rebuild_faiss_index(save=True)
    return len(chunks)

  def delete_document(self, org_id: str, doc_id: str) -> int:
    if not org_id:
      raise ValueError("org_id is mandatory for delete_document")
    to_remove = [
        cid for cid, (chunk, _) in self._records.items()
        if chunk.org_id == org_id and chunk.doc_id == doc_id
    ]
    for cid in to_remove:
      self._records.pop(cid, None)
    if to_remove:
      self._rebuild_faiss_index(save=True)
    return len(to_remove)

  def delete_knowledge_base(self, org_id: str, kb_id: str) -> int:
    if not org_id:
      raise ValueError("org_id is mandatory for delete_knowledge_base")
    to_remove = [
        cid for cid, (chunk, _) in self._records.items()
        if chunk.org_id == org_id and chunk.kb_id == kb_id
    ]
    for cid in to_remove:
      self._records.pop(cid, None)
    if to_remove:
      self._rebuild_faiss_index(save=True)
    return len(to_remove)

  def search(
      self,
      org_id: str,
      query_vector: List[float],
      kb_ids: Optional[List[str]] = None,
      top_k: int = 21,
  ) -> List[VectorHit]:
    if not org_id:
      raise ValueError("org_id is mandatory for tenant-isolated vector search")

    hits: List[VectorHit] = []
    if self._faiss_index is not None:
      import faiss  # type: ignore
      import numpy as np  # type: ignore

      q = np.array([query_vector], dtype="float32")
      faiss.normalize_L2(q)
      probe = min(len(self._faiss_ids), max(top_k * 4, 64))
      distances, indices = self._faiss_index.search(q, probe)
      for dist, idx in zip(distances[0], indices[0]):
        if idx < 0 or idx >= len(self._faiss_ids):
          continue
        chunk, _ = self._records[self._faiss_ids[idx]]
        if chunk.org_id != org_id:
          continue
        if kb_ids and chunk.kb_id not in kb_ids:
          continue
        hits.append(VectorHit(chunk=chunk, score=max(0.0, min(1.0, float(dist)))))
      return hits[:top_k]

    for chunk, vec in self._records.values():
      if chunk.org_id != org_id:
        continue
      if kb_ids and chunk.kb_id not in kb_ids:
        continue
      hits.append(VectorHit(chunk=chunk, score=_cosine_similarity(query_vector, vec)))

    hits.sort(key=lambda h: h.score, reverse=True)
    return hits[:top_k]

  def count(self, org_id: Optional[str] = None) -> int:
    if not org_id:
      return len(self._records)
    return sum(1 for chunk, _ in self._records.values() if chunk.org_id == org_id)

  def health_check(self) -> Dict[str, object]:
    return {
        "provider": "faiss",
        "status": "up",
        "configured": True,
        "native_faiss_loaded": self._faiss_index is not None or len(self._records) == 0,
        "indexed_vectors": len(self._records),
        "index_path": str(self.index_path),
    }


class PineconeVectorStore(VectorStoreBase):
  """Optional managed Pinecone vector database provider.

  Supports both direct `PINECONE_HOST` and index lookup by `PINECONE_INDEX_NAME`.
  Enforces strict tenant isolation using per-org namespaces plus metadata filters
  on `org_id` and `kb_id`.
  """

  provider = "pinecone"
  UPSERT_BATCH_SIZE = 100

  def __init__(
      self,
      api_key: str,
      index_name: str = "personarag",
      host: str = "",
      namespace_prefix: str = "org",
  ):
    self.api_key = api_key
    self.index_name = index_name
    self.host = host.strip().rstrip("/")
    self.namespace_prefix = namespace_prefix
    self._index = None

  def is_configured(self) -> bool:
    return bool(self.api_key and (self.host or self.index_name))

  def _namespace(self, org_id: str) -> str:
    return f"{self.namespace_prefix}_{org_id}"

  def _get_index(self):
    if not self.is_configured():
      raise RuntimeError(
          "Pinecone is not configured. Set PINECONE_API_KEY and PINECONE_HOST (or PINECONE_INDEX_NAME)."
      )
    if self._index is None:
      from pinecone import Pinecone  # type: ignore

      pc = Pinecone(api_key=self.api_key)
      if self.host:
        self._index = pc.Index(host=self.host)
      else:
        self._index = pc.Index(self.index_name)
    return self._index

  def upsert(self, chunks: List[TextChunk], vectors: List[List[float]]) -> int:
    if len(chunks) != len(vectors):
      raise ValueError("chunks and vectors must have the same length")
    index = self._get_index()
    grouped: Dict[str, List[dict]] = {}
    for chunk, vec in zip(chunks, vectors):
      if not chunk.org_id:
        raise ValueError("org_id is mandatory on every chunk upserted to Pinecone")
      grouped.setdefault(chunk.org_id, []).append({
          "id": chunk.chunk_id,
          "values": [float(v) for v in vec],
          "metadata": {
              "org_id": chunk.org_id,
              "kb_id": chunk.kb_id,
              "doc_id": chunk.doc_id,
              "chunk_index": chunk.chunk_index,
              "section": chunk.section,
              "page_number": chunk.page_number,
              "source_filename": chunk.source_filename,
              "content": chunk.content,
              "token_count": chunk.token_count,
          },
      })

    for org_id, items in grouped.items():
      namespace = self._namespace(org_id)
      for start in range(0, len(items), self.UPSERT_BATCH_SIZE):
        batch = items[start : start + self.UPSERT_BATCH_SIZE]
        index.upsert(vectors=batch, namespace=namespace)
    return len(chunks)

  def delete_document(self, org_id: str, doc_id: str) -> int:
    if not org_id:
      raise ValueError("org_id is mandatory for delete_document")
    index = self._get_index()
    index.delete(
        namespace=self._namespace(org_id),
        filter={"org_id": {"$eq": org_id}, "doc_id": {"$eq": doc_id}},
    )
    return 1

  def delete_knowledge_base(self, org_id: str, kb_id: str) -> int:
    if not org_id:
      raise ValueError("org_id is mandatory for delete_knowledge_base")
    index = self._get_index()
    index.delete(
        namespace=self._namespace(org_id),
        filter={"org_id": {"$eq": org_id}, "kb_id": {"$eq": kb_id}},
    )
    return 1

  def search(
      self,
      org_id: str,
      query_vector: List[float],
      kb_ids: Optional[List[str]] = None,
      top_k: int = 21,
  ) -> List[VectorHit]:
    if not org_id:
      raise ValueError("org_id is mandatory for tenant-isolated vector search")
    index = self._get_index()
    meta_filter: Dict[str, object] = {"org_id": {"$eq": org_id}}
    if kb_ids:
      meta_filter["kb_id"] = {"$in": kb_ids}

    response = index.query(
        namespace=self._namespace(org_id),
        vector=[float(v) for v in query_vector],
        top_k=top_k,
        include_metadata=True,
        filter=meta_filter,
    )
    hits: List[VectorHit] = []
    for match in response.get("matches", []):
      meta = match.get("metadata") or {}
      # Defense-in-depth tenant & KB check on returned payloads
      if meta.get("org_id") != org_id:
        continue
      if kb_ids and meta.get("kb_id") not in kb_ids:
        continue
      chunk = TextChunk(
          chunk_id=str(match.get("id", "")),
          doc_id=str(meta.get("doc_id", "")),
          kb_id=str(meta.get("kb_id", "")),
          org_id=org_id,
          chunk_index=int(meta.get("chunk_index", 0)),
          content=str(meta.get("content", "")),
          token_count=int(meta.get("token_count", 0)),
          page_number=int(meta.get("page_number", 1)),
          section=str(meta.get("section", "")),
          source_filename=str(meta.get("source_filename", "")),
      )
      hits.append(VectorHit(chunk=chunk, score=max(0.0, min(1.0, float(match.get("score", 0.0))))))
    return hits

  def health_check(self) -> Dict[str, object]:
    if not self.is_configured():
      return {
          "provider": "pinecone",
          "status": "unconfigured",
          "configured": False,
          "index_name": self.index_name,
      }
    try:
      index = self._get_index()
      stats = index.describe_index_stats()
      total = stats.get("total_vector_count") if isinstance(stats, dict) else getattr(stats, "total_vector_count", None)
      return {
          "provider": "pinecone",
          "status": "up",
          "configured": True,
          "index_name": self.index_name,
          "indexed_vectors": total,
      }
    except Exception as err:
      return {
          "provider": "pinecone",
          "status": "error",
          "configured": True,
          "error": str(err)[:160],
      }


def create_vector_store(settings: Optional[Settings] = None, persist: bool = True) -> VectorStoreBase:
  cfg = settings or get_settings()
  if cfg.vector_db_provider == "pinecone":
    return PineconeVectorStore(
        api_key=cfg.pinecone_api_key,
        index_name=cfg.pinecone_index_name,
        host=cfg.pinecone_host,
        namespace_prefix=cfg.pinecone_namespace_prefix,
    )
  return FAISSVectorStore(index_path=cfg.faiss_index_path, persist=persist)
