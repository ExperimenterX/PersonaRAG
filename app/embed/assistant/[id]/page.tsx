"use client";

import React, { useState, useEffect, useRef, use } from "react";
import { MessageSquare, Send, ShieldCheck } from "lucide-react";

interface Message {
  id: string;
  role: "user" | "ai";
  text: string;
  citations?: Array<{ citation_id: number; source_filename: string; page_number?: number }>;
  verification?: { support_rate: number; total_sentences: number; supported_sentences: number };
}

export default function EmbedAssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ title?: string; theme?: string; token?: string }>;
}) {
  const { id } = use(params);
  const search = use(searchParams);

  const title = search.title || "PersonaRAG Assistant";
  const themeColor = search.theme || "#4f46e5";
  const token = search.token || "prag_pub_bhavani_portfolio";

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "ai",
      text: `Hello! I am ${title}. How can I help you today? Ask me anything about the verified knowledge base!`,
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    const userMsg: Message = {
      id: `user_${Date.now()}`,
      role: "user",
      text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch(`/api/v1/assistants/${id}/query`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: text }),
      });

      if (!res.ok) {
        throw new Error(`Error ${res.status}`);
      }

      const data = await res.json();
      const aiMsg: Message = {
        id: `ai_${Date.now()}`,
        role: "ai",
        text: data.answer || "No response received",
        citations: data.citations,
        verification: data.verification,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}`,
          role: "ai",
          text: "Sorry, I am temporarily unable to connect to the knowledge base. Please try again shortly.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-screen w-full bg-slate-50 font-sans text-slate-900">
      {/* Header */}
      <header
        className="px-4 py-3 text-white flex items-center justify-between shadow-xs shrink-0"
        style={{ backgroundColor: themeColor }}
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5" />
          <span className="font-semibold text-sm truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1 text-[11px] bg-white/20 px-2 py-0.5 rounded-full">
          <ShieldCheck className="w-3 h-3 text-white" />
          <span>Grounded RAG</span>
        </div>
      </header>

      {/* Messages */}
      <main className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col max-w-[88%] ${
              m.role === "user" ? "ml-auto items-end" : "mr-auto items-start"
            }`}
          >
            <div
              className={`p-3 rounded-2xl text-xs leading-relaxed ${
                m.role === "user"
                  ? "text-white rounded-tr-xs"
                  : "bg-white text-slate-800 border border-slate-200 shadow-2xs rounded-tl-xs"
              }`}
              style={{ backgroundColor: m.role === "user" ? themeColor : undefined }}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>

              {/* Citations */}
              {m.citations && m.citations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="text-slate-400 font-medium">Sources:</span>
                  {m.citations.slice(0, 3).map((c) => (
                    <span
                      key={c.citation_id}
                      className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono truncate max-w-[140px]"
                    >
                      [{c.citation_id}] {c.source_filename}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {m.verification && (
              <div className="text-[10px] text-slate-400 mt-0.5 px-1 flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    m.verification.support_rate >= 0.6
                      ? "bg-emerald-500"
                      : m.verification.support_rate >= 0.3
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                />
                <span>Support: {(m.verification.support_rate * 100).toFixed(0)}%</span>
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-1.5 text-slate-400 text-xs p-2">
            <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce" />
            <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce [animation-delay:0.2s]" />
            <span className="w-2 h-2 rounded-full bg-slate-300 animate-bounce [animation-delay:0.4s]" />
          </div>
        )}
        <div ref={bottomRef} />
      </main>

      {/* Input */}
      <footer className="p-2.5 bg-white border-t border-slate-200 flex gap-2 shrink-0">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSend()}
          placeholder="Ask a question..."
          className="flex-1 text-xs border border-slate-200 rounded-full px-3.5 py-2 outline-none focus:border-indigo-500"
        />
        <button
          onClick={handleSend}
          disabled={isLoading || !input.trim()}
          className="w-8 h-8 rounded-full text-white flex items-center justify-center shrink-0 disabled:opacity-50 transition-opacity"
          style={{ backgroundColor: themeColor }}
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </footer>
    </div>
  );
}
