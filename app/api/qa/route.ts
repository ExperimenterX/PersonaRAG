import { NextRequest, NextResponse } from "next/server";
import { HybridRetriever } from "@/lib/rag/hybrid";
import { FaithfulnessVerifier } from "@/lib/rag/verifier";
import { generateAnswer } from "@/lib/rag/generator";

const retriever = new HybridRetriever();
const verifier = new FaithfulnessVerifier();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || searchParams.get("question") || "";

  if (!q.trim()) {
    return NextResponse.json({ error: "Query parameter 'q' is required" }, { status: 400 });
  }

  // 1. Retrieval
  const contexts = retriever.retrieve(q, 8);

  // 2. Generation
  const { answer, citations } = await generateAnswer(q, contexts);

  // 3. Verification
  const verification = verifier.verify(answer, contexts);

  return NextResponse.json({
    question: q,
    answer,
    citations,
    contexts,
    verification,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const q = body.q || body.question || "";

    if (!q.trim()) {
      return NextResponse.json({ error: "Field 'q' or 'question' is required" }, { status: 400 });
    }

    const contexts = retriever.retrieve(q, 8);
    const { answer, citations } = await generateAnswer(q, contexts);
    const verification = verifier.verify(answer, contexts);

    return NextResponse.json({
      question: q,
      answer,
      citations,
      contexts,
      verification,
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
}
