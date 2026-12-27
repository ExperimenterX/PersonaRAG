import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const proxied = await proxyToBackend(req, `/api/v1/api-keys/${encodeURIComponent(id)}/revoke`);
  if (proxied) return proxied;

  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const revoked = platformStore.revokeApiKey(auth.orgId, id);
  if (!revoked) {
    return NextResponse.json({ error: "API key not found" }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    message: "API key has been revoked and can no longer be used to access the API",
  });
}
