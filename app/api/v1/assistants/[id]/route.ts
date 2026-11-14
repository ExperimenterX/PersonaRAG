import { NextRequest, NextResponse } from "next/server";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req, "assistant:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const assistant = platformStore.getAssistant(auth.orgId, id);
  if (!assistant) {
    return NextResponse.json({ error: "Assistant not found" }, { status: 404 });
  }

  return NextResponse.json({ data: assistant });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  try {
    const body = await req.json();
    const updated = platformStore.updateAssistant(auth.orgId, id, body);
    if (!updated) {
      return NextResponse.json({ error: "Assistant not found" }, { status: 404 });
    }
    return NextResponse.json({ data: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to update assistant", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const deleted = platformStore.deleteAssistant(auth.orgId, id);
  if (!deleted) {
    return NextResponse.json({ error: "Assistant not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true, message: "Assistant archived" });
}
