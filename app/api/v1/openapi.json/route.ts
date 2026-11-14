import { NextResponse } from "next/server";

export async function GET() {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "PersonaRAG Multi-Tenant AI Knowledge Platform API",
      version: "1.0.0",
      description:
        "Commercial multi-tenant API for managing AI assistants, knowledge bases, document ingestion, and grounded RAG query generation with lexical faithfulness verification.",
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
          description: "Cryptographically secure API key with scopes.",
        },
      },
    },
    paths: {
      "/assistants/{id}/query": {
        post: {
          summary: "Execute Grounded RAG Query",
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
                    temperature: { type: "number", example: 0.2 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Grounded answer with citations and verification support rate",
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
        post: { summary: "Ingest and Index Document into Vector Store", security: [{ ApiKeyAuth: [] }] },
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
