import { NextResponse } from "next/server";

export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "PersonaRAG Multi-Tenant AI Knowledge Platform API",
      version: "1.0.0",
      description:
        "Multi-tenant RAG API supporting Google OAuth workspaces, Docling document ingestion (200-token chunks, 30-token overlap), hybrid BM25 + dense retrieval (0.6 dense weight, 21 candidates reranked to top 5 with BAAI/bge-reranker-base), FAISS/Pinecone vector store switching, OpenAI GPT-4.1 generation, and scoped 10 req/min Redis rate limiting.",
    },
    servers: [
      {
        url: "/api/v1",
        description: "PersonaRAG API v1",
      },
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "prag_live_...",
          description: "Cryptographically secure SHA-256 hashed API key with scopes.",
        },
      },
    },
    paths: {
      "/assistants/{id}/query": {
        post: {
          summary: "Execute Grounded Hybrid RAG Query",
          security: [{ ApiKeyAuth: [] }],
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["query"],
                  properties: {
                    query: { type: "string", example: "What experience does Bhavani have at Bosch?" },
                    kb_id: { type: "string", description: "Optional knowledge base filter within assistant scope" },
                    temperature: { type: "number", example: 0.2 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Grounded answer with citations, reranked top-5 contexts, pipeline metadata, and verification support rate",
            },
            "429": {
              description: "Rate limit exceeded (10 requests/minute per user/API key, knowledge base, and assistant)",
            },
          },
        },
      },
      "/assistants": {
        get: { summary: "List Assistants for Tenant", security: [{ ApiKeyAuth: [] }] },
        post: { summary: "Create New Assistant", security: [{ ApiKeyAuth: [] }] },
      },
      "/knowledge-bases": {
        get: { summary: "List Knowledge Bases", security: [{ ApiKeyAuth: [] }] },
        post: { summary: "Create Knowledge Base", security: [{ ApiKeyAuth: [] }] },
      },
      "/documents": {
        get: { summary: "List Documents", security: [{ ApiKeyAuth: [] }] },
        post: { summary: "Ingest and Index Document into FAISS or Pinecone Vector Store", security: [{ ApiKeyAuth: [] }] },
      },
      "/api-keys": {
        get: { summary: "List API Keys (Prefix only)", security: [{ ApiKeyAuth: [] }] },
        post: { summary: "Generate Cryptographically Secure API Key", security: [{ ApiKeyAuth: [] }] },
      },
      "/usage": {
        get: { summary: "Get Tenant Usage & Quota Consumption", security: [{ ApiKeyAuth: [] }] },
      },
    },
  };

  return NextResponse.json(spec);
}
