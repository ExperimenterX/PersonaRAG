"use client";

import React, { useState, useEffect } from "react";
import ChatWidget from "@/components/ChatWidget";
import AssistantManager from "@/components/dashboard/AssistantManager";
import KnowledgeManager from "@/components/dashboard/KnowledgeManager";
import Playground from "@/components/dashboard/Playground";
import DeveloperPortal from "@/components/dashboard/DeveloperPortal";
import UsageAnalytics from "@/components/dashboard/UsageAnalytics";
import { Bot, Database, Play, Key, BarChart3, User, Briefcase, Building2, ChevronDown, Check } from "lucide-react";
import GoogleAuthModal from "@/components/GoogleAuthModal";
import { Assistant, KnowledgeBase, Document, ApiKey, Organization } from "@/lib/platform/types";

export default function HomePage() {
  const [viewMode, setViewMode] = useState<"portfolio" | "platform">("portfolio");
  const [activeTab, setActiveTab] = useState<"assistants" | "knowledge" | "playground" | "developers" | "usage">(
    "assistants"
  );
  const [activeOrgId, setActiveOrgId] = useState<string>("org_bhavani");
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showGoogleAuth, setShowGoogleAuth] = useState(false);
  const [currentUser, setCurrentUser] = useState<{ email: string; name: string } | null>({
    email: "shankar.bhavani.in@gmail.com",
    name: "Bhavani Shankar",
  });

  // Platform state
  const [assistants, setAssistants] = useState<Assistant[]>([]);
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedPrompt, setSelectedPrompt] = useState<string | undefined>(undefined);

  const fetchPlatformData = async (orgId: string) => {
    try {
      const headers = { "x-org-id": orgId };
      const [asstRes, kbRes, docRes, keysRes, orgsRes] = await Promise.all([
        fetch("/api/v1/assistants", { headers }),
        fetch("/api/v1/knowledge-bases", { headers }),
        fetch("/api/v1/documents", { headers }),
        fetch("/api/v1/api-keys", { headers }),
        fetch("/api/v1/organizations", { headers }),
      ]);

      if (asstRes.ok) setAssistants((await asstRes.json()).data || []);
      if (kbRes.ok) setKnowledgeBases((await kbRes.json()).data || []);
      if (docRes.ok) setDocuments((await docRes.json()).data || []);
      if (keysRes.ok) setApiKeys((await keysRes.json()).data || []);
      if (orgsRes.ok) setOrganizations((await orgsRes.json()).data || []);
    } catch (err) {
      console.error("Error fetching platform data:", err);
    }
  };

  useEffect(() => {
    fetchPlatformData(activeOrgId);
  }, [activeOrgId]);

  const activeOrg = organizations.find((o) => o.id === activeOrgId) || {
    id: "org_bhavani",
    name: "Bhavani Shankar Workspace",
    plan: "business",
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-900">
      {/* Top Universal Navbar */}
      <nav className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs px-4 sm:px-8 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-bold flex items-center justify-center text-sm shadow-xs">
              PR
            </span>
            <span className="font-bold text-sm tracking-tight text-slate-900">
              PersonaRAG <span className="text-[10px] bg-indigo-100 text-indigo-700 font-semibold px-2 py-0.5 rounded-full ml-1">v1.0 Commercial</span>
            </span>
          </div>

          {/* Mode Switcher */}
          <div className="hidden sm:flex items-center bg-slate-100 p-1 rounded-lg ml-4">
            <button
              onClick={() => setViewMode("portfolio")}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
                viewMode === "portfolio"
                  ? "bg-white text-indigo-700 shadow-2xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Portfolio &amp; Resume
            </button>
            <button
              onClick={() => setViewMode("platform")}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
                viewMode === "platform"
                  ? "bg-white text-indigo-700 shadow-2xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Multi-Tenant Platform
            </button>
          </div>
        </div>

        {/* Tenant Workspace Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowOrgDropdown(!showOrgDropdown)}
            className="flex items-center gap-2 text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors font-medium text-slate-800"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="truncate max-w-[140px] sm:max-w-[180px]">{activeOrg.name}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showOrgDropdown && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-xs">
              <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                Select Tenant Workspace
              </div>
              <button
                onClick={() => {
                  setActiveOrgId("org_bhavani");
                  setShowOrgDropdown(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-slate-50 ${
                  activeOrgId === "org_bhavani" ? "text-indigo-600 font-semibold bg-indigo-50/40" : "text-slate-700"
                }`}
              >
                <div>
                  <div>Bhavani Shankar Workspace</div>
                  <span className="text-[10px] text-slate-400">Primary Tenant • 23 Chunks</span>
                </div>
                {activeOrgId === "org_bhavani" && <Check className="w-3.5 h-3.5 text-indigo-600" />}
              </button>

              <button
                onClick={() => {
                  setActiveOrgId("org_acme_corp");
                  setShowOrgDropdown(false);
                }}
                className={`w-full px-3 py-2 text-left flex items-center justify-between hover:bg-slate-50 border-t border-slate-100 ${
                  activeOrgId === "org_acme_corp" ? "text-indigo-600 font-semibold bg-indigo-50/40" : "text-slate-700"
                }`}
              >
                <div>
                  <div>Acme Enterprises (Tenant 2)</div>
                  <span className="text-[10px] text-slate-400">Isolated Test Tenant</span>
                </div>
                {activeOrgId === "org_acme_corp" && <Check className="w-3.5 h-3.5 text-indigo-600" />}
              </button>
            </div>
          )}
        </div>

        {/* Google Authentication Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowGoogleAuth(true)}
            className="flex items-center gap-1.5 text-xs bg-white hover:bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg shadow-2xs font-medium text-slate-700 transition-colors"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
              />
            </svg>
            <span className="hidden md:inline">
              {currentUser ? currentUser.name.split(" ")[0] : "Sign In with Google"}
            </span>
          </button>
        </div>
      </nav>

      {/* Google OAuth Modal */}
      <GoogleAuthModal
        isOpen={showGoogleAuth}
        onClose={() => setShowGoogleAuth(false)}
        currentUser={currentUser}
        onLoginSuccess={(user, newOrgId) => {
          setCurrentUser(user);
          setActiveOrgId(newOrgId);
          fetchPlatformData(newOrgId);
        }}
        onSignOut={() => {
          setCurrentUser(null);
          setActiveOrgId("org_bhavani");
          fetchPlatformData("org_bhavani");
        }}
      />

      {/* Mobile Switcher */}
      <div className="sm:hidden flex bg-white border-b border-slate-200 p-2 gap-1">
        <button
          onClick={() => setViewMode("portfolio")}
          className={`flex-1 py-1.5 text-xs font-medium rounded-lg text-center ${
            viewMode === "portfolio" ? "bg-indigo-600 text-white font-semibold" : "text-slate-600"
          }`}
        >
          Portfolio Mode
        </button>
        <button
          onClick={() => setViewMode("platform")}
          className={`flex-1 py-1.5 text-xs font-medium rounded-lg text-center ${
            viewMode === "platform" ? "bg-indigo-600 text-white font-semibold" : "text-slate-600"
          }`}
        >
          Platform Dashboard
        </button>
      </div>

      {/* PLATFORM DASHBOARD MODE */}
      {viewMode === "platform" ? (
        <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto p-4 sm:p-6 gap-6">
          {/* Sidebar Nav */}
          <aside className="w-full md:w-60 shrink-0 space-y-1">
            <div className="p-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs mb-3">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                Current Tenant
              </span>
              <div className="text-xs font-bold text-slate-800 truncate mt-0.5">{activeOrg.name}</div>
              <span className="text-[10px] text-indigo-600 font-semibold bg-indigo-50 px-2 py-0.5 rounded-full inline-block mt-1">
                Plan: {activeOrg.plan || "Business"}
              </span>
            </div>

            {[
              { id: "assistants", label: "AI Assistants", icon: Bot },
              { id: "knowledge", label: "Knowledge Bases", icon: Database },
              { id: "playground", label: "Playground", icon: Play },
              { id: "developers", label: "Developer Keys & API", icon: Key },
              { id: "usage", label: "Usage & Quotas", icon: BarChart3 },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id as any)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                  activeTab === id
                    ? "bg-indigo-600 text-white shadow-xs font-semibold"
                    : "bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/60"
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </aside>

          {/* Main Dashboard Panel */}
          <main className="flex-1 min-w-0">
            {activeTab === "assistants" && (
              <AssistantManager
                assistants={assistants}
                knowledgeBases={knowledgeBases}
                onRefresh={() => fetchPlatformData(activeOrgId)}
                orgId={activeOrgId}
              />
            )}
            {activeTab === "knowledge" && (
              <KnowledgeManager
                knowledgeBases={knowledgeBases}
                documents={documents}
                onRefresh={() => fetchPlatformData(activeOrgId)}
                orgId={activeOrgId}
              />
            )}
            {activeTab === "playground" && (
              <Playground assistants={assistants} orgId={activeOrgId} />
            )}
            {activeTab === "developers" && (
              <DeveloperPortal
                apiKeys={apiKeys}
                onRefresh={() => fetchPlatformData(activeOrgId)}
                orgId={activeOrgId}
              />
            )}
            {activeTab === "usage" && <UsageAnalytics orgId={activeOrgId} />}
          </main>
        </div>
      ) : (
        /* PORTFOLIO & RESUME SHOWCASE MODE (Preserving Bhavani Shankar's Showcase) */
        <div className="flex-1 flex flex-col">
          {/* Hero Header */}
          <header
            className="text-white px-6 pt-6 pb-10 shadow-md"
            style={{
              background: "radial-gradient(circle at top left, #5fc68c 0%, #6a62d6 60%, #973a51 100%)",
            }}
          >
            <div className="max-w-[1000px] mx-auto">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-3">
                <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
                  Bhavani Shankar
                </h1>
                <button
                  onClick={() => setViewMode("platform")}
                  className="px-3.5 py-1.5 bg-white/20 hover:bg-white/30 backdrop-blur-md rounded-lg text-xs font-medium transition-colors border border-white/30"
                >
                  Switch to Commercial Platform Console →
                </button>
              </div>

              <p className="text-base md:text-lg opacity-95 mb-4 font-medium">
                MSCS @ UIC · Ex-Bosch Senior Software Engineer · Specializing in AI, RAG Systems &amp; Cloud Architecture
              </p>
              <p className="text-sm md:text-base max-w-[680px] leading-relaxed opacity-90">
                Welcome to <strong>PersonaRAG</strong> – an intelligent multi-tenant AI knowledge platform powered by Retrieval-Augmented Generation.
                Ask any question in the <strong>chat widget below</strong>! 💬
              </p>
            </div>
          </header>

          {/* Portfolio Content Cards */}
          <main className="max-w-[1000px] w-full mx-auto my-8 px-6 pb-20 grid grid-cols-1 gap-7">
            {/* About Me */}
            <section className="bg-white rounded-[18px] p-7 md:p-8 shadow-[0_4px_20px_rgba(15,23,42,0.08)] border border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
              <h2 className="text-xl md:text-2xl font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <span>🎓</span> About Me
              </h2>
              <p className="text-slate-600 leading-relaxed text-sm md:text-base">
                I&apos;m pursuing my Master&apos;s in Computer Science at the University of Illinois Chicago (graduating May 2026),
                with coursework in Responsible AI, NLP, Information Retrieval, and Advanced Software Engineering.
                Previously, I worked as a Senior Software Engineer at Bosch Global Software Technologies in Bangalore,
                where I built high-performance systems using Golang, Python, and cloud technologies.
              </p>
            </section>

            {/* Professional Experience */}
            <section className="bg-white rounded-[18px] p-7 md:p-8 shadow-[0_4px_20px_rgba(15,23,42,0.08)] border border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
              <h2 className="text-xl md:text-2xl font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <span>💼</span> Professional Experience
              </h2>
              <ul className="list-disc pl-6 space-y-2 text-slate-600 text-sm md:text-base leading-relaxed">
                <li>
                  <strong>Graduate Assistant @ UIC</strong> – Building web applications for the College of Engineering using React, Node.js, and MySQL
                </li>
                <li>
                  <strong>Senior Software Engineer @ Bosch</strong> – Implemented task manager services in Golang, reducing processing time by 15%
                </li>
                <li>
                  <strong>Software Engineer @ Bosch</strong> – Engineered validation framework that cut manual testing from 4 days to 5 hours
                </li>
                <li>
                  Designed SQL-driven REST APIs with OAuth2, boosting data handling efficiency by 30%
                </li>
              </ul>
            </section>

            {/* Featured Projects */}
            <section className="bg-white rounded-[18px] p-7 md:p-8 shadow-[0_4px_20px_rgba(15,23,42,0.08)] border border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
              <h2 className="text-xl md:text-2xl font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <span>🚀</span> Featured Projects
              </h2>
              <ul className="list-disc pl-6 space-y-2 text-slate-600 text-sm md:text-base leading-relaxed">
                <li>
                  <strong>PersonaRAG</strong> – Multi-tenant AI knowledge platform with hybrid FAISS / Pinecone + BM25 retrieval, BGE reranking, OpenAI GPT-4.1, and embeddable widget
                </li>
                <li>
                  <strong>SyncAI</strong> – AI-powered student assistant with multi-stage retrieval and AWS integration
                </li>
                <li>
                  <strong>QueryMind</strong> – LangChain-based engine with custom retrievers and context-aware reranking
                </li>
                <li>
                  <strong>Grocery Price Compare</strong> – Real-time price tracking across multiple stores with data visualization
                </li>
              </ul>
            </section>

            {/* Technical Skills */}
            <section className="bg-white rounded-[18px] p-7 md:p-8 shadow-[0_4px_20px_rgba(15,23,42,0.08)] border border-slate-200/80 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
              <h2 className="text-xl md:text-2xl font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <span>🛠️</span> Technical Skills
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-3">
                <div className="p-3.5 bg-slate-50 rounded-xl border-l-4 border-indigo-600 text-sm leading-relaxed">
                  <strong className="block text-slate-900 mb-1">Languages:</strong>
                  <span className="text-slate-600">Python, Golang, JavaScript, TypeScript, SQL</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-xl border-l-4 border-indigo-600 text-sm leading-relaxed">
                  <strong className="block text-slate-900 mb-1">AI/ML:</strong>
                  <span className="text-slate-600">LLMs, RAG Systems, FAISS, Pinecone, BM25, BGE Reranker, Docling, Neo4j (experimental)</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-xl border-l-4 border-indigo-600 text-sm leading-relaxed">
                  <strong className="block text-slate-900 mb-1">Cloud:</strong>
                  <span className="text-slate-600">AWS, Azure, GCP, Docker, Kubernetes, CI/CD</span>
                </div>
                <div className="p-3.5 bg-slate-50 rounded-xl border-l-4 border-indigo-600 text-sm leading-relaxed">
                  <strong className="block text-slate-900 mb-1">Frameworks:</strong>
                  <span className="text-slate-600">FastAPI, Next.js, React, Vue.js, Node.js, Express.js, Flask</span>
                </div>
              </div>
            </section>

            {/* Interactive Query Cards */}
            <section className="bg-gradient-to-br from-indigo-50/80 to-slate-50 rounded-[18px] p-7 md:p-8 shadow-[0_4px_20px_rgba(15,23,42,0.08)] border-2 border-indigo-600 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
              <h2 className="text-xl md:text-2xl font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <span>💬</span> Try the Personal AI Assistant!
              </h2>
              <p className="text-slate-700 text-sm md:text-base leading-relaxed mb-3">
                Click any query below or open the floating chat widget in the bottom-right corner:
              </p>
              <ul className="bg-white p-4 rounded-xl shadow-xs space-y-2.5 my-4 border border-slate-100">
                {[
                  "What programming languages does Bhavani know?",
                  "Tell me about his experience at Bosch",
                  "What certifications does he have?",
                  "Describe his AI/ML projects",
                ].map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => setSelectedPrompt(q)}
                      className="text-left text-indigo-600 hover:text-indigo-800 font-medium italic text-xs md:text-sm transition-colors cursor-pointer hover:underline"
                    >
                      &ldquo;{q}&rdquo;
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 p-3.5 bg-amber-50 rounded-xl text-amber-900 text-xs md:text-sm border-l-4 border-amber-500">
                The assistant uses grounded RAG with sentence-level lexical verification over Bhavani Shankar&apos;s indexed credentials and documentation.
              </div>
            </section>

            <p className="italic font-bold text-center my-6 text-sm md:text-base text-slate-600">
              &ldquo;PersonaRAG: From personal portfolio chatbot to commercial multi-tenant AI knowledge platform&rdquo;
            </p>
          </main>

          {/* Floating Chat Widget */}
          <ChatWidget
            initialPrompt={selectedPrompt}
            onClearInitialPrompt={() => setSelectedPrompt(undefined)}
          />
        </div>
      )}
    </div>
  );
}
