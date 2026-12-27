# PersonaRAG Architecture

PersonaRAG separates its multi-tenant control plane, ingestion pipeline, hybrid retrieval layer, and generation provider behind clean interfaces so components can run locally or with managed cloud services.

## Architectural Layers

1. **Web Interface & API Gateway (`app/`, `components/`, `lib/platform/backend_proxy.ts`)**
   - Built with **Next.js 15**, **React 19**, **TypeScript**, and **Tailwind CSS v4** (replacing an earlier Vue.js prototype).
   - Serves both the personal portfolio chatbot and the multi-tenant management console (assistants, knowledge bases, playground, API keys, usage).
   - When `BACKEND_API_URL` is configured (default `http://api:8000` in Docker Compose), Next.js `/api/v1/*` routes proxy transparently to the Python FastAPI backend so the containerized app runs the full Python retrieval pipeline. When unset, standalone preview mode uses local in-process adapters.

2. **Relational Persistence (`server/db/schema.sql`, `server/app/db/`)**
   - **MySQL 8.0** schema and SQLAlchemy 2.0 repository (`server/app/db/repository.py`) for `users`, `knowledge_bases`, `assistants`, `assistant_knowledge_bases`, `documents`, `chunks`, `api_keys`, and `usage_records`.
   - The standalone Next.js preview uses an in-memory store (`lib/platform/store.ts`) with the same tenant isolation contracts.

3. **Authentication & Scoped Rate Limiting**
   - **Google OAuth** ID token verification (`app/api/v1/auth/google/route.ts`, `server/app/auth/google_oauth.py`).
   - **API keys** (`prag_live_...`) stored as SHA-256 hashes and verified with constant-time comparison.
   - **Redis 7** sliding-window rate limiter enforcing **10 requests per minute** per user/API key, scoped to `(api_key, knowledge_base, assistant)`.

4. **Document Ingestion Pipeline (`server/app/ingestion/`, `lib/platform/ingestion.ts`)**
   - Multipart binary uploads hit `/api/v1/documents/upload` and are parsed by **Docling** in the FastAPI backend (preserving headings, tables, and page numbers), with fallbacks for PDF (`pypdf`), DOCX (`python-docx`), Markdown, HTML, JSON, and plain text.
   - **Chunking**: 200-token chunks with a 30-token overlap (~15%) via heading- and page-aware splitting plus a paragraph- and token-aware batch strategy.

5. **Hybrid Retrieval & Reranking (`server/app/retrieval/`, `lib/platform/retrieval.ts`)**
   - **Dense embeddings**: `intfloat/e5-base-v2` with `query:` / `passage:` prefixes.
   - **Vector DB abstraction**: Disk-persisted **FAISS** (`IndexFlatIP` + JSON sidecar metadata) local default or optional **Pinecone** cloud provider (batched upsert, per-org namespaces, metadata filters, and defense-in-depth checks) selected via `VECTOR_DB_PROVIDER`.
   - **Lexical retrieval**: BM25Okapi over tenant- and KB-filtered chunks.
   - **Fusion**: Weighted linear combination (`0.6 × dense + 0.4 × BM25`) returning **21 candidates**.
   - **Reranking**: `BAAI/bge-reranker-base` cross-encoder narrowing 21 candidates to the **top 5** passages.

6. **Answer Generation & Verification (`server/app/generation/llm_provider.py`, `server/app/verifier/faithfulness.py`)**
   - Primary LLM: **OpenAI GPT-4.1** (`gpt-4.1`).
   - Grounded prompting keeps context concise and requires inline citations (`[1]..[5]`), followed by lexical sentence-level faithfulness verification.
   - Optional Gemini fallback is available in the Next.js preview environment when `OPENAI_API_KEY` is unset.

7. **Experimental Graph Layer (`server/app/graph/neo4j_experimental.py`, `app/api/v1/graph/route.ts`)**
   - Feature-flagged **Neo4j 5** module (`NEO4J_ENABLED=false` by default) extracting deterministic entity co-occurrences and querying them via parameterized Cypher with strict `org_id` and `kb_id` isolation on every node and relationship.
