"""Full-stack FastAPI backend for PersonaRAG.

Integrates:
- MySQL 8.0 persistence (users, knowledge bases, assistants, documents, chunks, API keys, usage)
- Redis 7 scoped sliding-window rate limiter (10 req/min per user/API key, KB, assistant)
- Google OAuth ID token verification
- Docling PDF/DOCX/MD/TXT ingestion -> 200-token chunks (30-token overlap)
- intfloat/e5-base-v2 dense embeddings + persistent local FAISS or optional Pinecone cloud store
- BM25 + dense weighted fusion (0.6 dense / 0.4 BM25) -> 21 candidates -> BAAI/bge-reranker-base top 5
- OpenAI GPT-4.1 grounded answer generation + lexical faithfulness verification
- Optional experimental Neo4j entity & relationship storage with strict tenant + KB isolation
"""

from __future__ import annotations

import logging
import tempfile
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from server.app.auth.google_oauth import verify_google_id_token
from server.app.core.config import get_settings
from server.app.db.repository import MySQLRepository
from server.app.db.session import init_schema, open_optional_session, ping_mysql
from server.app.generation.llm_provider import generate_answer
from server.app.graph.neo4j_experimental import (
    ExperimentalNeo4jGraph,
    serialize_cross_doc,
    serialize_edges,
)
from server.app.ingestion.chunker import (
    TextChunk,
    chunk_paragraph_token_aware,
    chunk_sections_heading_page_aware,
)
from server.app.ingestion.docling_extractor import DoclingExtractor
from server.app.ingestion.entity_extractor import extract_document_graph
from server.app.rate_limit.redis_limiter import ScopedRedisRateLimiter
from server.app.retrieval.embeddings import E5Embedder
from server.app.retrieval.hybrid import retrieve_and_rerank
from server.app.retrieval.reranker import BGEReranker
from server.app.retrieval.vector_store import create_vector_store
from server.app.verifier.faithfulness import verify_faithfulness

logger = logging.getLogger(__name__)
settings = get_settings()

vector_store = create_vector_store(settings)
embedder = E5Embedder(settings.embed_model)
reranker = BGEReranker(settings.reranker_model)
extractor = DoclingExtractor()
neo4j_graph = ExperimentalNeo4jGraph.from_settings()


def _init_redis_client():
  if not settings.redis_url:
    return None
  try:
    import redis  # type: ignore

    client = redis.Redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=2)
    client.ping()
    return client
  except Exception as err:
    logger.warning("[Redis] Could not connect at startup: %s", err)
    return None


redis_client = _init_redis_client()
rate_limiter = ScopedRedisRateLimiter(redis_client=redis_client, limit_rpm=settings.rate_limit_rpm)


@asynccontextmanager
async def lifespan(_app: FastAPI):
  if settings.mysql_url:
    try:
      init_schema()
      logger.info("[MySQL] Schema verified successfully.")
    except Exception as err:
      logger.error("[MySQL] Schema initialization failed: %s", err)
  yield
  neo4j_graph.close()


app = FastAPI(
    title="PersonaRAG FastAPI Backend",
    version="1.0.0",
    description=(
        "Multi-tenant RAG API backed by MySQL 8.0, Redis 7, Docling, FAISS/Pinecone, "
        "BM25 + intfloat/e5-base-v2 hybrid retrieval, BAAI/bge-reranker-base, OpenAI GPT-4.1, "
        "and optional experimental Neo4j graph storage."
    ),
    lifespan=lifespan,
)

allowed_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Org-Id"],
)


# ---- Auth Context & Dependencies ----
class RequestAuth:
  def __init__(
      self,
      org_id: str,
      api_key_id: Optional[str] = None,
      scopes: Optional[List[str]] = None,
      rate_limit_rpm: int = 10,
      is_api_key: bool = False,
  ):
    self.org_id = org_id
    self.api_key_id = api_key_id
    self.scopes = scopes or []
    self.rate_limit_rpm = rate_limit_rpm
    self.is_api_key = is_api_key

  def has_scope(self, scope: str) -> bool:
    if not self.is_api_key:
      return True
    return scope in self.scopes


