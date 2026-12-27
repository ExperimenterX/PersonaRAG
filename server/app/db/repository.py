"""Parameterized SQLAlchemy repository for MySQL metadata and tenant-isolated access."""

from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import datetime
from typing import Dict, List, Optional, Tuple

from server.app.auth.api_keys import generate_api_key, verify_api_key_hash
from server.app.db.models import (
    ApiKeyModel,
    AssistantKnowledgeBaseModel,
    AssistantModel,
    ChunkModel,
    DocumentModel,
    KnowledgeBaseModel,
    UsageRecordModel,
    UserModel,
)
from server.app.ingestion.chunker import TextChunk


def _new_id(prefix: str) -> str:
  return f"{prefix}_{uuid.uuid4().hex[:16]}"


class MySQLRepository:
  def __init__(self, session):
    self.db = session

  # ---- Users & Workspaces ----
  def find_or_create_user(
      self,
      email: str,
      name: str,
      oauth_subject: Optional[str] = None,
      user_id: Optional[str] = None,
  ) -> UserModel:
    normalized = email.strip().lower()
    user = self.db.query(UserModel).filter(UserModel.email == normalized).first()
    if user:
      if oauth_subject and not user.oauth_subject:
        user.oauth_subject = oauth_subject
        self.db.commit()
      return user

    user = UserModel(
        id=user_id or _new_id("usr"),
        email=normalized,
        name=name.strip() or normalized.split("@")[0],
        oauth_provider="google",
        oauth_subject=oauth_subject,
    )
    self.db.add(user)
    self.db.commit()
    self.db.refresh(user)
    return user

  def ensure_user_id(self, owner_user_id: str) -> UserModel:
    user = self.db.query(UserModel).filter(UserModel.id == owner_user_id).first()
    if user:
      return user
    return self.find_or_create_user(
        email=f"{owner_user_id}@local.personarag",
        name=owner_user_id,
        user_id=owner_user_id,
    )

  # ---- Knowledge Bases ----
  def list_knowledge_bases(self, owner_user_id: str) -> List[Dict]:
    rows = (
        self.db.query(KnowledgeBaseModel)
        .filter(KnowledgeBaseModel.owner_user_id == owner_user_id)
        .order_by(KnowledgeBaseModel.created_at.desc())
        .all()
    )
    result = []
    for kb in rows:
      doc_count = (
          self.db.query(DocumentModel)
          .filter(DocumentModel.kb_id == kb.id, DocumentModel.owner_user_id == owner_user_id)
          .count()
      )
      chunk_count = (
          self.db.query(ChunkModel)
          .filter(ChunkModel.kb_id == kb.id, ChunkModel.owner_user_id == owner_user_id)
          .count()
      )
      result.append({
          "id": kb.id,
          "org_id": kb.owner_user_id,
          "name": kb.name,
          "description": kb.description or "",
          "embedding_model": kb.embedding_model,
          "dimension": 768,
          "vector_provider": kb.vector_provider,
          "cloud_sync_enabled": bool(kb.cloud_sync_enabled),
          "document_count": doc_count,
          "chunk_count": chunk_count,
          "created_at": kb.created_at.isoformat() if kb.created_at else "",
      })
    return result

  def get_knowledge_base(self, owner_user_id: str, kb_id: str) -> Optional[KnowledgeBaseModel]:
    return (
        self.db.query(KnowledgeBaseModel)
        .filter(KnowledgeBaseModel.id == kb_id, KnowledgeBaseModel.owner_user_id == owner_user_id)
        .first()
    )

  def create_knowledge_base(
      self,
      owner_user_id: str,
      name: str,
      description: str = "",
      vector_provider: str = "faiss",
      cloud_sync_enabled: bool = False,
      embedding_model: str = "intfloat/e5-base-v2",
  ) -> Dict:
    self.ensure_user_id(owner_user_id)
    provider = "pinecone" if vector_provider == "pinecone" else "faiss"
    kb = KnowledgeBaseModel(
        id=_new_id("kb"),
        owner_user_id=owner_user_id,
        name=name.strip(),
        description=description.strip(),
        embedding_model=embedding_model,
        vector_provider=provider,
        cloud_sync_enabled=cloud_sync_enabled or provider == "pinecone",
    )
    self.db.add(kb)
    self.db.commit()
    self.db.refresh(kb)
    return {
        "id": kb.id,
        "org_id": kb.owner_user_id,
        "name": kb.name,
        "description": kb.description or "",
        "embedding_model": kb.embedding_model,
        "dimension": 768,
        "vector_provider": kb.vector_provider,
        "cloud_sync_enabled": bool(kb.cloud_sync_enabled),
        "document_count": 0,
        "chunk_count": 0,
        "created_at": kb.created_at.isoformat() if kb.created_at else "",
    }

  # ---- Assistants ----
  def _assistant_kb_ids(self, assistant_id: str) -> List[str]:
    links = (
        self.db.query(AssistantKnowledgeBaseModel)
        .filter(AssistantKnowledgeBaseModel.assistant_id == assistant_id)
        .all()
    )
    return [link.kb_id for link in links]

  def _serialize_assistant(self, row: AssistantModel) -> Dict:
    return {
        "id": row.id,
        "org_id": row.owner_user_id,
        "name": row.name,
        "slug": row.name.lower().replace(" ", "-"),
        "description": row.system_instructions[:160],
        "system_prompt": row.system_instructions,
        "model": row.model,
        "temperature": float(row.temperature),
        "top_k": int(row.rerank_top_k),
        "rerank_depth": int(row.candidate_k),
        "dense_weight": float(row.dense_weight),
        "candidate_count": int(row.candidate_k),
        "knowledge_base_ids": self._assistant_kb_ids(row.id),
        "public_access": bool(row.public_access),
        "public_token": row.public_token,
        "status": "active",
        "created_at": row.created_at.isoformat() if row.created_at else "",
        "updated_at": row.updated_at.isoformat() if row.updated_at else "",
    }

  def list_assistants(self, owner_user_id: str) -> List[Dict]:
    rows = (
        self.db.query(AssistantModel)
        .filter(AssistantModel.owner_user_id == owner_user_id)
        .order_by(AssistantModel.created_at.desc())
        .all()
    )
    return [self._serialize_assistant(r) for r in rows]

  def get_assistant(self, owner_user_id: str, assistant_id: str) -> Optional[Dict]:
    row = (
        self.db.query(AssistantModel)
        .filter(AssistantModel.id == assistant_id, AssistantModel.owner_user_id == owner_user_id)
        .first()
    )
    return self._serialize_assistant(row) if row else None

  def create_assistant(
      self,
      owner_user_id: str,
      name: str,
      system_instructions: str,
      model: str = "gpt-4.1",
      temperature: float = 0.2,
      knowledge_base_ids: Optional[List[str]] = None,
      public_access: bool = False,
      dense_weight: float = 0.6,
      candidate_k: int = 21,
      rerank_top_k: int = 5,
  ) -> Dict:
    self.ensure_user_id(owner_user_id)
    assistant_id = _new_id("asst")
    public_token = f"prag_pub_{assistant_id[:8]}_{secrets.token_hex(12)}" if public_access else None
    row = AssistantModel(
        id=assistant_id,
        owner_user_id=owner_user_id,
        name=name.strip(),
        system_instructions=system_instructions.strip() or "Answer factually from context.",
        model=model,
        temperature=temperature,
        dense_weight=dense_weight,
        candidate_k=candidate_k,
        rerank_top_k=rerank_top_k,
        public_access=public_access,
        public_token=public_token,
    )
    self.db.add(row)
    self.db.flush()

    for kb_id in knowledge_base_ids or []:
      if self.get_knowledge_base(owner_user_id, kb_id):
        self.db.add(AssistantKnowledgeBaseModel(assistant_id=assistant_id, kb_id=kb_id))

    self.db.commit()
    self.db.refresh(row)
    return self._serialize_assistant(row)

  def delete_assistant(self, owner_user_id: str, assistant_id: str) -> bool:
    row = (
        self.db.query(AssistantModel)
        .filter(AssistantModel.id == assistant_id, AssistantModel.owner_user_id == owner_user_id)
        .first()
    )
    if not row:
      return False
    self.db.delete(row)
    self.db.commit()
    return True

  # ---- Documents & Chunks ----
  def save_document_and_chunks(
      self,
      owner_user_id: str,
      kb_id: str,
      doc_id: str,
      filename: str,
      file_type: str,
      content_bytes: bytes,
      chunks: List[TextChunk],
  ) -> Dict:
    content_hash = hashlib.sha256(content_bytes).hexdigest()
    doc = DocumentModel(
        id=doc_id,
        kb_id=kb_id,
        owner_user_id=owner_user_id,
        filename=filename,
        file_type=file_type,
        content_hash=content_hash,
        status="ready",
        chunk_count=len(chunks),
    )
    self.db.add(doc)
    for ch in chunks:
      self.db.add(
          ChunkModel(
              id=ch.chunk_id,
              doc_id=doc_id,
              kb_id=kb_id,
              owner_user_id=owner_user_id,
              chunk_index=ch.chunk_index,
              section=ch.section[:255] if ch.section else None,
              page_number=ch.page_number,
              token_count=ch.token_count,
              content=ch.content,
          )
      )
    self.db.commit()
    self.db.refresh(doc)
    return {
        "id": doc.id,
        "org_id": doc.owner_user_id,
        "kb_id": doc.kb_id,
        "name": doc.filename,
        "file_type": doc.file_type,
        "file_size_bytes": len(content_bytes),
        "content_hash": doc.content_hash,
        "status": doc.status,
        "chunk_count": doc.chunk_count,
        "created_at": doc.created_at.isoformat() if doc.created_at else "",
        "updated_at": doc.created_at.isoformat() if doc.created_at else "",
    }

  def list_documents(self, owner_user_id: str, kb_id: Optional[str] = None) -> List[Dict]:
    query = self.db.query(DocumentModel).filter(DocumentModel.owner_user_id == owner_user_id)
    if kb_id:
      query = query.filter(DocumentModel.kb_id == kb_id)
    rows = query.order_by(DocumentModel.created_at.desc()).all()
    return [
        {
            "id": d.id,
            "org_id": d.owner_user_id,
            "kb_id": d.kb_id,
            "name": d.filename,
            "file_type": d.file_type,
            "file_size_bytes": 0,
            "content_hash": d.content_hash,
            "status": d.status,
            "chunk_count": d.chunk_count,
            "created_at": d.created_at.isoformat() if d.created_at else "",
            "updated_at": d.created_at.isoformat() if d.created_at else "",
        }
        for d in rows
    ]

  def get_document(self, owner_user_id: str, doc_id: str) -> Optional[DocumentModel]:
    return (
        self.db.query(DocumentModel)
        .filter(DocumentModel.id == doc_id, DocumentModel.owner_user_id == owner_user_id)
        .first()
    )

  def get_document_chunks(self, owner_user_id: str, doc_id: str) -> List[TextChunk]:
    doc = self.get_document(owner_user_id, doc_id)
    if not doc:
      return []
    rows = (
        self.db.query(ChunkModel)
        .filter(ChunkModel.doc_id == doc_id, ChunkModel.owner_user_id == owner_user_id)
        .order_by(ChunkModel.chunk_index.asc())
        .all()
    )
    return [
        TextChunk(
            chunk_id=r.id,
            doc_id=r.doc_id,
            kb_id=r.kb_id,
            org_id=r.owner_user_id,
            chunk_index=r.chunk_index,
            content=r.content,
            token_count=r.token_count,
            page_number=r.page_number or 1,
            section=r.section or "Section",
            source_filename=doc.filename,
        )
        for r in rows
    ]

  def get_chunks_for_kbs(self, owner_user_id: str, kb_ids: List[str]) -> List[TextChunk]:
    if not kb_ids:
      return []
    docs = (
        self.db.query(DocumentModel)
        .filter(DocumentModel.owner_user_id == owner_user_id, DocumentModel.kb_id.in_(kb_ids))
        .all()
    )
    filename_map = {d.id: d.filename for d in docs}
    rows = (
        self.db.query(ChunkModel)
        .filter(ChunkModel.owner_user_id == owner_user_id, ChunkModel.kb_id.in_(kb_ids))
        .all()
    )
    return [
        TextChunk(
            chunk_id=r.id,
            doc_id=r.doc_id,
            kb_id=r.kb_id,
            org_id=r.owner_user_id,
            chunk_index=r.chunk_index,
            content=r.content,
            token_count=r.token_count,
            page_number=r.page_number or 1,
            section=r.section or "Section",
            source_filename=filename_map.get(r.doc_id, "document"),
        )
        for r in rows
    ]

  def delete_document(self, owner_user_id: str, doc_id: str) -> Optional[Tuple[str, str]]:
    doc = self.get_document(owner_user_id, doc_id)
    if not doc:
      return None
    kb_id = doc.kb_id
    self.db.delete(doc)
    self.db.commit()
    return (doc_id, kb_id)

  # ---- API Keys ----
  def create_api_key(
      self,
      owner_user_id: str,
      name: str,
      scopes: List[str],
      rate_limit_rpm: int = 10,
  ) -> Tuple[Dict, str]:
    self.ensure_user_id(owner_user_id)
    secret_key, key_prefix, key_hash = generate_api_key()
    row = ApiKeyModel(
        id=_new_id("key"),
        owner_user_id=owner_user_id,
        name=name.strip(),
        key_prefix=key_prefix,
        key_hash=key_hash,
        scopes_json=json.dumps(scopes),
        rate_limit_rpm=rate_limit_rpm,
        status="active",
    )
    self.db.add(row)
    self.db.commit()
    self.db.refresh(row)
    return ({
        "id": row.id,
        "name": row.name,
        "key_prefix": row.key_prefix,
        "scopes": scopes,
        "status": row.status,
        "rate_limit_rpm": row.rate_limit_rpm,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }, secret_key)

  def list_api_keys(self, owner_user_id: str) -> List[Dict]:
    rows = (
        self.db.query(ApiKeyModel)
        .filter(ApiKeyModel.owner_user_id == owner_user_id)
        .order_by(ApiKeyModel.created_at.desc())
        .all()
    )
    return [
        {
            "id": k.id,
            "name": k.name,
            "key_prefix": k.key_prefix,
            "scopes": json.loads(k.scopes_json or "[]"),
            "status": k.status,
            "rate_limit_rpm": k.rate_limit_rpm,
            "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
            "created_at": k.created_at.isoformat() if k.created_at else "",
        }
        for k in rows
    ]

  def verify_secret_key(self, secret_key: str) -> Optional[Dict]:
    if not secret_key:
      return None
    prefix = secret_key[:14]
    candidates = (
        self.db.query(ApiKeyModel)
        .filter(ApiKeyModel.status == "active", ApiKeyModel.key_prefix == prefix)
        .all()
    )
    for row in candidates:
      if verify_api_key_hash(secret_key, row.key_hash):
        row.last_used_at = datetime.utcnow()
        self.db.commit()
        return {
            "id": row.id,
            "owner_user_id": row.owner_user_id,
            "scopes": json.loads(row.scopes_json or "[]"),
            "rate_limit_rpm": row.rate_limit_rpm,
        }
    return None

  def revoke_api_key(self, owner_user_id: str, key_id: str) -> bool:
    row = (
        self.db.query(ApiKeyModel)
        .filter(ApiKeyModel.id == key_id, ApiKeyModel.owner_user_id == owner_user_id)
        .first()
    )
    if not row:
      return False
    row.status = "revoked"
    self.db.commit()
    return True

  # ---- Usage ----
  def record_usage(
      self,
      owner_user_id: str,
      assistant_id: str,
      kb_id: str,
      api_key_id: Optional[str],
      model: str,
      tokens_in: int,
      tokens_out: int,
      chunks_retrieved: int,
      latency_ms: int,
      status_code: int = 200,
  ) -> None:
    self.db.add(
        UsageRecordModel(
            id=_new_id("usg"),
            owner_user_id=owner_user_id,
            assistant_id=assistant_id,
            kb_id=kb_id,
            api_key_id=api_key_id,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            chunks_retrieved=chunks_retrieved,
            latency_ms=latency_ms,
            status_code=status_code,
        )
    )
    self.db.commit()

  def get_usage_stats(self, owner_user_id: str) -> Dict:
    rows = (
        self.db.query(UsageRecordModel)
        .filter(UsageRecordModel.owner_user_id == owner_user_id)
        .order_by(UsageRecordModel.created_at.desc())
        .limit(100)
        .all()
    )
    total = len(rows)
    tokens_in = sum(r.tokens_in for r in rows)
    tokens_out = sum(r.tokens_out for r in rows)
    avg_latency = round(sum(r.latency_ms for r in rows) / total) if total > 0 else 0
    return {
        "totalRequests": total,
        "totalTokensIn": tokens_in,
        "totalTokensOut": tokens_out,
        "totalTokens": tokens_in + tokens_out,
        "avgLatencyMs": avg_latency,
        "recentRecords": [
            {
                "id": r.id,
                "assistant_id": r.assistant_id,
                "model": r.model,
                "tokens_in": r.tokens_in,
                "tokens_out": r.tokens_out,
                "chunks_retrieved": r.chunks_retrieved,
                "latency_ms": r.latency_ms,
                "status_code": r.status_code,
                "timestamp": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows[:15]
        ],
    }
