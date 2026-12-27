"""Comprehensive unit tests for PersonaRAG Python backend modules (run with unittest or pytest)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from server.app.auth.api_keys import generate_api_key, verify_api_key_hash
from server.app.core.config import Settings
from server.app.graph.neo4j_experimental import ExperimentalNeo4jGraph
from server.app.ingestion.chunker import (
    TextChunk,
    chunk_paragraph_token_aware,
    chunk_sections_heading_page_aware,
)
from server.app.ingestion.docling_extractor import DoclingSection
from server.app.ingestion.entity_extractor import extract_document_graph
from server.app.rate_limit.redis_limiter import ScopedRedisRateLimiter
from server.app.retrieval.hybrid import fuse_hybrid_scores
from server.app.retrieval.vector_store import (
    FAISSVectorStore,
    PineconeVectorStore,
    VectorHit,
    create_vector_store,
)
from server.app.verifier.faithfulness import verify_faithfulness


def _make_chunk(cid: str, org_id: str, kb_id: str, content: str, doc_id: str = "doc_1") -> TextChunk:
  return TextChunk(
      chunk_id=cid,
      doc_id=doc_id,
      kb_id=kb_id,
      org_id=org_id,
      chunk_index=0,
      content=content,
      token_count=len(content.split()),
      page_number=1,
      section="Section",
      source_filename="test.md",
  )


class _FakePineconeIndex:
  def __init__(self):
    self.upserted = []
    self.deleted = []
    self.last_query = None

  def upsert(self, vectors, namespace):
    self.upserted.append((namespace, vectors))

  def delete(self, namespace, filter):
    self.deleted.append((namespace, filter))

  def query(self, namespace, vector, top_k, include_metadata, filter):
    self.last_query = (namespace, filter, top_k)
    return {
        "matches": [
            {
                "id": "c_ok",
                "score": 0.91,
                "metadata": {
                    "org_id": "org_a",
                    "kb_id": "kb_1",
                    "doc_id": "d1",
                    "content": "Authorized content",
                    "source_filename": "a.md",
                    "page_number": 1,
                    "section": "Intro",
                    "token_count": 2,
                    "chunk_index": 0,
                },
            },
            {
                "id": "c_leak",
                "score": 0.99,
                "metadata": {
                    "org_id": "org_other",
                    "kb_id": "kb_1",
                    "doc_id": "d2",
                    "content": "Cross-tenant data",
                },
            },
            {
                "id": "c_wrong_kb",
                "score": 0.95,
                "metadata": {
                    "org_id": "org_a",
                    "kb_id": "kb_other",
                    "doc_id": "d3",
                    "content": "Other KB data",
                },
            },
        ]
    }

  def describe_index_stats(self):
    return {"total_vector_count": 1}


class _FakeNeo4jResult:
  def __init__(self, rows):
    self._rows = rows

  def single(self):
    return self._rows[0] if self._rows else None

  def __iter__(self):
    return iter(self._rows)


class _FakeNeo4jSession:
  def __init__(self, log):
    self._log = log

  def __enter__(self):
    return self

  def __exit__(self, *_args):
    return False

  def run(self, query, **params):
    self._log.append((query, params))
    if "RETURN 1 AS ok" in query:
      return _FakeNeo4jResult([{"ok": 1}])
    if "AS relationships" in query:
      return _FakeNeo4jResult([{"docs": 2, "entities": 4, "relationships": 6}])
    if "CO_OCCURS_WITH" in query and "RETURN" in query:
      return _FakeNeo4jResult([
          {
              "source": "FastAPI",
              "target": "MySQL",
              "relation": "CO_OCCURS_WITH",
              "weight": 2,
              "doc_id": "d1",
              "kb_id": params.get("kb_id"),
          }
      ])
    if "AS document_count" in query:
      return _FakeNeo4jResult([
          {
              "name": "FAISS",
              "entity_type": "technology",
              "document_count": 2,
              "documents": ["a.pdf", "b.md"],
          }
      ])
    return _FakeNeo4jResult([{"deleted_docs": 1}])


class _FakeNeo4jDriver:
  def __init__(self):
    self.queries = []

  def session(self):
    return _FakeNeo4jSession(self.queries)

  def close(self):
    pass


class TestPersonaRAGBackend(unittest.TestCase):
  def test_chunking_heading_page_aware_200_30(self):
    text = " ".join([f"word{i}" for i in range(420)])
    sections = [DoclingSection(title="Intro", content=text, page_number=2)]
    chunks = chunk_sections_heading_page_aware("d1", "kb1", "org1", "doc.pdf", sections, 200, 30)
    self.assertGreaterEqual(len(chunks), 3)
    self.assertEqual(chunks[0].page_number, 2)
    self.assertEqual(chunks[0].section, "Intro")
    self.assertLessEqual(chunks[0].token_count, 205)

  def test_chunking_paragraph_batch_strategy(self):
    para = " ".join(["token"] * 80)
    raw = f"{para}\n\n{para}\n\n{para}"
    chunks = chunk_paragraph_token_aware("d2", "kb1", "org1", "batch.md", raw, 200, 30)
    self.assertGreaterEqual(len(chunks), 2)

  def test_faiss_persistence_and_tenant_kb_isolation(self):
    with tempfile.TemporaryDirectory() as tmpdir:
      index_path = str(Path(tmpdir) / "faiss.index")
      store = FAISSVectorStore(index_path=index_path, persist=True)
      store.upsert(
          [
              _make_chunk("c1", "org_a", "kb_a", "alpha faiss vector", doc_id="d1"),
              _make_chunk("c2", "org_a", "kb_b", "alpha other kb", doc_id="d2"),
              _make_chunk("c3", "org_b", "kb_a", "beta secret vector", doc_id="d3"),
          ],
          [[1.0, 0.0], [1.0, 0.0], [1.0, 0.0]],
      )

      # Reload from disk and verify persistence + tenant/KB isolation
      reloaded = FAISSVectorStore(index_path=index_path, persist=True)
      hits = reloaded.search("org_a", [1.0, 0.0], kb_ids=["kb_a"], top_k=5)
      self.assertEqual(len(hits), 1)
      self.assertEqual(hits[0].chunk.chunk_id, "c1")
      self.assertEqual(reloaded.delete_document("org_a", "d1"), 1)
      self.assertEqual(reloaded.count("org_a"), 1)
      self.assertEqual(reloaded.delete_knowledge_base("org_a", "kb_b"), 1)
      self.assertEqual(reloaded.count("org_a"), 0)

  def test_pinecone_batching_namespace_and_defense_in_depth_isolation(self):
    store = create_vector_store(Settings(vector_db_provider="pinecone"))
    self.assertIsInstance(store, PineconeVectorStore)
    self.assertFalse(store.is_configured())

    configured = PineconeVectorStore(api_key="test-key", host="https://example.pinecone.io")
    fake_index = _FakePineconeIndex()
    configured._index = fake_index

    chunks = [_make_chunk(f"c{i}", "org_a", "kb_1", f"content {i}") for i in range(105)]
    vecs = [[0.1, 0.2] for _ in chunks]
    self.assertEqual(configured.upsert(chunks, vecs), 105)
    self.assertEqual(len(fake_index.upserted), 2)
    self.assertEqual(fake_index.upserted[0][0], "org_org_a")

    hits = configured.search("org_a", [0.1, 0.2], kb_ids=["kb_1"], top_k=10)
    self.assertEqual([h.chunk.chunk_id for h in hits], ["c_ok"])
    self.assertEqual(fake_index.last_query[0], "org_org_a")
    self.assertEqual(fake_index.last_query[1], {"org_id": {"$eq": "org_a"}, "kb_id": {"$in": ["kb_1"]}})

    configured.delete_document("org_a", "d1")
    configured.delete_knowledge_base("org_a", "kb_1")
    self.assertEqual(len(fake_index.deleted), 2)
    self.assertEqual(configured.health_check()["status"], "up")

  def test_neo4j_entity_extraction_and_tenant_kb_isolation(self):
    entities, rels = extract_document_graph([
        "PersonaRAG uses FastAPI, MySQL, Redis, FAISS, and Pinecone with OpenAI GPT-4.1.",
        "Optional Neo4j tracks entities across FastAPI and FAISS documents using RAG.",
    ])
    names = {e.name for e in entities}
    self.assertIn("FastAPI", names)
    self.assertIn("FAISS", names)
    self.assertIn("Pinecone", names)
    self.assertIn("Neo4j", names)
    self.assertTrue(any(r.relation == "CO_OCCURS_WITH" for r in rels))

    graph = ExperimentalNeo4jGraph(uri="bolt://neo4j:7687", user="neo4j", password="pw", enabled=True)
    fake_driver = _FakeNeo4jDriver()
    graph._driver = fake_driver
    graph._constraints_initialized = True

    counts = graph.upsert_document_graph("org_1", "kb_1", "d1", "doc1.pdf", [], entities, rels)
    self.assertEqual(counts["entities_indexed"], len(entities))

    edges = graph.find_related_entities("org_1", "kb_1", "FastAPI")
    self.assertEqual(len(edges), 1)
    self.assertEqual(edges[0].kb_id, "kb_1")

    cross = graph.get_cross_document_entities("org_1", "kb_1", min_docs=2)
    self.assertEqual(cross[0].name, "FAISS")

    stats = graph.get_graph_stats("org_1", "kb_1")
    self.assertEqual(stats["documents"], 2)

    deleted = graph.delete_document_entities("org_1", "kb_1", "d1")
    self.assertEqual(deleted, 1)

    # Confirm every Cypher statement carries org_id and kb_id parameters
    for query, params in fake_driver.queries:
      if "org_id" in query:
        self.assertEqual(params.get("org_id"), "org_1")
        self.assertEqual(params.get("kb_id"), "kb_1")

  def test_hybrid_fusion_weights_and_candidate_limit(self):
    dense_hits = [
        VectorHit(chunk=_make_chunk(f"c{i}", "org1", "kb1", f"doc {i}"), score=1.0 - (i * 0.02))
        for i in range(25)
    ]
    bm25_hits = [(h.chunk, float(25 - idx)) for idx, h in enumerate(dense_hits)]
    fused = fuse_hybrid_scores(dense_hits, bm25_hits, dense_weight=0.6, candidate_k=21)
    self.assertEqual(len(fused), 21)
    self.assertAlmostEqual(fused[0].fused_score, 1.0, places=4)

  def test_api_key_generation_and_verification(self):
    secret, prefix, key_hash = generate_api_key()
    self.assertTrue(secret.startswith("prag_live_"))
    self.assertTrue(verify_api_key_hash(secret, key_hash))
    self.assertFalse(verify_api_key_hash(secret + "x", key_hash))
    self.assertEqual(secret[:14], prefix)

  def test_scoped_rate_limiter_10_rpm(self):
    limiter = ScopedRedisRateLimiter(redis_client=None, limit_rpm=10, window_sec=60)
    for i in range(10):
      dec = limiter.check("u1", "k1", "kb1", "a1", now=1000.0 + i)
      self.assertTrue(dec.allowed)
    blocked = limiter.check("u1", "k1", "kb1", "a1", now=1015.0)
    self.assertFalse(blocked.allowed)
    other_kb = limiter.check("u1", "k1", "kb2", "a1", now=1015.0)
    self.assertTrue(other_kb.allowed)
    recovered = limiter.check("u1", "k1", "kb1", "a1", now=1061.0)
    self.assertTrue(recovered.allowed)

  def test_faithfulness_verifier(self):
    result = verify_faithfulness(
        "PersonaRAG uses FAISS and BM25 for hybrid retrieval over documents.",
        ["PersonaRAG combines FAISS dense search and BM25 for hybrid retrieval over documents."],
    )
    self.assertEqual(result["support_rate"], 1.0)


if __name__ == "__main__":
  unittest.main()
