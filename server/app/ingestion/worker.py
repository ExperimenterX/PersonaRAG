"""Batch ingestion worker combining Docling parsing, chunking, embeddings, and vector upsert."""

from __future__ import annotations

from pathlib import Path
from typing import List

from server.app.core.config import get_settings
from server.app.ingestion.chunker import (
    TextChunk,
    chunk_paragraph_token_aware,
    chunk_sections_heading_page_aware,
)
from server.app.ingestion.docling_extractor import DoclingExtractor
from server.app.retrieval.embeddings import E5Embedder
from server.app.retrieval.vector_store import VectorStoreBase


class IngestionWorker:
  def __init__(
      self,
      vector_store: VectorStoreBase,
      embedder: E5Embedder,
      extractor: DoclingExtractor | None = None,
  ):
    self.settings = get_settings()
    self.vector_store = vector_store
    self.embedder = embedder
    self.extractor = extractor or DoclingExtractor()

  def process_file(
      self,
      file_path: str | Path,
      doc_id: str,
      kb_id: str,
      org_id: str,
      strategy: str = "heading_page",
  ) -> List[TextChunk]:
    path = Path(file_path)
    sections = self.extractor.convert(path)

    if strategy == "paragraph_batch":
      raw_text = "\n\n".join(s.content for s in sections)
      chunks = chunk_paragraph_token_aware(
          doc_id=doc_id,
          kb_id=kb_id,
          org_id=org_id,
          source_filename=path.name,
          raw_text=raw_text,
          chunk_size_tokens=self.settings.chunk_size_tokens,
          overlap_tokens=self.settings.chunk_overlap_tokens,
      )
    else:
      chunks = chunk_sections_heading_page_aware(
          doc_id=doc_id,
          kb_id=kb_id,
          org_id=org_id,
          source_filename=path.name,
          sections=sections,
          chunk_size_tokens=self.settings.chunk_size_tokens,
          overlap_tokens=self.settings.chunk_overlap_tokens,
      )

    if chunks:
      vectors = self.embedder.embed_passages([c.content for c in chunks])
      self.vector_store.upsert(chunks, vectors)

    return chunks
