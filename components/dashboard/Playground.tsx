"use client";

import React, { useState } from "react";
import { Assistant, GroundedAnswer } from "@/lib/platform/types";
import { Play, Send, ShieldCheck, Zap, Info, ChevronDown, ChevronUp } from "lucide-react";

interface Props {
  assistants: Assistant[];
  orgId: string;
}

export default function Playground({ assistants, orgId }: Props) {
  const [selectedAsstId, setSelectedAsstId] = useState<string>(
    assistants[0]?.id || ""
  );
  const [query, setQuery] = useState("");
  const [temperature, setTemperature] = useState(0.2);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<GroundedAnswer | null>(null);
  const [showInspector, setShowInspector] = useState(true);

  const selectedAssistant = assistants.find((a) => a.id === selectedAsstId) || assistants[0];

  const handleQuery = async (queryText?: string) => {
    const text = (queryText || query).trim();
    if (!text || !selectedAssistant || isLoading) return;

    setIsLoading(true);
    try {
      const res = await fetch(`/api/v1/assistants/${selectedAssistant.id}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-org-id": orgId },
        body: JSON.stringify({ query: text, temperature }),
      });

      if (res.ok) {
        const data = await res.json();
        setResult(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const sampleQueries = [
    "What engineering experience does Bhavani have at Bosch?",
    "Which programming languages and frameworks are in his tech stack?",
    "What certifications does he hold in AWS and Cloud DevOps?",
    "Describe the architecture and retrieval pipeline of PersonaRAG.",
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Play className="w-5 h-5 text-indigo-600" />
            Assistant Playground
          </h2>
          <p className="text-xs text-slate-500">
            Test grounded RAG queries, inspect retrieved passages, and audit sentence-level faithfulness.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-700">Active Assistant:</label>
          <select
            value={selectedAsstId}
            onChange={(e) => {
              setSelectedAsstId(e.target.value);
              setResult(null);
            }}
            className="text-xs border border-slate-200 rounded-lg p-2 bg-white outline-none focus:border-indigo-500 font-medium"
          >
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.model})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Playground Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Side: Query & Answer */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Query Prompt
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleQuery()}
                  placeholder="Ask a factual question grounded in the assistant's knowledge base..."
                  className="flex-1 text-xs border border-slate-200 rounded-lg p-3 outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => handleQuery()}
                  disabled={isLoading || !query.trim()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isLoading ? "Generating..." : "Query"}
                </button>
              </div>
            </div>

            {/* Quick Sample Prompts */}
            <div>
              <span className="text-[11px] font-medium text-slate-400 block mb-1.5">
                Suggested Test Prompts:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {sampleQueries.map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setQuery(q);
                      handleQuery(q);
                    }}
                    className="text-[11px] bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700 border border-slate-200 rounded-md px-2.5 py-1 text-left transition-colors"
                  >
                    &ldquo;{q}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Answer Display */}
          {result && (
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Grounded Response
                </span>

                <div className="flex items-center gap-2">
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1.5 ${
                      result.verification.support_rate >= 0.6
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        result.verification.support_rate >= 0.6 ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    Faithfulness: {(result.verification.support_rate * 100).toFixed(0)}%
                  </span>
                </div>
              </div>

              <div className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                {result.answer}
              </div>

              {/* Citations Footer */}
              <div className="pt-3 border-t border-slate-100 space-y-1">
                <span className="text-[11px] font-medium text-slate-400">Cited Evidences:</span>
                <div className="flex flex-wrap gap-2">
                  {result.citations.map((c) => (
                    <span
                      key={c.citation_id}
                      className="bg-indigo-50 border border-indigo-100 text-indigo-700 text-[10px] px-2 py-1 rounded-md"
                    >
                      [{c.citation_id}] {c.source_filename}
                      {c.page_number ? ` (p. ${c.page_number})` : ""}
                      {c.section ? ` - ${c.section}` : ""}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-between items-center text-[10px] text-slate-400 pt-2 border-t border-slate-50">
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-500" /> Latency: {result.usage.latency_ms} ms
                </span>
                <span>
                  Tokens In: {result.usage.tokens_in} • Tokens Out: {result.usage.tokens_out}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Retrieval Inspection Panel */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-indigo-600" />
                Retrieval Inspector
              </h3>
              <button
                onClick={() => setShowInspector(!showInspector)}
                className="text-slate-400 hover:text-slate-600"
              >
                {showInspector ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {showInspector && (
              <div className="space-y-3">
                <p className="text-[11px] text-slate-500">
                  Hybrid retrieval (0.6 dense / 0.4 BM25) over FAISS or optional Pinecone: 21 candidates reranked to top 5 (BAAI/bge-reranker-base in Python backend).
                </p>

                {result?.retrieved_contexts ? (
                  <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
                    {result.retrieved_contexts.map((ctx, idx) => (
                      <div
                        key={ctx.chunk_id}
                        className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-1.5"
                      >
                        <div className="flex justify-between items-center font-semibold text-slate-800 text-[11px]">
                          <span className="truncate max-w-[160px]">
                            #{idx + 1} {ctx.source_filename}
                          </span>
                          <span className="font-mono text-indigo-600 text-[10px]">
                            Score: {(ctx.score * 100).toFixed(1)}%
                          </span>
                        </div>
                        <p className="text-slate-600 line-clamp-3 leading-relaxed text-[11px]">
                          {ctx.content}
                        </p>
                        <div className="flex flex-wrap gap-2 text-[10px] text-slate-400 font-mono">
                          {ctx.dense_score !== undefined && (
                            <span>Dense: {(ctx.dense_score * 100).toFixed(0)}%</span>
                          )}
                          {ctx.bm25_score !== undefined && (
                            <span>BM25: {(ctx.bm25_score * 100).toFixed(0)}%</span>
                          )}
                          {ctx.rerank_score !== undefined && (
                            <span>Rerank: {(ctx.rerank_score * 100).toFixed(0)}%</span>
                          )}
                          {ctx.page_number && <span>Page: {ctx.page_number}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    Run a query to inspect vector matching scores, BM25 rank, and retrieved passages.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
