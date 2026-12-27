import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { getNeo4jStatus, extractEntitiesAndRelations } from "@/lib/platform/graph";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action") || "health";
  const kbId = searchParams.get("kb_id") || "";
  const entity = searchParams.get("entity") || "";
  const docId = searchParams.get("doc_id") || "";

  if (action === "health") {
    const proxied = await proxyToBackend(req, "/api/v1/graph/health");
    if (proxied) return proxied;
    return NextResponse.json(getNeo4jStatus());
  }

  if (action === "stats" && kbId) {
    const proxied = await proxyToBackend(req, "/api/v1/graph/stats");
    if (proxied) return proxied;
  } else if (action === "related" && entity && kbId) {
    const proxied = await proxyToBackend(req, `/api/v1/graph/related/${encodeURIComponent(entity)}`);
    if (proxied) return proxied;
  } else if (action === "cross-document" && kbId) {
    const proxied = await proxyToBackend(req, "/api/v1/graph/cross-document");
    if (proxied) return proxied;
  } else if (action === "document" && docId && kbId) {
    const proxied = await proxyToBackend(req, `/api/v1/graph/documents/${encodeURIComponent(docId)}`);
    if (proxied) return proxied;
  }

  // Standalone preview fallback: return local entity extraction preview scoped to tenant + KB
  const auth = extractAuthContext(req, "documents:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const chunks = Array.from(platformStore.chunks.values()).filter(
    (c) => c.org_id === auth.orgId && (!kbId || c.kb_id === kbId) && (!docId || c.doc_id === docId)
  );
  const combined = chunks.map((c) => c.content).join("\n");
  const extracted = extractEntitiesAndRelations(docId || kbId || "kb_preview", combined);

  return NextResponse.json({
    ...getNeo4jStatus(),
    mode: "preview-extraction",
    org_id: auth.orgId,
    kb_id: kbId || null,
    entities: extracted.entities,
    relations: extracted.relations.slice(0, 40),
  });
}
