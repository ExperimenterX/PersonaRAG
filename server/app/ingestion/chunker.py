"""Heading- and page-aware chunker (200 tokens, 30-token overlap ~= 15%)
plus paragraph- and token-aware batch worker chunking strategy.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import List

from server.app.ingestion.docling_extractor import DoclingSection

DEFAULT_CHUNK_SIZE_TOKENS = 200
DEFAULT_CHUNK_OVERLAP_TOKENS = 30
TOKENS_PER_WORD_ESTIMATE = 1.3


@dataclass
class TextChunk:
  chunk_id: str
  doc_id: str
  kb_id: str
  org_id: str
  chunk_index: int
  content: str
  token_count: int
  page_number: int
  section: str
  source_filename: str


def estimate_tokens(text: str) -> int:
  words = [w for w in text.split() if w]
  if not words:
    return 0
  return max(1, math.ceil(len(words) * TOKENS_PER_WORD_ESTIMATE))


def _budget_to_words(token_budget: int) -> int:
  return max(1, int(token_budget // TOKENS_PER_WORD_ESTIMATE))


def chunk_sections_heading_page_aware(
    doc_id: str,
    kb_id: str,
    org_id: str,
    source_filename: str,
    sections: List[DoclingSection],
    chunk_size_tokens: int = DEFAULT_CHUNK_SIZE_TOKENS,
    overlap_tokens: int = DEFAULT_CHUNK_OVERLAP_TOKENS,
) -> List[TextChunk]:
  """Split Docling-extracted sections along heading and page boundaries."""
  window_words = _budget_to_words(chunk_size_tokens)
  overlap_words = min(window_words - 1, _budget_to_words(overlap_tokens))
  step = max(1, window_words - max(0, overlap_words))

  chunks: List[TextChunk] = []
  chunk_index = 0

  for section in sections:
    words = [w for w in section.content.split() if w]
    if not words:
      continue

    for start in range(0, len(words), step):
      slice_words = words[start : start + window_words]
      content = " ".join(slice_words).strip()
      if not content:
        continue

      chunks.append(
          TextChunk(
              chunk_id=f"chunk_{doc_id}_{chunk_index}",
              doc_id=doc_id,
              kb_id=kb_id,
              org_id=org_id,
              chunk_index=chunk_index,
              content=content,
              token_count=estimate_tokens(content),
              page_number=section.page_number or 1,
              section=section.title or f"Section {chunk_index + 1}",
              source_filename=source_filename,
          )
      )
      chunk_index += 1

      if start + window_words >= len(words):
        break

  return chunks


def chunk_paragraph_token_aware(
    doc_id: str,
    kb_id: str,
    org_id: str,
    source_filename: str,
    raw_text: str,
    chunk_size_tokens: int = DEFAULT_CHUNK_SIZE_TOKENS,
    overlap_tokens: int = DEFAULT_CHUNK_OVERLAP_TOKENS,
) -> List[TextChunk]:
  """Batch-worker strategy packing complete paragraphs within the 200-token limit
  and carrying a 30-token trailing overlap into the next chunk.
  """
  paragraphs = [p.strip() for p in raw_text.replace("\r\n", "\n").split("\n\n") if p.strip()]
  overlap_words = _budget_to_words(overlap_tokens)

  chunks: List[TextChunk] = []
  buffer: List[str] = []
  buffer_tokens = 0
  chunk_index = 0

  def flush(final: bool = False) -> None:
    nonlocal buffer, buffer_tokens, chunk_index
    text = "\n\n".join(buffer).strip()
    if not text:
      return
    chunks.append(
        TextChunk(
            chunk_id=f"chunk_{doc_id}_{chunk_index}",
            doc_id=doc_id,
            kb_id=kb_id,
            org_id=org_id,
            chunk_index=chunk_index,
            content=text,
            token_count=estimate_tokens(text),
            page_number=(chunk_index // 3) + 1,
            section=f"Batch Chunk {chunk_index + 1}",
            source_filename=source_filename,
        )
    )
    chunk_index += 1

    if final:
      buffer = []
      buffer_tokens = 0
      return

    tail = " ".join(text.split()[-overlap_words:])
    buffer = [tail] if tail else []
    buffer_tokens = estimate_tokens(tail)

  for para in paragraphs:
    para_tokens = estimate_tokens(para)
    if para_tokens > chunk_size_tokens:
      if buffer:
        flush(final=False)
      sub_section = DoclingSection(title="Paragraph", content=para, page_number=(chunk_index // 3) + 1)
      sub_chunks = chunk_sections_heading_page_aware(
          doc_id, kb_id, org_id, source_filename, [sub_section], chunk_size_tokens, overlap_tokens
      )
      for sc in sub_chunks:
        sc.chunk_id = f"chunk_{doc_id}_{chunk_index}"
        sc.chunk_index = chunk_index
        chunks.append(sc)
        chunk_index += 1
      buffer = []
      buffer_tokens = 0
      continue

    if buffer_tokens + para_tokens > chunk_size_tokens and buffer:
      flush(final=False)

    buffer.append(para)
    buffer_tokens += para_tokens

  if buffer:
    flush(final=True)

  return chunks