def get_repo() -> MySQLRepository:
  session = open_optional_session()
  if session is None:
    raise HTTPException(
        status_code=503,
        detail="MySQL is not configured (set MYSQL_URL to enable persistent backend routes).",
    )
  try:
    yield MySQLRepository(session)
  finally:
    session.close()


def resolve_auth(
    authorization: Optional[str] = Header(default=None),
    x_org_id: Optional[str] = Header(default=None),
) -> RequestAuth:
  if authorization and authorization.startswith("Bearer "):
    token = authorization.replace("Bearer ", "", 1).strip()
    if not token:
      raise HTTPException(status_code=401, detail="Empty Bearer token")

    session = open_optional_session()
    if session is None:
      raise HTTPException(status_code=503, detail="MySQL is required to verify API keys.")
    try:
      repo = MySQLRepository(session)
      verified = repo.verify_secret_key(token)
      if not verified:
        raise HTTPException(status_code=401, detail="Unauthorized: Invalid or revoked API key")
      return RequestAuth(
          org_id=str(verified["owner_user_id"]),
          api_key_id=str(verified["id"]),
          scopes=list(verified["scopes"]),
          rate_limit_rpm=int(verified["rate_limit_rpm"]),
          is_api_key=True,
      )
    finally:
      session.close()

  if settings.allow_dev_org_header:
    org_id = (x_org_id or "usr_bhavani").strip()
    return RequestAuth(org_id=org_id, rate_limit_rpm=settings.rate_limit_rpm, is_api_key=False)

  raise HTTPException(status_code=401, detail="Missing Authorization Bearer API key")


def require_scope(auth: RequestAuth, scope: str) -> None:
  if not auth.has_scope(scope):
    raise HTTPException(status_code=403, detail=f"Forbidden: API key lacks required scope '{scope}'")


def _check_redis_health() -> Dict[str, object]:
  if not settings.redis_url:
    return {"configured": False, "status": "in-memory-fallback", "limit_rpm": settings.rate_limit_rpm}
  if redis_client is None:
    return {"configured": True, "status": "error", "limit_rpm": settings.rate_limit_rpm}
  try:
    redis_client.ping()
    return {"configured": True, "status": "up", "limit_rpm": settings.rate_limit_rpm}
  except Exception as err:
    return {"configured": True, "status": "error", "error": str(err)[:120]}


# ---- Request Schemas ----
class GoogleAuthRequest(BaseModel):
  id_token: Optional[str] = None
  credential: Optional[str] = None


class CreateKBRequest(BaseModel):
  name: str = Field(..., min_length=1, max_length=255)
  description: str = ""
  vector_provider: Optional[str] = None
  cloud_sync_enabled: bool = False


class CreateAssistantRequest(BaseModel):
  name: str = Field(..., min_length=1, max_length=255)
  system_prompt: Optional[str] = None
  system_instructions: Optional[str] = None
  model: str = "gpt-4.1"
  temperature: float = Field(default=0.2, ge=0.0, le=1.0)
  knowledge_base_ids: List[str] = Field(default_factory=list)
  public_access: bool = False


class CreateDocumentJsonRequest(BaseModel):
  kb_id: str = Field(..., min_length=1)
  name: str = Field(..., min_length=1, max_length=255)
  content: str = Field(..., min_length=1)
  chunk_strategy: str = "heading_page"


class CreateApiKeyRequest(BaseModel):
  name: str = Field(default="Default API Key", min_length=1, max_length=255)
  scopes: List[str] = Field(
      default_factory=lambda: ["assistant:query", "assistant:read", "documents:read"]
  )


class QueryRequest(BaseModel):
  query: str = Field(..., min_length=1)
  kb_id: Optional[str] = None
  temperature: Optional[float] = Field(default=None, ge=0.0, le=1.0)


# ---- Health Endpoints ----
@app.get("/api/v1/health/live")
def health_live():
  return {"status": "ok", "service": "personarag-fastapi", "version": "1.0.0"}


