import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { getVectorStore } from "@/lib/platform/vector_store";
import { platformStore } from "@/lib/platform/store";
import { getNeo4jStatus } from "@/lib/platform/graph";
import { DEFAULT_RATE_LIMIT_RPM } from "@/lib/platform/rate_limiter";
import {
  DEFAULT_OPENAI_MODEL,
  DENSE_WEIGHT,
  RERANK_TOP_K,
  RERANKER_MODEL_NAME,
  RETRIEVAL_CANDIDATE_K,
} from "@/lib/platform/retrieval";
import { DEFAULT_CHUNK_OVERLAP_TOKENS, DEFAULT_CHUNK_SIZE_TOKENS } from "@/lib/platform/ingestion";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/health/ready");
  if (proxied) return proxied;

  const vectorStatus = getVectorStore().getStatus();
  const orgCount = platformStore.organizations.size;
  const assistantCount = platformStore.assistants.size;
  const neo4jStatus = getNeo4jStatus();

  const llmProvider = process.env.OPENAI_API_KEY
    ? "openai"
    : process.env.GEMINI_API_KEY
    ? "gemini"
    : "fallback";

  return NextResponse.json({
    status: "ready",
    checks: {
      vector_store: {
        status: vectorStatus.configured ? "up" : "unconfigured",
        provider: vectorStatus.provider,
        mode: vectorStatus.mode,
        embedding_model: vectorStatus.embedding_model,
        indexed_vectors: vectorStatus.indexed_vectors,
      },
      retrieval: {
        dense_weight: DENSE_WEIGHT,
        bm25_weight: Number((1 - DENSE_WEIGHT).toFixed(4)),
        candidate_count: RETRIEVAL_CANDIDATE_K,
        rerank_top_k: RERANK_TOP_K,
        reranker_model: RERANKER_MODEL_NAME,
      },
      ingestion: {
        chunk_size_tokens: DEFAULT_CHUNK_SIZE_TOKENS,
        chunk_overlap_tokens: DEFAULT_CHUNK_OVERLAP_TOKENS,
        parser: "docling-with-fallback",
      },
      rate_limiter: {
        backend: process.env.REDIS_URL ? "redis-configured" : "in-memory-preview",
        limit_rpm: DEFAULT_RATE_LIMIT_RPM,
        scope: "user:api_key:knowledge_base:assistant",
      },
      multi_tenant_store: {
        status: "up",
        organizations: orgCount,
        assistants: assistantCount,
        reference_db: "mysql",
      },
      llm_provider: {
        status: llmProvider === "fallback" ? "fallback-mode" : "configured",
        provider: llmProvider,
        primary_model: DEFAULT_OPENAI_MODEL,
      },
      neo4j_graph: neo4jStatus,
    },
    timestamp: new Date().toISOString(),
  });
}
