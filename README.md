# PersonaRAG

**Multi-tenant Retrieval-Augmented Generation (RAG) platform for building, grounding, and distributing personalized AI assistants.**

PersonaRAG began as a personal portfolio chatbot and evolved into a multi-tenant platform where users sign in with Google OAuth, organize documents into knowledge bases, configure AI assistants with custom system instructions, and issue scoped API keys for external applications.

> **Frontend Iteration Note:** An earlier prototype used **Vue.js**. The current repository preserves the **Next.js 15 / React 19 / TypeScript** web interface backed by a **Python / FastAPI** retrieval pipeline.

---

## Implementation Status Matrix

| Area | Technology | Status |
| :--- | :--- | :--- |
| **Web Interface & API Bridge** | Next.js 15, React 19, TypeScript, Tailwind CSS v4 | Implemented (proxies `/api/v1/*` to FastAPI when `BACKEND_API_URL` is set) |
| **Python Backend API** | Python 3.12, FastAPI (`server/app/main.py`) | Implemented (full CRUD, Docling uploads, RAG query, graph routes) |
| **Relational Metadata Store** | MySQL 8.0 (`server/db/schema.sql`, `server/app/db/repository.py`) | Implemented (auto-initialized on startup; Docker healthchecked) |
| **Authentication** | Google OAuth ID token verification + SHA-256 constant-time API keys | Implemented (requires OAuth client ID for live Google Sign-In) |
| **Rate Limiting** | Redis 7 sliding window (10 req/min scoped per user/API key, KB, assistant) | Implemented (Docker healthchecked; in-memory fallback when Redis unset) |
| **Document Parsing & Chunking** | Docling (`pypdf`/`python-docx` fallbacks); 200-token chunks, 30-token overlap (~15%) | Implemented (heading/page-aware + paragraph batch worker) |
| **Hybrid Retrieval & Reranking** | BM25 + `intfloat/e5-base-v2` (0.6 dense / 0.4 BM25), 21 candidates → top 5 (`BAAI/bge-reranker-base`) | Implemented |
| **Local Vector Database** | FAISS (`IndexFlatIP`, persisted to disk + JSON sidecar) | Implemented (default) |
| **Managed Cloud Vector DB** | Pinecone SDK (`VECTOR_DB_PROVIDER=pinecone`, batched upsert, per-org namespaces + metadata filters) | Implemented — requires live credentials |
| **Answer Generation** | OpenAI GPT-4.1 (`gpt-4.1`) | Primary provider — requires `OPENAI_API_KEY` |
| **Graph Relationship Exploration** | Neo4j 5 (`NEO4J_ENABLED=true`, entity extraction, `MENTIONED_IN` / `CO_OCCURS_WITH`, cross-document queries) | Implemented (experimental; tenant + KB isolated; not full GraphRAG) |

---

## System Architecture

```mermaid
flowchart LR
    U[User / External App] -->|HTTP / Google OAuth / Bearer Key| WEB[Next.js 15 Web UI & Proxy]
    WEB -->|BACKEND_API_URL=http://api:8000| API[FastAPI Backend]
    U -->|Direct Bearer prag_live_...| API

    API --- MYSQL[(MySQL 8.0<br/>Users · KBs · Assistants<br/>Documents · Chunks · Keys · Usage)]
    API --- REDIS[(Redis 7<br/>10 req/min scoped limiter)]

    API --> DOC[Docling Extractor<br/>200t chunks / 30t overlap]
    DOC --> RET[Hybrid Retriever<br/>0.6 Dense + 0.4 BM25<br/>21 candidates]
    DOC -.->|NEO4J_ENABLED=true| NEO4J[(Neo4j 5 Experimental<br/>Entity & Co-occurrence Graph)]

    RET --> VDB{VECTOR_DB_PROVIDER}
    VDB -->|faiss default| FAISS[(FAISS Local Index<br/>Persistent Volume)]
    VDB -->|pinecone optional| PC[(Pinecone Cloud<br/>Org Namespace + Filter)]

    RET --> RR[BAAI/bge-reranker-base<br/>Top 5 Passages]
    RR --> LLM[OpenAI GPT-4.1<br/>Grounded Answer + Citations]
```

---

## Execution Modes

1. **Full-Stack Docker Mode (Recommended):** `docker compose up --build` starts **Next.js (`web`)**, **FastAPI (`api`)**, **MySQL 8.0**, **Redis 7**, and **Neo4j 5** with health checks and persistent volumes. Because `BACKEND_API_URL=http://api:8000` is set on `web`, every `/api/v1/*` request executes the real Python pipeline (Docling, E5 embeddings, FAISS/Pinecone, BM25, BGE reranker, MySQL, Redis, Neo4j).
2. **Standalone Next.js Preview Mode:** Leaving `BACKEND_API_URL` unset lets you run `npm run dev` immediately without external services using deterministic in-process adapters matching the same retrieval/rate-limit contract.

---

## Vector Database Switching (`FAISS` vs. `Pinecone`)

Switch vector providers through environment configuration—no code changes required:

```env
# Local persistent FAISS (default)
VECTOR_DB_PROVIDER=faiss
FAISS_INDEX_PATH=server/artifacts/faiss.index

# Optional managed Pinecone cloud vector database
VECTOR_DB_PROVIDER=pinecone
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=personarag
PINECONE_HOST=https://your-index-host.svc.region.pinecone.io
PINECONE_NAMESPACE_PREFIX=org
```

Both providers enforce mandatory tenant (`org_id`) and knowledge base (`kb_id`) isolation (per-org namespaces plus metadata filters and payload verification on Pinecone; strict filtering on FAISS).

---

## Experimental Neo4j Entity & Relationship Exploration

