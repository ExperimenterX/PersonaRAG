"use client";

import React, { useState, useEffect } from "react";
import { BarChart3, Zap, HardDrive, CheckCircle2, ShieldAlert } from "lucide-react";

interface Props {
  orgId: string;
}

export default function UsageAnalytics({ orgId }: Props) {
  const [data, setData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/v1/usage`, {
      headers: { "x-org-id": orgId },
    })
      .then((res) => res.json())
      .then((json) => {
        setData(json);
        setIsLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setIsLoading(false);
      });
  }, [orgId]);

  if (isLoading) {
    return <div className="text-xs text-slate-400 p-8 text-center">Loading usage metrics...</div>;
  }

  const org = data?.organization || {};
  const usage = data?.usage || {};

  const queryQuota = org.monthly_query_quota || 50000;
  const tokenQuota = org.monthly_token_quota || 10000000;
  const queriesUsed = usage.totalRequests || 0;
  const tokensUsed = usage.totalTokens || 0;

  const queryPercent = Math.min(100, Math.round((queriesUsed / queryQuota) * 100));
  const tokenPercent = Math.min(100, Math.round((tokensUsed / tokenQuota) * 100));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-indigo-600" />
          Usage &amp; Quota Analytics
        </h2>
        <p className="text-xs text-slate-500">
          Track real-time tenant API volume, token consumption, query latency, and plan limits.
        </p>
      </div>

      {/* Plan & Quota Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-500 uppercase tracking-wider">
              Subscription Plan
            </span>
            <span className="bg-indigo-50 text-indigo-700 font-bold px-2.5 py-0.5 rounded-full uppercase text-[10px]">
              {org.plan || "business"}
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900 capitalize">{org.name}</div>
          <div className="text-[11px] text-emerald-600 flex items-center gap-1 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" /> High-Availability Multi-Tenant Dedicated Tenant
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-500 uppercase tracking-wider">
              Monthly Queries
            </span>
            <span className="text-slate-400 font-mono text-[11px]">
              {queriesUsed.toLocaleString()} / {queryQuota.toLocaleString()}
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{queriesUsed.toLocaleString()}</div>
          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
            <div
              className="bg-indigo-600 h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(2, queryPercent)}%` }}
            />
          </div>
          <span className="text-[10px] text-slate-400">{queryPercent}% of monthly quota consumed</span>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-500 uppercase tracking-wider">Token Usage</span>
            <span className="text-slate-400 font-mono text-[11px]">
              {tokensUsed.toLocaleString()} / {tokenQuota.toLocaleString()}
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{tokensUsed.toLocaleString()}</div>
          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-300"
              style={{ width: `${Math.max(2, tokenPercent)}%` }}
            />
          </div>
          <span className="text-[10px] text-slate-400">{tokenPercent}% of token allowance</span>
        </div>
      </div>

      {/* Latency & Volume */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 uppercase font-medium">Average RAG Latency</span>
            <div className="text-xl font-bold text-slate-900">{usage.avgLatencyMs ? `${usage.avgLatencyMs} ms` : "—"}</div>
            <span className="text-[10px] text-slate-500">Including hybrid retrieval, reranking + generation</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 uppercase font-medium">Vector Storage</span>
            <div className="text-xl font-bold text-slate-900">FAISS / Pinecone</div>
            <span className="text-[10px] text-slate-500">Tenant-scoped index with Redis 10 req/min rate limit</span>
          </div>
        </div>
      </div>

      {/* Recent Query Audit Logs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center">
          <h3 className="text-sm font-semibold text-slate-900">Recent Query Audit Events</h3>
          <span className="text-[11px] text-slate-400">Strictly tenant-scoped</span>
        </div>

        <div className="divide-y divide-slate-100 overflow-x-auto">
          {usage.recentRecords && usage.recentRecords.length > 0 ? (
            usage.recentRecords.map((r: any) => (
              <div
                key={r.id}
                className="p-3 text-xs flex items-center justify-between gap-4 font-mono text-slate-700 hover:bg-slate-50"
              >
                <div className="flex items-center gap-2">
                  <span className="text-emerald-600 font-semibold">{r.status_code}</span>
                  <span className="text-slate-500 text-[11px]">
                    {new Date(r.timestamp).toLocaleTimeString()}
                  </span>
                  <span className="text-slate-900">{r.model}</span>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-slate-500">
                  <span>In: {r.tokens_in}t</span>
                  <span>Out: {r.tokens_out}t</span>
                  <span className="text-slate-800 font-medium">{r.latency_ms} ms</span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-400 p-6 text-center font-sans">
              No recent queries executed yet in this tenant workspace.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
