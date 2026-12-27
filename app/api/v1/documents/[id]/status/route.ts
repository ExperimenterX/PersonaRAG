import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const proxied = await proxyToBackend(req, `/api/v1/documents/${encodeURIComponent(id)}/status`);
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "documents:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const doc = platformStore.getDocument(auth.orgId, id);
  if (!doc) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const matchingChunks = Array.from(platformStore.chunks.values()).filter(
    (c) => c.org_id === auth.orgId && c.doc_id === id
  );

  return NextResponse.json({
    document_id: doc.id,
    name: doc.name,
    status: doc.status,
    chunk_count: doc.chunk_count,
    file_size_bytes: doc.file_size_bytes,
    chunks: matchingChunks.map((c) => ({
      chunk_id: c.id,
      index: c.chunk_index,
      token_count: c.token_count,
      page_number: c.page_number,
      section: c.section,
      preview: c.content.slice(0, 140) + "...",
    })),
  });
}
