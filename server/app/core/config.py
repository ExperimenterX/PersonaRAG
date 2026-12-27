"""Central configuration for the PersonaRAG FastAPI backend."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
  # Application
  app_env: str = field(default_factory=lambda: os.getenv("APP_ENV", "development"))
  cors_origins: str = field(default_factory=lambda: os.getenv("CORS_ORIGINS", "http://localhost:3000"))
  allow_dev_org_header: bool = field(
      default_factory=lambda: os.getenv("ALLOW_DEV_ORG_HEADER", "true").lower() == "true"
  )
  upload_max_bytes: int = field(
      default_factory=lambda: int(os.getenv("UPLOAD_MAX_BYTES", str(20 * 1024 * 1024)))
  )

  # MySQL (Users, Knowledge Bases, Assistants, API Keys, Documents, Chunks, Usage)
  mysql_url: str = field(default_factory=lambda: os.getenv("MYSQL_URL", ""))

  # Redis (Scoped rate limiting: 10 req/min per user/API key, KB, assistant)
  redis_url: str = field(default_factory=lambda: os.getenv("REDIS_URL", ""))
  rate_limit_rpm: int = field(default_factory=lambda: int(os.getenv("RATE_LIMIT_RPM", "10")))

  # Google OAuth
  google_client_id: str = field(default_factory=lambda: os.getenv("GOOGLE_CLIENT_ID", ""))
  google_client_secret: str = field(default_factory=lambda: os.getenv("GOOGLE_CLIENT_SECRET", ""))

  # Ingestion & Chunking (200 tokens, 30-token overlap ~= 15%)
  chunk_size_tokens: int = field(default_factory=lambda: int(os.getenv("CHUNK_SIZE_TOKENS", "200")))
  chunk_overlap_tokens: int = field(default_factory=lambda: int(os.getenv("CHUNK_OVERLAP_TOKENS", "30")))

  # Retrieval & Reranking
  embed_model: str = field(default_factory=lambda: os.getenv("EMBED_MODEL", "intfloat/e5-base-v2"))
  reranker_model: str = field(default_factory=lambda: os.getenv("RERANKER_MODEL", "BAAI/bge-reranker-base"))
  dense_weight: float = field(default_factory=lambda: float(os.getenv("DENSE_WEIGHT", "0.6")))
  retrieval_candidate_k: int = field(default_factory=lambda: int(os.getenv("RETRIEVAL_CANDIDATE_K", "21")))
  rerank_top_k: int = field(default_factory=lambda: int(os.getenv("RERANK_TOP_K", "5")))

  # Vector Database Provider Abstraction: "faiss" (local) or "pinecone" (optional cloud)
  vector_db_provider: str = field(
      default_factory=lambda: os.getenv("VECTOR_DB_PROVIDER", "faiss").lower()
  )
  faiss_index_path: str = field(
      default_factory=lambda: os.getenv("FAISS_INDEX_PATH", "server/artifacts/faiss.index")
  )
  pinecone_api_key: str = field(default_factory=lambda: os.getenv("PINECONE_API_KEY", ""))
  pinecone_index_name: str = field(default_factory=lambda: os.getenv("PINECONE_INDEX_NAME", "personarag"))
  pinecone_host: str = field(default_factory=lambda: os.getenv("PINECONE_HOST", ""))
  pinecone_namespace_prefix: str = field(
      default_factory=lambda: os.getenv("PINECONE_NAMESPACE_PREFIX", "org")
  )

  # Answer Generation (Primary: OpenAI GPT-4.1)
  openai_api_key: str = field(default_factory=lambda: os.getenv("OPENAI_API_KEY", ""))
  openai_model: str = field(default_factory=lambda: os.getenv("OPENAI_MODEL", "gpt-4.1"))

  # Experimental Neo4j Graph Storage (optional extension to similarity retrieval)
  neo4j_enabled: bool = field(
      default_factory=lambda: os.getenv("NEO4J_ENABLED", "false").lower() == "true"
  )
  neo4j_uri: str = field(default_factory=lambda: os.getenv("NEO4J_URI", ""))
  neo4j_user: str = field(default_factory=lambda: os.getenv("NEO4J_USER", ""))
  neo4j_password: str = field(default_factory=lambda: os.getenv("NEO4J_PASSWORD", ""))


def get_settings() -> Settings:
  return Settings()
