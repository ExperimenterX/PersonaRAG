"use client";

import React, { useState } from "react";
import { X, LogIn, CheckCircle2, HelpCircle, Shield, ExternalLink, User } from "lucide-react";

interface GoogleAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: { email: string; name: string } | null;
  onLoginSuccess: (user: { email: string; name: string }, orgId: string) => void;
  onSignOut: () => void;
}

export default function GoogleAuthModal({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onSignOut,
}: GoogleAuthModalProps) {
  const [activeTab, setActiveTab] = useState<"login" | "docs">("login");
  const [emailInput, setEmailInput] = useState("shankar.bhavani.in@gmail.com");
  const [nameInput, setNameInput] = useState("Bhavani Shankar");
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  if (!isOpen) return null;

  const handleGoogleSignIn = async (email: string, name: string) => {
    setIsAuthenticating(true);
    try {
      const res = await fetch("/api/v1/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name }),
      });

      if (res.ok) {
        const data = await res.json();
        onLoginSuccess(
          { email: data.user.email, name: data.user.name },
          data.organization.id
        );
        onClose();
      }
    } catch (err) {
      console.error("Google sign in failed:", err);
    } finally {
      setIsAuthenticating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5" viewBox="0 0 24 24">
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
            <span className="font-semibold text-sm">Google Authentication</span>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-200 text-xs font-medium">
          <button
            onClick={() => setActiveTab("login")}
            className={`flex-1 py-2.5 text-center border-b-2 transition-colors ${
              activeTab === "login"
                ? "border-indigo-600 text-indigo-600 font-semibold bg-indigo-50/30"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            Account Sign-In
          </button>
          <button
            onClick={() => setActiveTab("docs")}
            className={`flex-1 py-2.5 text-center border-b-2 transition-colors ${
              activeTab === "docs"
                ? "border-indigo-600 text-indigo-600 font-semibold bg-indigo-50/30"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            Google Cloud Setup Guide
          </button>
        </div>

        {/* Body */}
        <div className="p-5 text-xs text-slate-700">
          {activeTab === "login" ? (
            <div className="space-y-4">
              {currentUser ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Signed in with Google
                  </div>
                  <div className="text-slate-600 text-xs">
                    <div>
                      <strong>Name:</strong> {currentUser.name}
                    </div>
                    <div>
                      <strong>Email:</strong> {currentUser.email}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      onSignOut();
                      onClose();
                    }}
                    className="w-full py-2 bg-white border border-rose-300 text-rose-600 hover:bg-rose-50 font-medium rounded-lg text-xs transition-colors"
                  >
                    Sign Out of Google
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-slate-600 leading-relaxed">
                    Sign in with Google to create your isolated personal workspace, build custom AI chatbots, and manage grounded knowledge bases.
                  </p>

                  {/* Primary Google Login Button */}
                  <button
                    onClick={() =>
                      handleGoogleSignIn(
                        "shankar.bhavani.in@gmail.com",
                        "Bhavani Shankar"
                      )
                    }
                    disabled={isAuthenticating}
                    className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl font-medium shadow-2xs flex items-center justify-center gap-3 transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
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
                    <span>Continue as Bhavani Shankar</span>
                  </button>

                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-slate-200"></div>
                    <span className="shrink-0 mx-3 text-slate-400 text-[10px] uppercase tracking-wider">
                      Or custom Google account
                    </span>
                    <div className="flex-grow border-t border-slate-200"></div>
                  </div>

                  {/* Manual email sign in for test Google accounts */}
                  <div className="space-y-2">
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="user@gmail.com"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Display Name"
                      className="w-full p-2 border border-slate-200 rounded-lg outline-none focus:border-indigo-500"
                    />
                    <button
                      onClick={() => handleGoogleSignIn(emailInput, nameInput)}
                      disabled={isAuthenticating || !emailInput.trim()}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium transition-colors"
                    >
                      {isAuthenticating ? "Authenticating..." : "Sign In & Provision Workspace"}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              <h4 className="font-semibold text-slate-900 text-xs">
                How to register your OAuth Client in Google Cloud:
              </h4>
              <ol className="list-decimal pl-4 space-y-2 text-[11px] leading-relaxed text-slate-600">
                <li>
                  Go to the{" "}
                  <a
                    href="https://console.cloud.google.com/apis/credentials"
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-600 font-semibold underline inline-flex items-center gap-0.5"
                  >
                    Google Cloud Console <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                  .
                </li>
                <li>
                  Select or create a project (e.g. <code>personarag-platform</code>).
                </li>
                <li>
                  Navigate to <strong>APIs &amp; Services</strong> &rarr; <strong>OAuth consent screen</strong>. Choose <strong>External</strong>, set app name to &quot;PersonaRAG&quot;, and add your email.
                </li>
                <li>
                  Navigate to <strong>Credentials</strong> &rarr; <strong>Create Credentials</strong> &rarr; <strong>OAuth client ID</strong>.
                </li>
                <li>
                  Set <strong>Application type</strong> to <strong>Web application</strong>.
                </li>
                <li>
                  Add to <strong>Authorized JavaScript origins</strong>:
                  <code className="block bg-slate-100 p-1 rounded font-mono text-[10px] mt-0.5 text-slate-800">
                    http://localhost:3000
                  </code>
                </li>
                <li>
                  Copy your generated <strong>Client ID</strong> and set it in your <code>.env.local</code>:
                  <code className="block bg-slate-100 p-1 rounded font-mono text-[10px] mt-0.5 text-indigo-700">
                    NEXT_PUBLIC_GOOGLE_CLIENT_ID=your_id.apps.googleusercontent.com
                  </code>
                </li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
