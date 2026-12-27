"""SQLAlchemy 2.0 ORM models matching server/db/schema.sql for MySQL 8.0."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
  pass


class UserModel(Base):
  __tablename__ = "users"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
  name: Mapped[str] = mapped_column(String(255), nullable=False)
  oauth_provider: Mapped[str] = mapped_column(String(32), default="google")
  oauth_subject: Mapped[str | None] = mapped_column(String(255), nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class KnowledgeBaseModel(Base):
  __tablename__ = "knowledge_bases"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  owner_user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
  name: Mapped[str] = mapped_column(String(255), nullable=False)
  description: Mapped[str | None] = mapped_column(Text, nullable=True)
  embedding_model: Mapped[str] = mapped_column(String(128), default="intfloat/e5-base-v2")
  vector_provider: Mapped[str] = mapped_column(String(16), default="faiss")
  cloud_sync_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AssistantModel(Base):
  __tablename__ = "assistants"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  owner_user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
  name: Mapped[str] = mapped_column(String(255), nullable=False)
  system_instructions: Mapped[str] = mapped_column(Text, nullable=False)
  model: Mapped[str] = mapped_column(String(64), default="gpt-4.1")
  temperature: Mapped[float] = mapped_column(Numeric(3, 2), default=0.2)
  dense_weight: Mapped[float] = mapped_column(Numeric(3, 2), default=0.6)
  candidate_k: Mapped[int] = mapped_column(Integer, default=21)
  rerank_top_k: Mapped[int] = mapped_column(Integer, default=5)
  public_access: Mapped[bool] = mapped_column(Boolean, default=False)
  public_token: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
  updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AssistantKnowledgeBaseModel(Base):
  __tablename__ = "assistant_knowledge_bases"

  assistant_id: Mapped[str] = mapped_column(ForeignKey("assistants.id", ondelete="CASCADE"), primary_key=True)
  kb_id: Mapped[str] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="CASCADE"), primary_key=True)


class DocumentModel(Base):
  __tablename__ = "documents"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  kb_id: Mapped[str] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="CASCADE"), nullable=False)
  owner_user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
  filename: Mapped[str] = mapped_column(String(255), nullable=False)
  file_type: Mapped[str] = mapped_column(String(32), nullable=False)
  content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
  status: Mapped[str] = mapped_column(String(16), default="uploaded")
  chunk_count: Mapped[int] = mapped_column(Integer, default=0)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ChunkModel(Base):
  __tablename__ = "chunks"

  id: Mapped[str] = mapped_column(String(96), primary_key=True)
  doc_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
  kb_id: Mapped[str] = mapped_column(String(64), nullable=False)
  owner_user_id: Mapped[str] = mapped_column(String(64), nullable=False)
  chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
  section: Mapped[str | None] = mapped_column(String(255), nullable=True)
  page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
  token_count: Mapped[int] = mapped_column(Integer, nullable=False)
  content: Mapped[str] = mapped_column(Text, nullable=False)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ApiKeyModel(Base):
  __tablename__ = "api_keys"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  owner_user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
  name: Mapped[str] = mapped_column(String(255), nullable=False)
  key_prefix: Mapped[str] = mapped_column(String(24), nullable=False)
  key_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
  scopes_json: Mapped[str] = mapped_column(Text, nullable=False)
  rate_limit_rpm: Mapped[int] = mapped_column(Integer, default=10)
  status: Mapped[str] = mapped_column(String(16), default="active")
  last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class UsageRecordModel(Base):
  __tablename__ = "usage_records"

  id: Mapped[str] = mapped_column(String(64), primary_key=True)
  owner_user_id: Mapped[str] = mapped_column(String(64), nullable=False)
  assistant_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
  kb_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
  api_key_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
  model: Mapped[str] = mapped_column(String(64), nullable=False)
  tokens_in: Mapped[int] = mapped_column(Integer, default=0)
  tokens_out: Mapped[int] = mapped_column(Integer, default=0)
  chunks_retrieved: Mapped[int] = mapped_column(Integer, default=0)
  latency_ms: Mapped[int] = mapped_column(Integer, default=0)
  status_code: Mapped[int] = mapped_column(Integer, default=200)
  created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
