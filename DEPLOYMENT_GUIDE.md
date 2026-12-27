# PersonaRAG Deployment & Docker Guide

## Full-Stack Docker Compose (Local Reproduction)

1. Copy the template and set strong local passwords:

```bash
cp .env.example .env
```

2. Build and launch all 5 services (`web`, `api`, `mysql`, `redis`, `neo4j`):

```bash
docker compose up --build
```

3. Optional: pre-cache `intfloat/e5-base-v2`, `BAAI/bge-reranker-base`, and Docling weights into the backend image:

```bash
PRELOAD_MODELS=true docker compose up --build
```

4. Check readiness:

```bash
curl http://localhost:8000/api/v1/health/ready
curl http://localhost:3000/api/v1/health/ready
```

## Switching to Pinecone Cloud Vectors

Update `.env` and restart `api`:

```env
VECTOR_DB_PROVIDER=pinecone
PINECONE_API_KEY=your_pinecone_api_key
PINECONE_INDEX_NAME=personarag
PINECONE_HOST=https://your-index-host.svc.region.pinecone.io
```

## Enabling Experimental Neo4j Indexing

Update `.env` and restart `api` (`neo4j` is already started by Docker Compose):

```env
NEO4J_ENABLED=true
```

## Production Hardening Checklist

- Set `ALLOW_DEV_ORG_HEADER=false` so all requests require verified Bearer API keys.
- Terminate TLS at a reverse proxy and restrict `CORS_ORIGINS`.
- Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `OPENAI_API_KEY` via secret management.
- Back up `mysql_data`, `faiss_artifacts`, and `neo4j_data` volumes if using persistent local storage.