@app.get("/api/v1/health/ready")
def health_ready():
  mysql_status = ping_mysql()
  redis_status = _check_redis_health()
  vector_status = vector_store.health_check()
  neo4j_status = neo4j_graph.health_check()

  return {
      "status": "ready",
      "checks": {
          "vector_store": vector_status,
          "mysql": mysql_status,
          "redis": redis_status,
          "neo4j_graph": neo4j_status,
          "retrieval": {
              "embed_model": settings.embed_model,
              "reranker_model": settings.reranker_model,
              "dense_weight": settings.dense_weight,
              "bm25_weight": round(1.0 - settings.dense_weight, 4),
              "candidate_count": settings.retrieval_candidate_k,
              "rerank_top_k": settings.rerank_top_k,
          },
          "ingestion": {
              "parser": "docling",
              "chunk_size_tokens": settings.chunk_size_tokens,
              "chunk_overlap_tokens": settings.chunk_overlap_tokens,
          },
          "llm_provider": {
              "provider": "openai" if settings.openai_api_key else "fallback",
              "primary_model": settings.openai_model,
              "status": "configured" if settings.openai_api_key else "fallback-mode",
          },
          "rate_limiter": {
              "backend": "redis" if redis_status.get("status") == "up" else "in-memory-fallback",
              "limit_rpm": settings.rate_limit_rpm,
              "scope": "user:api_key:knowledge_base:assistant",
          },
      },
  }


# ---- Auth & Organizations ----
@app.post("/api/v1/auth/google")
def auth_google(payload: GoogleAuthRequest, repo: MySQLRepository = Depends(get_repo)):
  token = payload.id_token or payload.credential
  if not token:
    raise HTTPException(status_code=400, detail="Field 'id_token' or 'credential' is required.")
  try:
    verified = verify_google_id_token(token)
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err
  except ValueError as err:
    raise HTTPException(status_code=401, detail=str(err)) from err

  user = repo.find_or_create_user(email=verified.email, name=verified.name, oauth_subject=verified.sub)
  kbs = repo.list_knowledge_bases(user.id)
  if not kbs:
    kb = repo.create_knowledge_base(
        owner_user_id=user.id,
        name=f"{user.name}'s Knowledge Base",
        description="Default personal knowledge base.",
        vector_provider=settings.vector_db_provider,
    )
    kbs = [kb]
  assistants = repo.list_assistants(user.id)
  if not assistants:
    asst = repo.create_assistant(
        owner_user_id=user.id,
        name=f"{user.name}'s Assistant",
        system_instructions=f"You are {user.name}'s personal RAG assistant. Answer strictly from retrieved context.",
        model=settings.openai_model,
        knowledge_base_ids=[kbs[0]["id"]],
    )
    assistants = [asst]

  return {
      "success": True,
      "user": {"id": user.id, "email": user.email, "name": user.name},
      "organization": {"id": user.id, "name": f"{user.name}'s Workspace", "plan": "developer"},
      "knowledge_base": kbs[0],
      "assistant": assistants[0],
  }


@app.get("/api/v1/organizations")
def list_organizations(auth: RequestAuth = Depends(resolve_auth), repo: MySQLRepository = Depends(get_repo)):
  user = repo.ensure_user_id(auth.org_id)
  return {
      "data": [
          {
              "id": user.id,
              "name": f"{user.name}'s Workspace",
              "slug": user.id,
              "plan": "developer",
              "monthly_query_quota": 50000,
              "monthly_token_quota": 10000000,
              "storage_limit_mb": 5000,
          }
      ]
  }


# ---- Knowledge Bases ----
@app.get("/api/v1/knowledge-bases")
def list_kbs(auth: RequestAuth = Depends(resolve_auth), repo: MySQLRepository = Depends(get_repo)):
  require_scope(auth, "documents:read")
  kbs = repo.list_knowledge_bases(auth.org_id)
  return {"data": kbs, "total": len(kbs)}


