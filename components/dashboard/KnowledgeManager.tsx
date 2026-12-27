"use client";

import React, { useState } from "react";
import { KnowledgeBase, Document } from "@/lib/platform/types";
import { Database, UploadCloud, FileText, Trash2, Eye, Plus, CheckCircle2 } from "lucide-react";

interface Props {
  knowledgeBases: KnowledgeBase[];
  documents: Document[];
  onRefresh: () => void;
  orgId: string;
}

export default function KnowledgeManager({ knowledgeBases, documents, onRefresh, orgId }: Props) {
  const [selectedKBId, setSelectedKBId] = useState<string>(
    knowledgeBases[0]?.id || ""
  );
  const [showNewKB, setShowNewKB] = useState(false);
  const [kbName, setKbName] = useState("");
  const [kbDesc, setKbDesc] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadText, setUploadText] = useState("");
  const [uploadFilename, setUploadFilename] = useState("");
  const [viewingDocStatus, setViewingDocStatus] = useState<any | null>(null);

  const handleCreateKB = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbName.trim()) return;

    try {
      const res = await fetch("/api/v1/knowledge-bases", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-org-id": orgId },
        body: JSON.stringify({ name: kbName, description: kbDesc }),
      });
      if (res.ok) {
        setKbName("");
        setKbDesc("");
        setShowNewKB(false);
        onRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedKBId) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("kb_id", selectedKBId);
      formData.append("file", file);
      const res = await fetch("/api/v1/documents/upload", {
        method: "POST",
        headers: { "x-org-id": orgId },
        body: formData,
      });

      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error("Upload error:", err);
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const handleManualUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFilename || !uploadText || !selectedKBId) return;

    setIsUploading(true);
    try {
      const res = await fetch("/api/v1/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-org-id": orgId },
        body: JSON.stringify({
          kb_id: selectedKBId,
          name: uploadFilename,
          content: uploadText,
        }),
      });

      if (res.ok) {
        setUploadFilename("");
        setUploadText("");
        onRefresh();
      }
    } catch (err) {
      console.error("Upload error:", err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!confirm("Are you sure you want to delete this document and all its indexed vector embeddings?")) {
      return;
    }

    try {
      const res = await fetch(`/api/v1/documents/${docId}`, {
        method: "DELETE",
        headers: { "x-org-id": orgId },
      });
      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error("Delete doc error:", err);
    }
  };

  const handleInspectDoc = async (docId: string) => {
    try {
      const res = await fetch(`/api/v1/documents/${docId}/status`, {
        headers: { "x-org-id": orgId },
      });
      if (res.ok) {
        const data = await res.json();
        setViewingDocStatus(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const filteredDocs = documents.filter((d) => !selectedKBId || d.kb_id === selectedKBId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-600" />
            Knowledge Bases &amp; Documents
          </h2>
          <p className="text-xs text-slate-500">
            Upload PDFs, DOCX, Markdown, Text, or HTML. Parsed via Docling, split into 200-token chunks (30-token overlap), and indexed in FAISS or optional Pinecone.
          </p>
        </div>
        <button
          onClick={() => setShowNewKB(!showNewKB)}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          {showNewKB ? "Cancel" : "New Knowledge Base"}
        </button>
      </div>

      {showNewKB && (
        <form
          onSubmit={handleCreateKB}
          className="bg-white p-5 rounded-xl border border-indigo-100 shadow-sm space-y-3"
        >
          <h3 className="text-sm font-semibold text-slate-800">Create Knowledge Base</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
              <input
                type="text"
                required
                value={kbName}
                onChange={(e) => setKbName(e.target.value)}
                placeholder="e.g. Product Documentation"
                className="w-full text-xs border border-slate-200 rounded-lg p-2.5 outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={kbDesc}
                onChange={(e) => setKbDesc(e.target.value)}
                placeholder="e.g. Official user guides and release notes"
                className="w-full text-xs border border-slate-200 rounded-lg p-2.5 outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-medium"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Select active KB tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
        {knowledgeBases.map((kb) => (
          <button
            key={kb.id}
            onClick={() => setSelectedKBId(kb.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 ${
              selectedKBId === kb.id
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            {kb.name} ({kb.document_count} docs)
          </button>
        ))}
      </div>

      {/* Ingestion Area */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <UploadCloud className="w-4 h-4 text-indigo-600" />
            Ingest Document
          </h3>

          <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl text-center hover:border-indigo-500 transition-colors bg-slate-50/50">
            <input
              type="file"
              id="file-upload"
              onChange={handleFileUpload}
              disabled={isUploading}
              accept=".pdf,.docx,.txt,.md,.markdown,.html,.json"
              className="hidden"
            />
            <label
              htmlFor="file-upload"
              className="cursor-pointer flex flex-col items-center justify-center space-y-2"
            >
              <UploadCloud className="w-7 h-7 text-indigo-500" />
              <span className="text-xs font-medium text-slate-700">
                {isUploading ? "Parsing & Indexing..." : "Choose File or Drag Here"}
              </span>
              <span className="text-[10px] text-slate-400">PDF, DOCX, TXT, MD, HTML (Max 10MB)</span>
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-700 mb-2">Or Paste Text Directly:</p>
            <form onSubmit={handleManualUpload} className="space-y-2">
              <input
                type="text"
                placeholder="Document Title (e.g. policy.txt)"
                value={uploadFilename}
                onChange={(e) => setUploadFilename(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-lg p-2 outline-none"
              />
              <textarea
                rows={4}
                placeholder="Paste raw markdown, text, or documentation here..."
                value={uploadText}
                onChange={(e) => setUploadText(e.target.value)}
                className="w-full text-xs border border-slate-200 rounded-lg p-2 outline-none"
              />
              <button
                type="submit"
                disabled={isUploading || !uploadFilename || !uploadText}
                className="w-full py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-medium disabled:opacity-50"
              >
                {isUploading ? "Ingesting..." : "Process & Index"}
              </button>
            </form>
          </div>
        </div>

        {/* Document List */}
        <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-semibold text-slate-900">
              Documents in Knowledge Base ({filteredDocs.length})
            </h3>
            <span className="text-[11px] text-slate-400">FAISS local / Pinecone optional • Tenant-isolated</span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
            {filteredDocs.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No documents found in this knowledge base. Upload one to get started!
              </p>
            ) : (
              filteredDocs.map((doc) => (
                <div key={doc.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-indigo-500 shrink-0" />
                    <div className="truncate">
                      <div className="text-xs font-semibold text-slate-800 truncate flex items-center gap-2">
                        <span>{doc.name}</span>
                        <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded uppercase">
                          {doc.file_type}
                        </span>
                        <span className="text-[9px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.2 rounded font-mono">
                          Docling • 200t/30t
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                        <span>{(doc.file_size_bytes / 1024).toFixed(1)} KB</span>
                        <span>•</span>
                        <span>{doc.chunk_count} chunks</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      Ready
                    </span>
                    <button
                      onClick={() => handleInspectDoc(doc.id)}
                      className="p-1.5 hover:bg-slate-100 text-slate-600 rounded-md transition-colors"
                      title="Inspect Chunks"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteDoc(doc.id)}
                      className="p-1.5 hover:bg-rose-50 text-rose-600 rounded-md transition-colors"
                      title="Delete Document"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Inspect Modal */}
      {viewingDocStatus && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setViewingDocStatus(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
              <div>
                <h4 className="font-semibold text-sm">{viewingDocStatus.name}</h4>
                <p className="text-[11px] text-slate-400">
                  {viewingDocStatus.chunk_count} chunks indexed (FAISS / Pinecone provider)
                </p>
              </div>
              <button
                onClick={() => setViewingDocStatus(null)}
                className="text-white hover:text-slate-300 text-lg leading-none"
              >
                ×
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 flex-1 bg-slate-50 text-xs">
              {viewingDocStatus.chunks?.map((ch: any) => (
                <div key={ch.chunk_id} className="p-3 bg-white rounded-lg border border-slate-200">
                  <div className="flex justify-between font-semibold text-slate-700 mb-1">
                    <span>Chunk #{ch.index} {ch.section ? `• ${ch.section}` : ""}</span>
                    <span>{ch.token_count} tokens (p. {ch.page_number})</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{ch.preview}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
