"""Sentence-level lexical faithfulness verifier for grounded RAG answers."""

from __future__ import annotations

import re
from typing import Dict, List


def _tokenize(text: str) -> List[str]:
  return [t for t in re.sub(r"[^a-z0-9]+", " ", text.lower()).split() if t]


def verify_faithfulness(
    answer: str,
    context_texts: List[str],
    min_sentence_len: int = 5,
    overlap_threshold: float = 0.35,
) -> Dict[str, object]:
  ctx_tokens = set(_tokenize(" ".join(context_texts)))
  sentences = [s.strip() for s in re.split(r"[.!?]+", answer) if s.strip()]
  if not sentences:
    return {"support_rate": 1.0, "total_sentences": 0, "supported_sentences": 0}

  total = 0
  supported = 0
  for sent in sentences:
    tokens = _tokenize(sent)
    if len(tokens) < min_sentence_len:
      continue
    total += 1
    if not ctx_tokens:
      continue
    overlap = sum(1 for tok in tokens if tok in ctx_tokens)
    if (overlap / len(tokens)) >= overlap_threshold:
      supported += 1

  if total == 0:
    return {"support_rate": 0.85, "total_sentences": 0, "supported_sentences": 0}

  return {
      "support_rate": round(supported / total, 2),
      "total_sentences": total,
      "supported_sentences": supported,
  }
