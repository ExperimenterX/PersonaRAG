"use client";

import React, { useState } from "react";
import { ApiKey, ApiKeyScope } from "@/lib/platform/types";
import { Key, Plus, Copy, Check, ShieldAlert, Code2, Trash2 } from "lucide-react";

interface Props {
  apiKeys: ApiKey[];
  onRefresh: () => void;
  orgId: string;
}

export default function DeveloperPortal({ apiKeys, onRefresh, orgId }: Props) {
  const [showGenerate, setShowGenerate] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<ApiKeyScope[]>([
    "assistant:query",
    "assistant:read",
    "documents:read",
  ]);
  const [newSecretKey, setNewSecretKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<"curl" | "python" | "js" | "widget">("curl");

  const availableScopes: Array<{ scope: ApiKeyScope; desc: string }> = [
    { scope: "assistant:query", desc: "Execute grounded RAG queries against authorized assistants" },
    { scope: "assistant:read", desc: "List and view assistant settings and prompt configuration" },
    { scope: "documents:read", desc: "List and inspect indexed documents and knowledge chunks" },
    { scope: "documents:write", desc: "Ingest new documents, reindex, or delete knowledge" },
    { scope: "usage:read", desc: "Query organization token usage and API metrics" },
  ];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;

    try {
      const res = await fetch("/api/v1/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-org-id": orgId },
        body: JSON.stringify({ name: keyName, scopes: selectedScopes }),
      });

      if (res.ok) {
        const data = await res.json();
        setNewSecretKey(data.secret_key);
        setKeyName("");
        setShowGenerate(false);
        onRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRevoke = async (keyId: string) => {
    if (!confirm("Are you sure you want to revoke this API key? Applications using this key will immediately be denied.")) {
      return;
    }

    try {
      const res = await fetch(`/api/v1/api-keys/${keyId}/revoke`, {
        method: "POST",
        headers: { "x-org-id": orgId },
      });
      if (res.ok) {
        onRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const curlCode = `curl -X POST https://your-domain.com/api/v1/assistants/asst_bhavani/query \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"query": "What experience does Bhavani have at Bosch?"}'`;

  const pythonCode = `import requests

API_KEY = "YOUR_API_KEY"
ASSISTANT_ID = "asst_bhavani"

response = requests.post(
    f"https://your-domain.com/api/v1/assistants/{ASSISTANT_ID}/query",
    headers={"Authorization": f"Bearer {API_KEY}"},
    json={"query": "Tell me about Bhavani's AI and RAG projects."}
)

data = response.json()
print("Answer:", data["answer"])
print("Support Rate:", data["verification"]["support_rate"])
for cite in data["citations"]:
    print(f"[{cite['citation_id']}] {cite['source_filename']}")`;

  const jsCode = `const response = await fetch("https://your-domain.com/api/v1/assistants/asst_bhavani/query", {
  method: "POST",
  headers: {
    "Authorization": "Bearer YOUR_API_KEY",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({ query: "What programming languages does Bhavani know?" })
});

const data = await response.json();
console.log(data.answer);`;

  const widgetCode = `<!-- Embeddable PersonaRAG Chat Widget -->
<script 
  src="https://your-domain.com/embed/widget.js" 
  data-assistant-id="asst_bhavani" 
  data-token="prag_pub_bhavani_portfolio" 
  data-title="Bhavani Shankar Assistant" 
  data-theme="#4f46e5">
</script>`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Key className="w-5 h-5 text-indigo-600" />
            Developer Portal &amp; API Keys
          </h2>
          <p className="text-xs text-slate-500">
            Generate cryptographically secure API keys (SHA-256 hashed) with granular scopes and 10 req/min rate limiting scoped to API key, knowledge base, and assistant.
          </p>
        </div>
        <button
          onClick={() => setShowGenerate(!showGenerate)}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          {showGenerate ? "Cancel" : "Create New Key"}
        </button>
      </div>

      {/* Secret Key Alert when just created */}
      {newSecretKey && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
              <Check className="w-4 h-4 text-emerald-600" />
              API Key Created Successfully
            </span>
            <button
              onClick={() => setNewSecretKey(null)}
              className="text-xs text-emerald-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-emerald-800">
            Please copy this secret key now. For security, we store only a SHA-256 verifier hash and cannot display this value again.
          </p>
          <div className="flex items-center gap-2 bg-white p-2.5 rounded-lg border border-emerald-200">
            <code className="flex-1 font-mono text-xs text-slate-800 break-all select-all">
              {newSecretKey}
            </code>
            <button
              onClick={() => copyToClipboard(newSecretKey)}
              className="px-3 py-1.5 bg-emerald-600 text-white rounded text-xs font-medium flex items-center gap-1 shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {showGenerate && (
        <form
          onSubmit={handleGenerate}
          className="bg-white p-5 rounded-xl border border-indigo-100 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">Generate Secure API Key</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Key Name / Description</label>
            <input
              type="text"
              required
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="e.g. Production Mobile App Integration"
              className="w-full text-xs border border-slate-200 rounded-lg p-2.5 outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">Select Scopes</label>
            <div className="space-y-2">
              {availableScopes.map(({ scope, desc }) => (
                <label
                  key={scope}
                  className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(scope)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedScopes([...selectedScopes, scope]);
                      } else {
                        setSelectedScopes(selectedScopes.filter((s) => s !== scope));
                      }
                    }}
                    className="mt-0.5 rounded text-indigo-600"
                  />
                  <div>
                    <span className="text-xs font-mono font-medium text-slate-800">{scope}</span>
                    <p className="text-[11px] text-slate-500">{desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium"
            >
              Generate Key
            </button>
          </div>
        </form>
      )}

      {/* Keys Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Configured API Keys</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {apiKeys.map((k) => (
            <div key={k.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">{k.name}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase ${
                      k.status === "active"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {k.status}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 font-mono">
                  <span>Prefix: {k.key_prefix}••••••••</span>
                  <span>•</span>
                  <span>Rate: {k.rate_limit_rpm} req/min</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {k.scopes.map((s) => (
                    <span
                      key={s}
                      className="bg-slate-100 text-slate-600 text-[10px] font-mono px-1.5 py-0.5 rounded"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>

              {k.status === "active" && (
                <button
                  onClick={() => handleRevoke(k.id)}
                  className="px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors font-medium self-start sm:self-center flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Code Examples Section */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Code2 className="w-4 h-4 text-indigo-600" />
            Integration Examples &amp; Embed Script
          </h3>
          <div className="flex gap-1.5 bg-slate-100 p-1 rounded-lg">
            {(["curl", "python", "js", "widget"] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setSelectedLanguage(lang)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md uppercase transition-colors ${
                  selectedLanguage === lang
                    ? "bg-white text-indigo-600 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <div className="relative bg-slate-900 text-slate-200 p-4 rounded-xl font-mono text-xs overflow-x-auto">
          <button
            onClick={() => {
              const code =
                selectedLanguage === "curl"
                  ? curlCode
                  : selectedLanguage === "python"
                  ? pythonCode
                  : selectedLanguage === "js"
                  ? jsCode
                  : widgetCode;
              copyToClipboard(code);
            }}
            className="absolute top-3 right-3 p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-md"
            title="Copy code"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <pre>
            {selectedLanguage === "curl" && curlCode}
            {selectedLanguage === "python" && pythonCode}
            {selectedLanguage === "js" && jsCode}
            {selectedLanguage === "widget" && widgetCode}
          </pre>
        </div>
      </div>
    </div>
  );
}
