"""BM25Okapi lexical retriever for PersonaRAG hybrid search."""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Dict, List, Tuple

from server.app.ingestion.chunker import TextChunk


def tokenize(text: str) -> List[str]:
  return [t for t in re.sub(r"[^a-z0-9]+", " ", text.lower()).split() if t]


class BM25Index:
  def __init__(self, chunks: List[TextChunk], k1: float = 1.5, b: float = 0.75):
    self.chunks = chunks
    self.k1 = k1
    self.b = b
    self._docs = [tokenize(f"{c.section} {c.content}") for c in chunks]
    self._doc_lens = [len(d) for d in self._docs]
    self._avg_len = (sum(self._doc_lens) / len(self._doc_lens)) if self._doc_lens else 1.0
    self._df: Dict[str, int] = {}
    for doc in self._docs:
      for term in set(doc):
        self._df[term] = self._df.get(term, 0) + 1

  def _idf(self, term: str) -> float:
    n_docs = len(self.chunks)
    df = self._df.get(term, 0)
    return math.log(((n_docs - df + 0.5) / (df + 0.5)) + 1.0)

  def search(self, query: str, top_k: int = 21) -> List[Tuple[TextChunk, float]]:
    if not self.chunks:
      return []
    q_tokens = tokenize(query)
    scored: List[Tuple[TextChunk, float]] = []

    for chunk, doc, doc_len in zip(self.chunks, self._docs, self._doc_lens):
      counts = Counter(doc)
      score = 0.0
      for q in q_tokens:
        tf = counts.get(q, 0)
        if tf > 0:
          denom = tf + self.k1 * (1.0 - self.b + self.b * (doc_len / self._avg_len))
          score += self._idf(q) * ((tf * (self.k1 + 1.0)) / denom)
      scored.append((chunk, score))

    scored.sort(key=lambda item: item[1], reverse=True)
    return scored[:top_k]
