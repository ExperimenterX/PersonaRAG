import { NextRequest, NextResponse } from "next/server";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req, "documents:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const kb = platformStore.getKnowledgeBase(auth.orgId, id);
  if (!kb) {
    return NextResponse.json({ error: "Knowledge base not found" }, { status: 404 });
  }

  const docs = platformStore.listDocuments(auth.orgId, id);
  return NextResponse.json({ data: { ...kb, documents: docs } });
}
