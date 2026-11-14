"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { MessageSquare, X, Info } from "lucide-react";
import { VerificationResult } from "@/lib/rag/types";

interface Message {
  id: number;
  role: "user" | "ai";
  text: string;
  isTypingIndicator?: boolean;
  meta?: {
    type?: string;
    source?: string;
    intent?: string;
    verification?: VerificationResult | null;
  };
}

interface ChatWidgetProps {
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
}

export default function ChatWidget({ initialPrompt, onClearInitialPrompt }: ChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [userInput, setUserInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const chatBodyRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    if (chatBodyRef.current) {
      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    }
  }, []);

  const getSupportColor = (supportRate?: number | null) => {
    if (supportRate === null || supportRate === undefined) return "bg-gray-400";
    if (supportRate >= 0.6) return "bg-emerald-500";
    if (supportRate >= 0.3) return "bg-amber-500";
    return "bg-rose-500";
  };

  const toggleChat = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next && messages.length === 0) {
        setMessages([
          {
            id: Date.now(),
            role: "ai",
            text: "Hey! I'm Bhavani Shankar's personal AI assistant. Ask me anything about Bhavani Shankar's experience, projects, skills or interests. You can also ask for his hobbies if you'd like to know more about him! 😉",
            meta: { type: "welcome", source: "backend" },
          },
        ]);
      }
      return next;
    });
  }, [messages.length]);

  const toggleInfo = () => setShowInfo((prev) => !prev);

  // Typewriter effect
  const typeMessage = async (messageId: number, fullText: string, speed = 18) => {
    for (let i = 1; i <= fullText.length; i++) {
      const currentSub = fullText.slice(0, i);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: currentSub } : m))
      );
      scrollToBottom();
      await new Promise((resolve) => setTimeout(resolve, speed));
    }
  };

  const callBackendAPI = async (userText: string) => {
    try {
      const response = await fetch(`/api/qa?q=${encodeURIComponent(userText)}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      return {
        success: true,
        answer: data.answer || "No answer provided",
        citations: data.citations || [],
        verification: data.verification || null,
      };
    } catch (error) {
      console.error("API Error:", error);
      return { success: false, error: String(error) };
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const text = (textToSend || userInput).trim();
    if (!text || isTyping) return;

    // User message
    const userMsgId = Date.now();
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        text,
        meta: { source: "user-input" },
      },
    ]);
    setUserInput("");
    setIsTyping(true);
    setTimeout(scrollToBottom, 50);

    // Typing indicator
    const typingMessageId = Date.now() + 1;
    setMessages((prev) => [
      ...prev,
      {
        id: typingMessageId,
        role: "ai",
        text: "●●●",
        isTypingIndicator: true,
      },
    ]);
    setTimeout(scrollToBottom, 50);

    const result = await callBackendAPI(text);

    // Remove typing indicator
    setMessages((prev) => prev.filter((m) => m.id !== typingMessageId));
    setIsTyping(false);

    const aiMessageId = Date.now() + 2;
    if (result.success) {
      setMessages((prev) => [
        ...prev,
        {
          id: aiMessageId,
          role: "ai",
          text: "",
          meta: {
            type: "answer",
            verification: result.verification,
          },
        },
      ]);
      await typeMessage(aiMessageId, result.answer, 18);
    } else {
      const errorText =
        "Sorry, my personal assistant is busy taking care of other things right now. Please try again in a moment! 🤖";
      setMessages((prev) => [
        ...prev,
        {
          id: aiMessageId,
          role: "ai",
          text: "",
          meta: { type: "error" },
        },
      ]);
      await typeMessage(aiMessageId, errorText, 20);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // If page passes an initial prompt (e.g. from clicking example query)
  useEffect(() => {
    if (initialPrompt) {
      setIsOpen(true);
      if (messages.length === 0) {
        setMessages([
          {
            id: Date.now(),
            role: "ai",
            text: "Hey! I'm Bhavani Shankar's personal AI assistant. Ask me anything about Bhavani Shankar's experience, projects, skills or interests. You can also ask for his hobbies if you'd like to know more about him! 😉",
            meta: { type: "welcome", source: "backend" },
          },
        ]);
      }
      sendMessage(initialPrompt);
      if (onClearInitialPrompt) onClearInitialPrompt();
    }
  }, [initialPrompt]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Render markdown links and bold formatting safely
  const renderFormattedText = (rawText: string) => {
    if (!rawText) return null;

    // Split on markdown link [text](url)
    const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(rawText)) !== null) {
      if (match.index > lastIndex) {
        parts.push(rawText.substring(lastIndex, match.index));
      }
      parts.push(
        <a
          key={match.index}
          href={match[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-medium hover:opacity-80 transition-opacity"
        >
          {match[1]}
        </a>
      );
      lastIndex = linkRegex.lastIndex;
    }

    if (lastIndex < rawText.length) {
      parts.push(rawText.substring(lastIndex));
    }

    return parts;
  };

  return (
    <div className="fixed right-6 bottom-6 z-50">
      {/* Floating Action Button */}
      <button
        onClick={toggleChat}
        className="w-[52px] h-[52px] rounded-full border-0 bg-gradient-to-br from-[#4f46e5] to-[#818cf8] text-white text-2xl shadow-xl flex items-center justify-center cursor-pointer transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl"
        title="Open PersonaRAG Chat"
        aria-label="Open PersonaRAG Chat"
      >
        <MessageSquare className="w-6 h-6" />
      </button>

      {/* Chat panel */}
      {isOpen && (
        <div className="absolute bottom-[70px] right-0 w-[380px] sm:w-[420px] max-h-[600px] h-[540px] bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 animate-in fade-in slide-in-from-bottom-2 duration-200">
          {/* Header */}
          <header className="px-4 py-3 bg-gradient-to-r from-[#4673e5] to-[#6366f1] text-white flex items-center justify-between shadow-sm">
            <div>
              <div className="text-sm font-semibold flex items-center gap-1.5">
                <span>PersonaRAG – Personal AI</span>
                <button
                  type="button"
                  onClick={toggleInfo}
                  className="bg-white/20 hover:bg-white/30 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs transition-colors"
                  title="About PersonaRAG"
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              <div className="text-xs text-white/90">Ask about Bhavani Shankar&apos;s profile</div>
            </div>
            <button
              type="button"
              onClick={toggleChat}
              className="text-white hover:text-white/80 p-1 text-xl leading-none cursor-pointer"
              aria-label="Close Chat"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          {/* Info Modal */}
          {showInfo && (
            <div
              className="absolute inset-0 bg-black/50 flex items-center justify-center z-20 p-4"
              onClick={toggleInfo}
            >
              <div
                className="bg-white rounded-xl w-full max-w-[360px] max-h-[85%] overflow-y-auto shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="p-4 bg-gradient-to-r from-[#4f46e5] to-[#6366f1] text-white flex justify-between items-center rounded-t-xl">
                  <h3 className="text-base font-semibold">About PersonaRAG</h3>
                  <button
                    onClick={toggleInfo}
                    className="bg-white/20 hover:bg-white/30 rounded-full w-7 h-7 flex items-center justify-center text-white"
                  >
                    ×
                  </button>
                </div>
                <div className="p-4 text-xs leading-relaxed text-slate-700 space-y-3">
                  <p>
                    <strong>PersonaRAG</strong> is an AI-powered assistant using Retrieval-Augmented
                    Generation (RAG) to answer questions about Bhavani Shankar&apos;s professional
                    background.
                  </p>

                  <h4 className="font-semibold text-slate-900 text-sm">How it works:</h4>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>
                      🔍 <strong>Retrieval:</strong> Searches through resume data, documents, and
                      certifications using Hybrid (Dense + BM25) search.
                    </li>
                    <li>
                      🧠 <strong>Generation:</strong> Uses Gemini LLM to create natural, contextual
                      answers grounded solely in facts.
                    </li>
                    <li>
                      ✅ <strong>Verification:</strong> Faithfulness verifier checks lexical support
                      rate across context sentences.
                    </li>
                  </ul>

                  <h4 className="font-semibold text-slate-900 text-sm">Support Rate Indicator:</h4>
                  <div className="p-2.5 bg-slate-50 rounded-lg border-l-4 border-indigo-600 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                      <span>
                        <strong>Green (≥60%):</strong> High confidence - answer strongly supported
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0"></span>
                      <span>
                        <strong>Yellow (30-60%):</strong> Medium confidence - partial support
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
                      <span>
                        <strong>Red (&lt;30%):</strong> Low confidence - limited support
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-400 shrink-0"></span>
                      <span>
                        <strong>Gray:</strong> No verification data available
                      </span>
                    </div>
                  </div>

                  <p className="p-2.5 bg-amber-50 text-amber-900 rounded-lg border-l-4 border-amber-500 text-[11px]">
                    💡 The colored dot next to each AI response shows how well the answer is
                    supported by the retrieved documents.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Body */}
          <main
            ref={chatBodyRef}
            className="flex-1 p-3 overflow-y-auto bg-slate-50 space-y-3"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col max-w-[85%] ${
                  msg.role === "user" ? "ml-auto items-end" : "mr-auto items-start"
                }`}
              >
                <div className="flex items-start gap-1.5">
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      msg.role === "user"
                        ? "bg-[#4f46e5] text-white rounded-tr-sm"
                        : "bg-[#eef2ff] text-slate-900 rounded-tl-sm"
                    } ${msg.isTypingIndicator ? "animate-pulse font-bold tracking-widest" : ""}`}
                  >
                    {renderFormattedText(msg.text)}
                  </div>

                  {msg.role === "ai" &&
                    msg.meta?.verification &&
                    !msg.isTypingIndicator && (
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 shadow-sm cursor-help ${getSupportColor(
                          msg.meta.verification.support_rate
                        )}`}
                        title={`Support Rate: ${(
                          msg.meta.verification.support_rate * 100
                        ).toFixed(0)}% (${msg.meta.verification.supported_sentences}/${
                          msg.meta.verification.total_sentences
                        } sentences)`}
                      />
                    )}
                </div>

                {msg.meta && !msg.isTypingIndicator && (
                  <div className="text-[10px] text-slate-500 mt-0.5 px-1">
                    {msg.role === "ai" ? `AI • ${msg.meta.intent || msg.meta.type || "rag"}` : "User"}
                  </div>
                )}
              </div>
            ))}
          </main>

          {/* Footer */}
          <footer className="p-2.5 border-t border-slate-200 bg-white flex gap-2 items-end">
            <textarea
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isTyping}
              className="flex-1 resize-none text-xs rounded-xl border border-slate-300 p-2 focus:border-[#4f46e5] focus:outline-none focus:ring-1 focus:ring-[#4f46e5]/30 disabled:bg-slate-100 disabled:cursor-not-allowed"
              placeholder="Type a message…"
              rows={2}
            />
            <button
              onClick={() => sendMessage()}
              disabled={isTyping || !userInput.trim()}
              className="border-0 rounded-full px-3.5 py-2 bg-[#4f46e5] text-white text-xs font-medium cursor-pointer hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              {isTyping ? "..." : "Send"}
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