@app.post("/api/v1/knowledge-bases", status_code=201)
def create_kb(
    payload: CreateKBRequest,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "documents:write")
  provider = payload.vector_provider or settings.vector_db_provider
  kb = repo.create_knowledge_base(
      owner_user_id=auth.org_id,
      name=payload.name,
      description=payload.description,
      vector_provider=provider,
      cloud_sync_enabled=payload.cloud_sync_enabled,
      embedding_model=settings.embed_model,
  )
  return {"data": kb}


# ---- Assistants ----
@app.get("/api/v1/assistants")
def list_assistants(auth: RequestAuth = Depends(resolve_auth), repo: MySQLRepository = Depends(get_repo)):
  require_scope(auth, "assistant:read")
  items = repo.list_assistants(auth.org_id)
  return {"data": items, "total": len(items), "org_id": auth.org_id}


@app.post("/api/v1/assistants", status_code=201)
def create_assistant(
    payload: CreateAssistantRequest,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "assistant:read")
  instructions = payload.system_prompt or payload.system_instructions or "Answer strictly from context."
  item = repo.create_assistant(
      owner_user_id=auth.org_id,
      name=payload.name,
      system_instructions=instructions,
      model=payload.model or settings.openai_model,
      temperature=payload.temperature,
      knowledge_base_ids=payload.knowledge_base_ids,
      public_access=payload.public_access,
      dense_weight=settings.dense_weight,
      candidate_k=settings.retrieval_candidate_k,
      rerank_top_k=settings.rerank_top_k,
  )
  return {"data": item}


