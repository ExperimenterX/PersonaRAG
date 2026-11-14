import { NextRequest, NextResponse } from "next/server";
import { HybridRetriever } from "@/lib/rag/hybrid";

const retriever = new HybridRetriever();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const k = parseInt(searchParams.get("k") || "10", 10);

  if (!q.trim()) {
    return NextResponse.json({ error: "Query parameter 'q' is required" }, { status: 400 });
  }

  const results = retriever.retrieve(q, Math.max(1, Math.min(k, 50)));

  return NextResponse.json({
    query: q,
    results: results.map((r) => ({
      content: r.content,
      score: r.meta.hybrid_score,
      meta: r.meta,
    })),
  });
}
