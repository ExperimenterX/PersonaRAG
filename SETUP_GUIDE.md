# PersonaRAG Setup & Development Guide (Next.js)

This guide provides instructions for setting up, developing, and running PersonaRAG rewritten in Next.js 15.

---

## Prerequisites

- **Node.js 18+** (Node.js 22 recommended)
- **npm**
- **Gemini API Key** (set `GEMINI_API_KEY` in environment or `.env.local`)

---

## Quick Setup

```bash
# 1. Install dependencies
npm install

# 2. Run dev server on port 3000
npm run dev
```

Navigate to **http://localhost:3000**.

---

## Production Build

```bash
npm run build
npm start
```

---

## Architecture

- `app/page.tsx`: Presentation page introducing Bhavani Shankar, experience, projects, skills, and PersonaRAG architecture.
- `components/ChatWidget.tsx`: Interactive floating chat assistant with typing animations, markdown link rendering, and support rate indicators.
- `lib/rag/`:
  - `data.ts`: Searchable chunks representing Bhavani Shankar's resume, credentials, and achievements.
  - `bm25.ts`: BM25Okapi sparse retrieval.
  - `hybrid.ts`: Hybrid fusion combining semantic and sparse scores with query expansion.
  - `verifier.ts`: Faithfulness verifier calculating sentence-level lexical support.
  - `generator.ts`: Grounded LLM generator using Gemini 2.5 Flash via `@google/genai` (with fallback).
- `app/api/qa/`: REST API endpoint for questions and answers.
- `app/api/search/`: REST API endpoint for raw retrieval results.
- `app/api/health/`: System health check endpoint.
