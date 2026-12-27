"use client";

import React, { useState } from "react";
import { Assistant, KnowledgeBase } from "@/lib/platform/types";
import { Bot, Plus, Check, Sliders, ExternalLink } from "lucide-react";

interface Props {
  assistants: Assistant[];
  knowledgeBases: KnowledgeBase[];
  onRefresh: () => void;
  orgId: string;
}

export default function AssistantManager({ assistants, knowledgeBases, onRefresh, orgId }: Props) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [systemPrompt, setSystemPrompt] = useState(
    "You are a helpful AI assistant grounded strictly in verified knowledge."
  );
  const [model, setModel] = useState("gpt-4.1");
  const [temperature, setTemperature] = useState(0.2);
  const [selectedKBs, setSelectedKBs] = useState<string[]>([]);
  const [publicAccess, setPublicAccess] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/assistants", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-org-id": orgId },
        body: JSON.stringify({
          name,
          system_prompt: systemPrompt,
          model,
          temperature,
          knowledge_base_ids: selectedKBs,
          public_access: publicAccess,
        }),
      });

      if (res.ok) {
        setName("");
        setShowCreate(false);
        onRefresh();
      }
    } catch (err) {
      console.error("Create assistant error:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleKB = (kbId: string) => {
    setSelectedKBs((prev) =>
      prev.includes(kbId) ? prev.filter((id) => id !== kbId) : [...prev, kbId]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-5 h-5 text-indigo-600" />
            AI Assistants
          </h2>
          <p className="text-xs text-slate-500">
            Create, configure prompting, and link knowledge bases to your domain-specific agents.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          {showCreate ? "Cancel" : "New Assistant"}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white p-5 rounded-xl border border-indigo-100 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-800">Configure New Assistant</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assistant Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Support Knowledge Agent"
                className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Foundation Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-lg p-2.5 bg-white focus:border-indigo-500 outline-none"
              >
                <option value="gpt-4.1">OpenAI GPT-4.1 (Primary / Default)</option>
                <option value="gpt-4.1-mini">OpenAI GPT-4.1 Mini</option>
                <option value="gemini-2.5-flash">Gemini 2.5 Flash (Optional Fallback)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              System Prompt &amp; Grounding Instructions
            </label>
            <textarea
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full text-xs border border-slate-200 rounded-lg p-2.5 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Link Knowledge Bases
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {knowledgeBases.map((kb) => {
                const selected = selectedKBs.includes(kb.id);
                return (
                  <button
                    type="button"
                    key={kb.id}
                    onClick={() => toggleKB(kb.id)}
                    className={`flex items-center justify-between p-2.5 rounded-lg border text-left text-xs transition-colors ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/50 text-indigo-950 font-medium"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="truncate">{kb.name}</span>
                    {selected && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="public_access"
              checked={publicAccess}
              onChange={(e) => setPublicAccess(e.target.checked)}
              className="rounded text-indigo-600"
            />
            <label htmlFor="public_access" className="text-xs text-slate-600">
              Enable Public Embed Token (Allows embedding widget without exposing private API keys)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors"
            >
              {isSubmitting ? "Creating..." : "Save Assistant"}
            </button>
          </div>
        </form>
      )}

      {/* Assistant Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {assistants.map((asst) => (
          <div
            key={asst.id}
            className="bg-white rounded-xl p-5 border border-slate-200/90 shadow-2xs space-y-3 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-sm text-slate-900">{asst.name}</h3>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">{asst.id}</p>
                </div>
                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                  {asst.status}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-2 line-clamp-2">{asst.description}</p>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex justify-between text-slate-500 text-[11px]">
                <span>Model: <strong className="text-slate-800">{asst.model}</strong></span>
                <span>Linked KBs: <strong className="text-slate-800">{asst.knowledge_base_ids.length}</strong></span>
              </div>
              <div className="flex justify-between text-slate-400 text-[10px]">
                <span>Fusion: {Math.round((asst.dense_weight ?? 0.6) * 100)}% Dense / {Math.round((1 - (asst.dense_weight ?? 0.6)) * 100)}% BM25</span>
                <span>{asst.candidate_count ?? 21} candidates → Top {asst.top_k}</span>
              </div>

              {asst.public_token && (
                <div className="flex items-center justify-between bg-slate-50 p-2 rounded-lg text-[11px]">
                  <span className="text-slate-500 truncate mr-2">
                    Token: <code className="font-mono text-indigo-700">{asst.public_token}</code>
                  </span>
                  <a
                    href={`/embed/assistant/${asst.id}?token=${asst.public_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-600 hover:text-indigo-800 flex items-center gap-1 shrink-0 font-medium"
                  >
                    Preview <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