@app.delete("/api/v1/assistants/{assistant_id}")
def delete_assistant(
    assistant_id: str,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  deleted = repo.delete_assistant(auth.org_id, assistant_id)
  if not deleted:
    raise HTTPException(status_code=404, detail="Assistant not found")
  return {"success": True}


# ---- Document Ingestion Helper ----
def _ingest_chunks(
    repo: MySQLRepository,
    owner_user_id: str,
    kb_id: str,
    filename: str,
    raw_bytes: bytes,
    chunks: List[TextChunk],
) -> Dict[str, object]:
  doc_id = f"doc_{uuid.uuid4().hex[:14]}"
  ext = Path(filename).suffix.lstrip(".").lower() or "txt"
  for ch in chunks:
    ch.doc_id = doc_id
    ch.chunk_id = f"chunk_{doc_id}_{ch.chunk_index}"

  if chunks:
    vectors = embedder.embed_passages([c.content for c in chunks])
    vector_store.upsert(chunks, vectors)

  doc_record = repo.save_document_and_chunks(
      owner_user_id=owner_user_id,
      kb_id=kb_id,
      doc_id=doc_id,
      filename=filename,
      file_type=ext,
      content_bytes=raw_bytes,
      chunks=chunks,
  )

  graph_result: Dict[str, object] = {"experimental": True, "enabled": neo4j_graph.enabled}
  if neo4j_graph.enabled and neo4j_graph.is_configured() and chunks:
    try:
      counts = neo4j_graph.upsert_document_graph(
          org_id=owner_user_id,
          kb_id=kb_id,
          doc_id=doc_id,
          filename=filename,
          chunk_texts=[c.content for c in chunks],
      )
      graph_result.update(counts)
    except Exception as err:
      graph_result["error"] = str(err)[:160]

  return {
      "message": f"Document ingested via Docling pipeline and indexed in {vector_store.provider}.",
      "document": doc_record,
      "vector_db_provider": vector_store.provider,
      "graph": graph_result,
  }


@app.get("/api/v1/documents")
def list_documents(
    kb_id: Optional[str] = Query(default=None),
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "documents:read")
  docs = repo.list_documents(auth.org_id, kb_id=kb_id)
  return {"data": docs, "total": len(docs)}


@app.post("/api/v1/documents", status_code=201)
def ingest_document_json(
    payload: CreateDocumentJsonRequest,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "documents:write")
  if not repo.get_knowledge_base(auth.org_id, payload.kb_id):
    raise HTTPException(status_code=404, detail="Knowledge base not found for this tenant")

  raw_bytes = payload.content.encode("utf-8")
  if len(raw_bytes) > settings.upload_max_bytes:
    raise HTTPException(status_code=413, detail="Document exceeds maximum upload size")

  with tempfile.NamedTemporaryFile(suffix=Path(payload.name).suffix or ".txt", delete=False) as tmp:
    tmp.write(raw_bytes)
    tmp_path = Path(tmp.name)

  try:
    sections = extractor.convert(tmp_path)
    if payload.chunk_strategy == "paragraph_batch":
      chunks = chunk_paragraph_token_aware(
          doc_id="pending",
          kb_id=payload.kb_id,
          org_id=auth.org_id,
          source_filename=payload.name,
          raw_text="\n\n".join(s.content for s in sections),
          chunk_size_tokens=settings.chunk_size_tokens,
          overlap_tokens=settings.chunk_overlap_tokens,
      )
    else:
      chunks = chunk_sections_heading_page_aware(
          doc_id="pending",
          kb_id=payload.kb_id,
          org_id=auth.org_id,
          source_filename=payload.name,
          sections=sections,
          chunk_size_tokens=settings.chunk_size_tokens,
          overlap_tokens=settings.chunk_overlap_tokens,
      )
    return _ingest_chunks(repo, auth.org_id, payload.kb_id, payload.name, raw_bytes, chunks)
  finally:
    tmp_path.unlink(missing_ok=True)


@app.post("/api/v1/documents/upload", status_code=201)
async def upload_binary_document(
    kb_id: str = Form(...),
    chunk_strategy: str = Form(default="heading_page"),
    file: UploadFile = File(...),
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  """Multipart binary upload parsed directly by IBM Docling (PDF, DOCX, MD, TXT, HTML)."""
  require_scope(auth, "documents:write")
  if not repo.get_knowledge_base(auth.org_id, kb_id):
    raise HTTPException(status_code=404, detail="Knowledge base not found for this tenant")

  raw_bytes = await file.read()
  if len(raw_bytes) > settings.upload_max_bytes:
    raise HTTPException(status_code=413, detail="Uploaded file exceeds maximum allowed size")

  safe_name = Path(file.filename or "document.pdf").name
  suffix = Path(safe_name).suffix or ".pdf"

  with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
    tmp.write(raw_bytes)
    tmp_path = Path(tmp.name)

  try:
    sections = extractor.convert(tmp_path)
    if chunk_strategy == "paragraph_batch":
      chunks = chunk_paragraph_token_aware(
          doc_id="pending",
          kb_id=kb_id,
          org_id=auth.org_id,
          source_filename=safe_name,
          raw_text="\n\n".join(s.content for s in sections),
          chunk_size_tokens=settings.chunk_size_tokens,
          overlap_tokens=settings.chunk_overlap_tokens,
      )
    else:
      chunks = chunk_sections_heading_page_aware(
          doc_id="pending",
          kb_id=kb_id,
          org_id=auth.org_id,
          source_filename=safe_name,
          sections=sections,
          chunk_size_tokens=settings.chunk_size_tokens,
          overlap_tokens=settings.chunk_overlap_tokens,
      )
    return _ingest_chunks(repo, auth.org_id, kb_id, safe_name, raw_bytes, chunks)
  finally:
    tmp_path.unlink(missing_ok=True)


@app.get("/api/v1/documents/{doc_id}/status")
def document_status(
    doc_id: str,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "documents:read")
  doc = repo.get_document(auth.org_id, doc_id)
  if not doc:
    raise HTTPException(status_code=404, detail="Document not found")
  chunks = repo.get_document_chunks(auth.org_id, doc_id)
  return {
      "document_id": doc.id,
      "name": doc.filename,
      "status": doc.status,
      "chunk_count": doc.chunk_count,
      "chunks": [
          {
              "chunk_id": c.chunk_id,
              "index": c.chunk_index,
              "token_count": c.token_count,
              "page_number": c.page_number,
              "section": c.section,
              "preview": c.content[:140] + ("..." if len(c.content) > 140 else ""),
          }
          for c in chunks
      ],
  }


@app.delete("/api/v1/documents/{doc_id}")
def delete_document(
    doc_id: str,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "documents:write")
  deleted = repo.delete_document(auth.org_id, doc_id)
  if not deleted:
    raise HTTPException(status_code=404, detail="Document not found")
  _, kb_id = deleted

  vector_store.delete_document(auth.org_id, doc_id)
  if neo4j_graph.enabled and neo4j_graph.is_configured():
    try:
      neo4j_graph.delete_document_entities(auth.org_id, kb_id, doc_id)
    except Exception as err:
      logger.warning("[Neo4j] Cleanup failed for doc %s: %s", doc_id, err)

  return {"success": True, "message": "Document deleted from MySQL, vector store, and graph index."}


# ---- API Keys ----
@app.get("/api/v1/api-keys")
def list_api_keys(auth: RequestAuth = Depends(resolve_auth), repo: MySQLRepository = Depends(get_repo)):
  return {"data": repo.list_api_keys(auth.org_id)}


@app.post("/api/v1/api-keys", status_code=201)
def create_api_key(
    payload: CreateApiKeyRequest,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  api_key, secret_key = repo.create_api_key(
      owner_user_id=auth.org_id,
      name=payload.name,
      scopes=payload.scopes,
      rate_limit_rpm=settings.rate_limit_rpm,
  )
  return {
      "message": "API key generated. Store this secret key now; it cannot be retrieved again.",
      "api_key": api_key,
      "secret_key": secret_key,
  }


@app.post("/api/v1/api-keys/{key_id}/revoke")
def revoke_api_key(
    key_id: str,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  if not repo.revoke_api_key(auth.org_id, key_id):
    raise HTTPException(status_code=404, detail="API key not found")
  return {"success": True, "message": "API key revoked."}


# ---- Grounded RAG Query ----
@app.post("/api/v1/assistants/{assistant_id}/query")
def query_assistant(
    assistant_id: str,
    payload: QueryRequest,
    response: Response,
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  require_scope(auth, "assistant:query")
  assistant = repo.get_assistant(auth.org_id, assistant_id)
  if not assistant:
    raise HTTPException(status_code=404, detail="Assistant not found for this tenant")

  allowed_kbs: List[str] = assistant["knowledge_base_ids"]
  if payload.kb_id:
    if payload.kb_id not in allowed_kbs:
      raise HTTPException(status_code=403, detail="Knowledge base is not linked to this assistant")
    scoped_kbs = [payload.kb_id]
  else:
    scoped_kbs = allowed_kbs

  primary_kb = scoped_kbs[0] if scoped_kbs else "default"
  key_scope = auth.api_key_id or "dashboard"
  decision = rate_limiter.check(
      user_id=auth.org_id,
      api_key_id=key_scope,
      kb_id=primary_kb,
      assistant_id=assistant_id,
  )
  response.headers["X-RateLimit-Limit"] = str(decision.limit)
  response.headers["X-RateLimit-Remaining"] = str(decision.remaining)
  if not decision.allowed:
    raise HTTPException(
        status_code=429,
        detail=(
            f"Rate limit exceeded ({decision.limit} req/min) for scope "
            f"(api_key, kb={primary_kb}, assistant={assistant_id})."
        ),
        headers={"Retry-After": str(decision.retry_after_sec)},
    )

  started = time.time()
  corpus = repo.get_chunks_for_kbs(auth.org_id, scoped_kbs)
  if not corpus:
    answer_text = "Based on the provided knowledge base, I do not have enough evidence to answer this question."
    top_chunks = []
  else:
    q_vec = embedder.embed_query(payload.query)
    dense_hits = vector_store.search(
        org_id=auth.org_id,
        query_vector=q_vec,
        kb_ids=scoped_kbs,
        top_k=settings.retrieval_candidate_k,
    )
    top_chunks = retrieve_and_rerank(
        query=payload.query,
        dense_hits=dense_hits,
        corpus_chunks=corpus,
        dense_weight=float(assistant["dense_weight"]),
        candidate_k=int(assistant["candidate_count"]),
        rerank_top_k=int(assistant["top_k"]),
        reranker=reranker,
    )
    answer_text = generate_answer(
        system_instructions=str(assistant["system_prompt"]),
        question=payload.query,
        contexts=top_chunks,
        temperature=payload.temperature if payload.temperature is not None else float(assistant["temperature"]),
    )

  latency_ms = int((time.time() - started) * 1000)
  tokens_in = int(len(payload.query.split()) * 1.3 + sum(c.chunk.token_count for c in top_chunks))
  tokens_out = int(len(answer_text.split()) * 1.3)
  verification = verify_faithfulness(answer_text, [c.chunk.content for c in top_chunks])

  repo.record_usage(
      owner_user_id=auth.org_id,
      assistant_id=assistant_id,
      kb_id=primary_kb,
      api_key_id=auth.api_key_id,
      model=settings.openai_model if settings.openai_api_key else "fallback-synthesis",
      tokens_in=tokens_in,
      tokens_out=tokens_out,
      chunks_retrieved=len(top_chunks),
      latency_ms=latency_ms,
      status_code=200,
  )

  return {
      "assistant_id": assistant_id,
      "assistant_name": assistant["name"],
      "question": payload.query,
      "answer": answer_text,
      "citations": [
          {
              "citation_id": idx + 1,
              "chunk_id": item.chunk.chunk_id,
              "source_filename": item.chunk.source_filename,
              "page_number": item.chunk.page_number,
              "section": item.chunk.section,
          }
          for idx, item in enumerate(top_chunks)
      ],
      "retrieved_contexts": [
          {
              "chunk_id": item.chunk.chunk_id,
              "doc_id": item.chunk.doc_id,
              "kb_id": item.chunk.kb_id,
              "org_id": item.chunk.org_id,
              "source_filename": item.chunk.source_filename,
              "page_number": item.chunk.page_number,
              "section": item.chunk.section,
              "content": item.chunk.content,
              "score": round(item.rerank_score, 4),
              "dense_score": round(item.dense_score, 4),
              "bm25_score": round(item.bm25_score, 4),
              "rerank_score": round(item.rerank_score, 4),
          }
          for item in top_chunks
      ],
      "verification": verification,
      "usage": {
          "tokens_in": tokens_in,
          "tokens_out": tokens_out,
          "latency_ms": latency_ms,
      },
      "pipeline": {
          "vector_db": vector_store.provider,
          "embedding_model": settings.embed_model,
          "reranker_model": settings.reranker_model,
          "dense_weight": float(assistant["dense_weight"]),
          "bm25_weight": round(1.0 - float(assistant["dense_weight"]), 4),
          "candidate_count": int(assistant["candidate_count"]),
          "rerank_top_k": int(assistant["top_k"]),
          "llm_provider": "openai" if settings.openai_api_key else "fallback",
          "llm_model": settings.openai_model if settings.openai_api_key else "fallback-synthesis",
          "neo4j_experimental": neo4j_graph.enabled,
      },
      "rate_limit": {
          "limit": decision.limit,
          "remaining": decision.remaining,
          "retry_after_sec": decision.retry_after_sec,
          "scope_key": decision.scope_key,
      },
  }


# ---- Usage ----
@app.get("/api/v1/usage")
def get_usage(auth: RequestAuth = Depends(resolve_auth), repo: MySQLRepository = Depends(get_repo)):
  require_scope(auth, "usage:read")
  user = repo.ensure_user_id(auth.org_id)
  return {
      "organization": {
          "id": user.id,
          "name": f"{user.name}'s Workspace",
          "plan": "developer",
          "monthly_query_quota": 50000,
          "monthly_token_quota": 10000000,
      },
      "usage": repo.get_usage_stats(auth.org_id),
  }


# ---- Experimental Neo4j Graph Endpoints (Tenant + KB Isolated) ----
@app.get("/api/v1/graph/health")
def graph_health():
  return neo4j_graph.health_check()


@app.get("/api/v1/graph/stats")
def graph_stats(
    kb_id: str = Query(..., min_length=1),
    auth: RequestAuth = Depends(resolve_auth),
):
  if not neo4j_graph.enabled:
    raise HTTPException(status_code=501, detail="Experimental Neo4j module disabled (set NEO4J_ENABLED=true).")
  try:
    return neo4j_graph.get_graph_stats(auth.org_id, kb_id)
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err


@app.get("/api/v1/graph/related/{entity_name}")
def graph_related(
    entity_name: str,
    kb_id: str = Query(..., min_length=1),
    limit: int = Query(default=15, ge=1, le=50),
    auth: RequestAuth = Depends(resolve_auth),
):
  if not neo4j_graph.enabled:
    raise HTTPException(status_code=501, detail="Experimental Neo4j module disabled (set NEO4J_ENABLED=true).")
  try:
    edges = neo4j_graph.find_related_entities(auth.org_id, kb_id, entity_name, limit=limit)
    return {
        "experimental": True,
        "org_id": auth.org_id,
        "kb_id": kb_id,
        "entity": entity_name,
        "edges": serialize_edges(edges),
    }
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err


@app.get("/api/v1/graph/cross-document")
def graph_cross_document(
    kb_id: str = Query(..., min_length=1),
    min_docs: int = Query(default=2, ge=1, le=20),
    limit: int = Query(default=25, ge=1, le=100),
    auth: RequestAuth = Depends(resolve_auth),
):
  if not neo4j_graph.enabled:
    raise HTTPException(status_code=501, detail="Experimental Neo4j module disabled (set NEO4J_ENABLED=true).")
  try:
    items = neo4j_graph.get_cross_document_entities(auth.org_id, kb_id, min_docs=min_docs, limit=limit)
    return {
        "experimental": True,
        "org_id": auth.org_id,
        "kb_id": kb_id,
        "entities": serialize_cross_doc(items),
    }
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err


@app.get("/api/v1/graph/documents/{doc_id}")
def graph_document_entities(
    doc_id: str,
    kb_id: str = Query(..., min_length=1),
    auth: RequestAuth = Depends(resolve_auth),
):
  if not neo4j_graph.enabled:
    raise HTTPException(status_code=501, detail="Experimental Neo4j module disabled (set NEO4J_ENABLED=true).")
  try:
    entities = neo4j_graph.get_document_entities(auth.org_id, kb_id, doc_id)
    return {"experimental": True, "org_id": auth.org_id, "kb_id": kb_id, "doc_id": doc_id, "entities": entities}
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err


@app.post("/api/v1/graph/documents/{doc_id}/index")
def graph_index_document(
    doc_id: str,
    kb_id: str = Query(..., min_length=1),
    auth: RequestAuth = Depends(resolve_auth),
    repo: MySQLRepository = Depends(get_repo),
):
  if not neo4j_graph.enabled:
    raise HTTPException(status_code=501, detail="Experimental Neo4j module disabled (set NEO4J_ENABLED=true).")
  doc = repo.get_document(auth.org_id, doc_id)
  if not doc or doc.kb_id != kb_id:
    raise HTTPException(status_code=404, detail="Document not found in specified knowledge base")
  chunks = repo.get_document_chunks(auth.org_id, doc_id)
  entities, relationships = extract_document_graph([c.content for c in chunks])
  try:
    counts = neo4j_graph.upsert_document_graph(
        org_id=auth.org_id,
        kb_id=kb_id,
        doc_id=doc_id,
        filename=doc.filename,
        chunk_texts=[],
        entities=entities,
        relationships=relationships,
    )
    return {"experimental": True, "doc_id": doc_id, "kb_id": kb_id, **counts}
  except RuntimeError as err:
    raise HTTPException(status_code=503, detail=str(err)) from err
