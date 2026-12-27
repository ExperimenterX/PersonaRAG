# PersonaRAG Setup Guide

## External Service Requirements

| Service | Required? | Purpose | Environment Variables |
| :--- | :--- | :--- | :--- |
| **Backend Proxy Bridge** | Automatic in Docker Compose | Routes Next.js `/api/v1/*` requests to Python FastAPI | `BACKEND_API_URL`, `ALLOW_DEV_ORG_HEADER` |
| **OpenAI API** | Recommended (Primary LLM) | Answer generation with `gpt-4.1` | `OPENAI_API_KEY`, `OPENAI_MODEL` |
| **Google Cloud OAuth** | Optional for local demo; required for real sign-in | Google Sign-In workspace onboarding | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` |
| **MySQL 8.0** | Required for persistent backend | Users, KBs, assistants, documents, API keys | `MYSQL_URL`, `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` |
| **Redis 7** | Recommended for multi-instance API | Scoped 10 req/min sliding-window rate limiter | `REDIS_URL`, `RATE_LIMIT_RPM` |
| **Pinecone** | Optional | Managed cloud vector persistence (`VECTOR_DB_PROVIDER=pinecone`) | `PINECONE_API_KEY`, `PINECONE_INDEX_NAME`, `PINECONE_HOST`, `PINECONE_NAMESPACE_PREFIX` |
| **Neo4j 5** | Experimental / Optional | Tenant- and KB-isolated cross-document entity relationships | `NEO4J_ENABLED=true`, `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` |
| **Model Preloading** | Optional | Pre-download E5/BGE weights during Docker build | `PRELOAD_MODELS` |
| **Gemini API** | Optional (Preview fallback) | Fallback generation in Next.js preview when OpenAI is unset | `GEMINI_API_KEY` |

## Full Local Stack (Docker Compose)

```bash
cp .env.example .env
# Populate MYSQL_* and NEO4J_PASSWORD (required by Compose), plus optional API keys
docker compose up --build
```

Docker Compose starts `web`, `api`, `mysql`, `redis`, and `neo4j` with health checks and persistent volumes, and sets `BACKEND_API_URL=http://api:8000` so the web UI executes the real Python retrieval pipeline.

## Local Next.js Preview Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

When `BACKEND_API_URL` is unset, no external services are required to explore preview mode; the Next.js app provides deterministic in-process adapters for FAISS vector search, BM25 fusion, reranking, and rate limiting.

## Local Python FastAPI Setup

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r server/requirements.txt
cp .env.example .env
uvicorn server.app.main:app --host 0.0.0.0 --port 8000
```

Apply `server/db/schema.sql` to your MySQL 8.0 instance before connecting persistent repositories (Docker Compose runs this automatically via `/docker-entrypoint-initdb.d/`, and FastAPI runs idempotent schema initialization on startup).
