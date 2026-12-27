"""Optional pre-download script to cache retrieval and Docling models in Docker images."""

from __future__ import annotations

import os


def main() -> None:
  embed_model = os.getenv("EMBED_MODEL", "intfloat/e5-base-v2")
  reranker_model = os.getenv("RERANKER_MODEL", "BAAI/bge-reranker-base")

  print(f"[download_models] Caching embedding model: {embed_model}")
  from sentence_transformers import CrossEncoder, SentenceTransformer  # type: ignore

  SentenceTransformer(embed_model)
  print(f"[download_models] Caching reranker model: {reranker_model}")
  CrossEncoder(reranker_model)

  print("[download_models] Initializing Docling converter assets...")
  from docling.document_converter import DocumentConverter  # type: ignore

  DocumentConverter()
  print("[download_models] All models cached successfully.")


if __name__ == "__main__":
  main()