Neo4j runs as part of the Docker Compose stack and is controlled by `NEO4J_ENABLED` (default `false`):

- Automatically extracts technologies, acronyms, and named entities from chunks (`server/app/ingestion/entity_extractor.py`).
- Persists `Document` and `Entity` nodes scoped strictly by `(org_id, kb_id)` with `MENTIONED_IN` and weighted `CO_OCCURS_WITH` edges using parameterized Cypher.
- Prunes orphaned entities when documents are deleted.
- Exposed endpoints (tenant + KB isolated):
  - `GET /api/v1/graph/health`
  - `GET /api/v1/graph/stats?kb_id=...`
  - `GET /api/v1/graph/related/{entity_name}?kb_id=...`
  - `GET /api/v1/graph/cross-document?kb_id=...`
  - `GET /api/v1/graph/documents/{doc_id}?kb_id=...`
  - `POST /api/v1/graph/documents/{doc_id}/index?kb_id=...`

Neo4j remains an **experimental** extension to similarity retrieval—it is not a full GraphRAG pipeline.

---

## Docker Compose Local Setup

### 1. Create Environment File

```bash
cp .env.example .env
```

Set strong local values for `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, and `NEO4J_PASSWORD`. Add `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID`, or `PINECONE_*` credentials whenever you want to enable those live integrations.

### 2. Start All Services

```bash
# Default: downloads E5, BGE Reranker, and Docling models into the persistent hf_model_cache volume
docker compose up --build

# Optional: bake model weights directly into the backend Docker image at build time
PRELOAD_MODELS=true docker compose up --build
```

| Service | Port | Health Check | Persistent Volume(s) |
| :--- | :--- | :--- | :--- |
| `web` (Next.js 15) | `3000` | `/api/v1/health/live` | — |
| `api` (FastAPI) | `8000` | `/api/v1/health/live` | `faiss_artifacts`, `hf_model_cache` |
| `mysql` (MySQL 8.0) | `3306` | `mysqladmin ping` | `mysql_data` |
| `redis` (Redis 7) | `6379` | `redis-cli ping` | `redis_data` |
| `neo4j` (Neo4j 5) | `7474`, `7687` | `cypher-shell RETURN 1` | `neo4j_data`, `neo4j_logs` |

Verify backend readiness:

```bash
curl http://localhost:8000/api/v1/health/ready
```

Open `http://localhost:3000` to access both the portfolio chatbot and the multi-tenant platform dashboard.

---

## Environment Variable Reference

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `BACKEND_API_URL` | Docker / full-stack | Points Next.js `/api/v1/*` proxy to FastAPI (`http://api:8000` in Compose) |
| `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `MYSQL_URL` | Required for Docker / FastAPI | MySQL 8.0 metadata & persistence |
| `REDIS_URL`, `RATE_LIMIT_RPM` | Recommended (`10` default) | Scoped sliding-window rate limiter |
| `NEO4J_ENABLED`, `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | Required for Neo4j container; toggle via `NEO4J_ENABLED` | Experimental cross-document entity graph |
| `VECTOR_DB_PROVIDER`, `FAISS_INDEX_PATH` | Required (`faiss` default) | Selects local FAISS vs. optional Pinecone |
| `PINECONE_API_KEY`, `PINECONE_INDEX_NAME`, `PINECONE_HOST`, `PINECONE_NAMESPACE_PREFIX` | Optional | Required only when `VECTOR_DB_PROVIDER=pinecone` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional for local tests; required for GPT-4.1 answers | Primary LLM (`gpt-4.1`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Optional for local tests; required for live Google Sign-In | Google OAuth 2.0 verification |
| `CHUNK_SIZE_TOKENS`, `CHUNK_OVERLAP_TOKENS` | Defaults `200` / `30` | Ingestion chunking budget (~15% overlap) |
| `EMBED_MODEL`, `RERANKER_MODEL`, `DENSE_WEIGHT`, `RETRIEVAL_CANDIDATE_K`, `RERANK_TOP_K` | Defaults `intfloat/e5-base-v2`, `BAAI/bge-reranker-base`, `0.6`, `21`, `5` | Hybrid retrieval and reranking config |
| `PRELOAD_MODELS` | Optional (`false` default) | Pre-caches Hugging Face / Docling models during Docker build |
| `GEMINI_API_KEY` | Optional | Fallback LLM in standalone Next.js preview mode |

---

## Testing & Verification

```bash
# TypeScript unit tests (chunking, FAISS/Pinecone switching, hybrid fusion, API keys, rate limiter)
npx tsx --test lib/platform/platform.test.ts

# Python unit tests (FAISS persistence, Pinecone batching/isolation, Neo4j extraction/Cypher isolation,
# 200/30 chunking, hybrid fusion, API keys, scoped rate limiter, faithfulness verifier)
python3 -m unittest discover -s server/tests -v

# Type check & Next.js production build
npm run lint
npm run build

# End-to-end API smoke test (with web app running on port 3000)
node tests/smoke_test.mjs
```

---

## Security Notes

- Zero hardcoded credentials or API keys exist in source code or Docker Compose definitions.
- `.env`, `.env.*` (except `.env.example`), FAISS index binaries, and model caches are excluded via `.gitignore` and `.dockerignore`.
- API keys (`prag_live_...`) are stored as SHA-256 hashes and verified in constant time.
- All MySQL queries (SQLAlchemy) and Neo4j queries (Cypher) are strictly parameterized and tenant-/KB-scoped.

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) · [SETUP_GUIDE.md](SETUP_GUIDE.md) · [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)
- [GOOGLE_OAUTH_SETUP.md](GOOGLE_OAUTH_SETUP.md) · [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md)
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) · [SECURITY_THREAT_MODEL.md](SECURITY_THREAT_MODEL.md)
