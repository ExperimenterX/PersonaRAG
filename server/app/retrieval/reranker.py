"""Cross-encoder reranker using BAAI/bge-reranker-base (21 candidates -> top 5)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import List

from server.app.ingestion.chunker import TextChunk


@dataclass
class RerankedChunk:
  chunk: TextChunk
  fused_score: float
  dense_score: float
  bm25_score: float
  rerank_score: float


class BGEReranker:
  def __init__(self, model_name: str = "BAAI/bge-reranker-base"):
    self.model_name = model_name
    self._cross_encoder = None

  def _load(self):
    if self._cross_encoder is None:
      from sentence_transformers import CrossEncoder  # type: ignore

      self._cross_encoder = CrossEncoder(self.model_name)
    return self._cross_encoder

  def rerank(
      self,
      query: str,
      candidates: List[RerankedChunk],
      top_k: int = 5,
  ) -> List[RerankedChunk]:
    if not candidates:
      return []

    try:
      model = self._load()
      pairs = [(query, f"{c.chunk.section}\n{c.chunk.content}") for c in candidates]
      scores = model.predict(pairs)
      for cand, score in zip(candidates, scores):
        cand.rerank_score = float(score)
    except ImportError:
      # Fallback preserves fused score ordering when sentence-transformers isn't installed
      for cand in candidates:
        cand.rerank_score = cand.fused_score

    candidates.sort(key=lambda c: c.rerank_score, reverse=True)
    return candidates[:top_k]
