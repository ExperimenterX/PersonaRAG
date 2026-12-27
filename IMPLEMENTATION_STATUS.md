# PersonaRAG Implementation Status

## Completed & Locally Tested (No External Credentials Required)

- **Next.js 15 / React 19 / TypeScript UI & Proxy Bridge (`app/`, `components/`, `lib/platform/`)**: Portfolio chatbot, multi-tenant console, multipart binary upload endpoint (`/api/v1/documents/upload`), experimental graph endpoint (`/api/v1/graph`), and server-side FastAPI proxy (`BACKEND_API_URL`).
- **Python 3.12 / FastAPI Backend (`server/app/`)**: Complete CRUD for users/workspaces, knowledge bases, assistants, documents, chunks, API keys, usage analytics, grounded RAG query, and tenant-/KB-isolated Neo4j endpoints.
- **MySQL 8.0 Schema & Repository (`server/db/schema.sql`, `server/app/db/`)**: Parameterized SQLAlchemy models, pooled engine, automatic startup schema init, and health ping.
- **Redis 7 Scoped Rate Limiter (`server/app/rate_limit/redis_limiter.py`, `lib/platform/rate_limiter.ts`)**: Enforces 10 req/min scoped to `(user, api_key, kb, assistant)`.
- **Ingestion & Chunking (`server/app/ingestion/`)**: IBM Docling converter with `pypdf`/`python-docx`/Markdown fallbacks; 200-token chunks with 30-token overlap (~15%) via heading/page and paragraph-batch strategies.
- **Persistent Local FAISS (`server/app/retrieval/vector_store.py`)**: `IndexFlatIP` with disk persistence (`.index` + `.meta.json` sidecar) and strict `org_id`/`kb_id` isolation.
- **Hybrid Retrieval & Verification (`server/app/retrieval/`, `server/app/verifier/`)**: BM25 + dense (`intfloat/e5-base-v2`, 0.6/0.4 weighted fusion), 21 candidates → top 5 rerank (`BAAI/bge-reranker-base`), and lexical faithfulness verification.
- **Docker & Docker Compose (`Dockerfile`, `server/Dockerfile.backend`, `docker-compose.yml`, `.dockerignore`, `server/scripts/download_models.py`)**: All 5 containers (`web`, `api`, `mysql`, `redis`, `neo4j`) with health checks, healthy startup ordering, persistent volumes, and optional model pre-download.

## Implemented — Requires External Credentials for Live Execution

- **Pinecone Cloud Vector Database**: Full SDK provider with batched upsert, `PINECONE_HOST` or `PINECONE_INDEX_NAME` support, per-org namespaces, metadata filters, defense-in-depth payload checks, and health checks. Unit-tested with a fake index; requires live `PINECONE_API_KEY` + index for cloud verification.
- **OpenAI GPT-4.1 Generation**: Wired as the primary LLM (`gpt-4.1`); requires `OPENAI_API_KEY` for live completions.
- **Google OAuth 2.0**: Server-side ID token verification wired in both FastAPI and Next.js; requires `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.

## Experimental Components

- **Neo4j 5 Entity & Relationship Graph**: Full tenant- and KB-isolated storage/querying (`MENTIONED_IN`, weighted `CO_OCCURS_WITH`, cross-document lookup, orphan pruning, stats, health check) controlled by `NEO4J_ENABLED`. Unit-tested with a fake driver; live Bolt queries run automatically once `docker compose up` starts the `neo4j` container with `NEO4J_ENABLED=true`. Not a full GraphRAG pipeline.
