# PersonaRAG Known Limitations

- **Live External Credentials Required for Cloud Services**: Pinecone (`PINECONE_*`), OpenAI GPT-4.1 (`OPENAI_API_KEY`), and Google OAuth (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) are implemented in full code and unit-tested locally, but require your credentials for live end-to-end calls.
- **Docker Daemon Unavailable in Hosted Build Sandbox**: `Dockerfile`, `server/Dockerfile.backend`, and `docker-compose.yml` are fully configured and statically verified; running `docker compose up --build` must be executed on a local machine with Docker installed.
- **First Startup Model Download**: When `PRELOAD_MODELS=false` (default), `intfloat/e5-base-v2`, `BAAI/bge-reranker-base`, and Docling layout models download on first use into the persistent `hf_model_cache` volume.
- **Standalone Next.js Preview Mode**: Without `BACKEND_API_URL` set, the Next.js app uses in-memory storage and deterministic local adapters rather than MySQL, Redis, Docling, or native FAISS/E5/BGE models.
- **Experimental Neo4j Scope**: Tracks tenant-/KB-isolated `MENTIONED_IN` and weighted `CO_OCCURS_WITH` links across documents using deterministic entity extraction; it does not implement a full GraphRAG pipeline.
