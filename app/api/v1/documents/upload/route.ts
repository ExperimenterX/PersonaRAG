import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/documents/upload");
  if (proxied) return proxied;

  // Standalone preview fallback when FastAPI backend isn't attached
  const auth = extractAuthContext(req, "documents:write");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const form = await req.formData();
    const kbId = String(form.get("kb_id") || "");
    const file = form.get("file");

    if (!kbId || !(file instanceof File)) {
      return NextResponse.json({ error: "Fields 'kb_id' and 'file' are required" }, { status: 400 });
    }

    const content = await file.text();
    const result = await platformStore.ingestDocument(auth.orgId, kbId, file.name, content);
    return NextResponse.json(
      {
        message: "Document ingested (preview fallback; run Docker Compose for native Docling binary parsing)",
        document: result.document,
        job: result.job,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to upload document", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
