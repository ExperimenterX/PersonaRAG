import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/documents");
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "documents:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const kbId = searchParams.get("kb_id") || undefined;

  const docs = platformStore.listDocuments(auth.orgId, kbId);
  return NextResponse.json({ data: docs, total: docs.length });
}

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/documents");
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "documents:write");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { kb_id, name, content } = body;

    if (!kb_id || !name || !content) {
      return NextResponse.json(
        { error: "Fields 'kb_id', 'name', and 'content' are required" },
        { status: 400 }
      );
    }

    // Validate size (max 10MB per document in this tier)
    const contentBytes = Buffer.byteLength(content, "utf8");
    if (contentBytes > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Payload exceeds 10MB document size limit" },
        { status: 413 }
      );
    }

    const result = await platformStore.ingestDocument(auth.orgId, kb_id, name, content);

    return NextResponse.json(
      {
        message: "Document successfully ingested and indexed into vector store",
        document: result.document,
        job: result.job,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to ingest document", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
