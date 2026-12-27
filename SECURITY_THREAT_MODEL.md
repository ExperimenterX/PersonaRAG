# PersonaRAG Security Threat Model

| Threat | Mitigation |
| :--- | :--- |
| **Cross-tenant data leakage** | Every vector search (FAISS and Pinecone) and BM25 query requires mandatory `org_id` and `kb_id` scoping; Pinecone additionally isolates tenants by namespace. |
| **API key theft / timing attacks** | Keys (`prag_live_...`) are generated with 256-bit cryptographic entropy, stored solely as SHA-256 hashes, and checked with constant-time comparison (`crypto.timingSafeEqual` / `hmac.compare_digest`). |
| **Rate abuse / cost exhaustion** | Sliding-window rate limiting enforces **10 requests/minute** per user/API key, scoped to `(api_key, knowledge_base, assistant)` via Redis 7 (with in-memory fallback in preview). |
| **Hardcoded secrets in Git** | All credentials use environment variables documented in `.env.example`. `.gitignore` excludes `.env`, `.env.*`, and `server/artifacts/`. |
| **SQL / Cypher injection** | MySQL uses parameterized SQLAlchemy queries. Experimental Neo4j uses strictly parameterized Cypher statements. |
| **Untrusted HTML / document XSS** | HTML ingestion strips `<script>` and `<style>` tags and React renders text safely without raw HTML injection. |
| **Forged Google tokens** | When `GOOGLE_CLIENT_ID` is set, ID tokens are verified against Google's token verification API with strict audience (`aud`) and `email_verified` checks. |
