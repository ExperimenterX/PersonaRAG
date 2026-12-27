import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/knowledge-bases");
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "documents:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const kbs = platformStore.listKnowledgeBases(auth.orgId);
  return NextResponse.json({ data: kbs, total: kbs.length });
}

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/knowledge-bases");
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "documents:write");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (!body.name) {
      return NextResponse.json({ error: "Knowledge base 'name' is required" }, { status: 400 });
    }

    const kb = platformStore.createKnowledgeBase(auth.orgId, body.name, body.description || "");
    return NextResponse.json({ data: kb }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to create knowledge base", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
