import { NextResponse } from "next/server";
import { globalVectorStore } from "@/lib/platform/vector_store";
import { platformStore } from "@/lib/platform/store";

export async function GET() {
  const vectorCount = globalVectorStore.getPointCount();
  const orgCount = platformStore.organizations.size;
  const assistantCount = platformStore.assistants.size;

  return NextResponse.json({
    status: "ready",
    checks: {
      vector_store: { status: "up", indexed_vectors: vectorCount },
      multi_tenant_store: { status: "up", organizations: orgCount, assistants: assistantCount },
      llm_provider: {
        status: process.env.GEMINI_API_KEY ? "configured" : "fallback-mode",
        model: "gemini-2.5-flash",
      },
    },
    timestamp: new Date().toISOString(),
  });
}
