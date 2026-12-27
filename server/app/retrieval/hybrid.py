"""Weighted hybrid retrieval combining BM25 and dense search (0.6 dense weight),
retrieving 21 candidates and reranking to the top 5 with BAAI/bge-reranker-base.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from server.app.ingestion.chunker import TextChunk
from server.app.retrieval.bm25 import BM25Index
from server.app.retrieval.reranker import BGEReranker, RerankedChunk
from server.app.retrieval.vector_store import VectorHit


def fuse_hybrid_scores(
    dense_hits: List[VectorHit],
    bm25_hits: List[Tuple[TextChunk, float]],
    dense_weight: float = 0.6,
    candidate_k: int = 21,
) -> List[RerankedChunk]:
  bm25_weight = max(0.0, 1.0 - dense_weight)
  max_bm25 = max((score for _, score in bm25_hits), default=0.0)

  merged: Dict[str, RerankedChunk] = {}

  for hit in dense_hits:
    d_score = max(0.0, min(1.0, hit.score))
    merged[hit.chunk.chunk_id] = RerankedChunk(
        chunk=hit.chunk,
        dense_score=d_score,
        bm25_score=0.0,
        fused_score=d_score * dense_weight,
        rerank_score=0.0,
    )

  for chunk, raw_bm25 in bm25_hits:
    norm_bm25 = (raw_bm25 / max_bm25) if max_bm25 > 0.0 else 0.0
    if chunk.chunk_id in merged:
      item = merged[chunk.chunk_id]
      item.bm25_score = norm_bm25
      item.fused_score = (item.dense_score * dense_weight) + (norm_bm25 * bm25_weight)
    else:
      merged[chunk.chunk_id] = RerankedChunk(
          chunk=chunk,
          dense_score=0.0,
          bm25_score=norm_bm25,
          fused_score=norm_bm25 * bm25_weight,
          rerank_score=0.0,
      )

  ranked = sorted(merged.values(), key=lambda c: c.fused_score, reverse=True)
  return ranked[:candidate_k]


def retrieve_and_rerank(
    query: str,
    dense_hits: List[VectorHit],
    corpus_chunks: List[TextChunk],
    dense_weight: float = 0.6,
    candidate_k: int = 21,
    rerank_top_k: int = 5,
    reranker: Optional[BGEReranker] = None,
) -> List[RerankedChunk]:
  bm25_index = BM25Index(corpus_chunks)
  bm25_hits = bm25_index.search(query, top_k=candidate_k)
  candidates = fuse_hybrid_scores(
      dense_hits=dense_hits,
      bm25_hits=bm25_hits,
      dense_weight=dense_weight,
      candidate_k=candidate_k,
  )
  active_reranker = reranker or BGEReranker()
  return active_reranker.rerank(query=query, candidates=candidates, top_k=rerank_top_k)
