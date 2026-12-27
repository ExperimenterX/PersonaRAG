"""Dense embedding provider using intfloat/e5-base-v2 with query/passage prefixes."""

from __future__ import annotations

from typing import List


class E5Embedder:
  def __init__(self, model_name: str = "intfloat/e5-base-v2"):
    self.model_name = model_name
    self._model = None

  def _load(self):
    if self._model is None:
      from sentence_transformers import SentenceTransformer  # type: ignore

      self._model = SentenceTransformer(self.model_name)
    return self._model

  def embed_passages(self, texts: List[str]) -> List[List[float]]:
    if not texts:
      return []
    model = self._load()
    prefixed = [f"passage: {t}" for t in texts]
    vectors = model.encode(prefixed, normalize_embeddings=True)
    return [v.tolist() for v in vectors]

  def embed_query(self, query: str) -> List[float]:
    model = self._load()
    vector = model.encode([f"query: {query}"], normalize_embeddings=True)[0]
    return vector.tolist()
