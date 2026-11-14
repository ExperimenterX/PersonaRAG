import { NextResponse } from "next/server";
import { DOCUMENT_CHUNKS } from "@/lib/rag/data";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    generation_backend: process.env.GEMINI_API_KEY ? "gemini" : "local-grounded",
    model: "gemini-2.5-flash",
    docs_indexed: DOCUMENT_CHUNKS.length,
  });
}
