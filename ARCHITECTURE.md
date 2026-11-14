# PersonaRAG Architecture & Technical Design

## 1. System Architecture Overview

PersonaRAG is structured as a **modular monolith** with independent asynchronous ingestion workers, multi-tenant isolation at both relational and vector database layers, and provider-neutral generative LLM interfaces.

```
                           +------------------------------------------+
                           |  Client Applications & Embeddable Widget |
                           +--------------------+---------------------+
                                                |
                                      HTTPS (Port 3000 / 8000)
                                                |
                           +--------------------v---------------------+
                           |   API Gateway & Auth Middleware Layer    |
                           |  (Key Auth, Constant-Time Hash, Scopes)  |
                           +--------------------+---------------------+
                                                |
         +--------------------------------------+--------------------------------------+
         |                                                                             |
+--------v-------------------+                                              +----------v------------------+
|   Query & Retrieval Engine |                                              | Document Ingestion Pipeline |
|  - Tenant Vector Filter    |                                              |  - Upload Validation        |
|  - Dense Cosine Similarity |                                              |  - Content Deduplication    |
|  - Sparse BM25 Fusion      |                                              |  - Docling Normalization    |
|  - Cross-Encoder Reranking |                                              |  - Semantic Chunker         |
+--------+-------------------+                                              +----------+------------------+
         |                                                                             |
         | Context Chunks                                                              | Async Tasks
         |                                                                             |
+--------v-------------------+   +--------------------+   +-------------------+   +----v--------------------+
| LLM Generator & Verifier   |   |   Qdrant Vector DB |   | PostgreSQL Store  |   | Celery / Redis Queue    |
| - Gemini 2.5 Flash / OpenAI|   | - Tenant Payload   |   | - Users & Orgs    |   | - Durable State Tracking|
| - Citations Mapper         |   | - Cosine Vectors   |   | - Assistants & KBs|   | - Bounded Backoff       |
| - Lexical Faithfulness     |   | - Strict Isolation |   | - API Keys        |   | - Idempotent Ingestion  |
+----------------------------+   +--------------------+   +-------------------+   +-------------------------+
```

---

## 2. Multi-Tenant Data Hierarchy

```
User (Account, Email, Password Hash)
  └── OrganizationMember (Role: owner, admin, developer, viewer)
        └── Organization / Workspace (Tenant boundary, plan, quotas)
              ├── Assistant (Name, System Prompt, Model, Temperature, Top-K)
              │     └── AssistantKnowledgeBases (Linked KBs)
              ├── Knowledge Base (Name, Description, Embedding Model, Dimensions)
              │     └── Document (Filename, Content Hash, File Size, State)
              │           └── Chunk (Chunk Index, Content, Page, Heading, Tokens)
              │                 └── Vector in Qdrant (Payload: org_id, kb_id, doc_id)
              ├── ApiKey (Secret Verifier SHA-256, Prefix, Scopes, Rate Limits)
              └── UsageRecord (Timestamp, Tokens In/Out, Latency, Status)
```

---

## 3. Grounded Retrieval & Verification Pipeline

1. **Request Intake**:
   - Client sends `POST /api/v1/assistants/{id}/query` with `Authorization: Bearer prag_live_...`.
   - Middleware extracts API key, hashes with SHA-256, verifies key status and `assistant:query` scope.
2. **Tenant Boundary Enforcement**:
   - Confirms that the target Assistant belongs to the authenticated `org_id`.
   - Obtains authorized `knowledge_base_ids`.
3. **Hybrid Search**:
   - **Dense Search**: Queries Qdrant with mandatory payload filter `filter.must = [{ key: "org_id", match: { value: orgId } }]`.
   - **Sparse Search**: BM25 lexical token scoring over tenant document chunks with domain query expansion.
   - **Score Fusion**: Linear combination: $S_{\text{fused}} = 0.65 \times S_{\text{dense}} + 0.35 \times S_{\text{sparse}}$.
4. **Context Assembly**:
   - Sorts top candidate chunks by fused score.
   - Truncates to assistant's `top_k` setting.
   - Assembles prompt with strict grounding rules: answers must reference citations `[1]`, `[2]` and declare if facts are missing.
5. **Generation & Lexical Faithfulness Verification**:
   - Generates response via Gemini 2.5 Flash.
   - Evaluates sentence-by-sentence lexical overlap against retrieved contexts.
   - Returns support rate percentage with visual traffic-light indicators.
6. **Usage Accounting**:
   - Records tokens consumed, latency in milliseconds, and retrieved chunk count against tenant quotas.
