import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";
import { ApiKeyScope } from "@/lib/platform/types";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/api-keys");
  if (proxied) return proxied;

  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const keys = platformStore.listApiKeys(auth.orgId).map((k) => ({
    id: k.id,
    name: k.name,
    key_prefix: k.key_prefix,
    scopes: k.scopes,
    status: k.status,
    rate_limit_rpm: k.rate_limit_rpm,
    last_used_at: k.last_used_at,
    created_at: k.created_at,
  }));

  return NextResponse.json({ data: keys });
}

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/api-keys");
  if (proxied) return proxied;

  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const name = body.name || "Default API Key";
    const scopes: ApiKeyScope[] = body.scopes || [
      "assistant:query",
      "assistant:read",
      "documents:read",
    ];

    const { apiKey, secretKey } = platformStore.createApiKey(auth.orgId, name, scopes);

    return NextResponse.json(
      {
        message: "API key generated. Store this secret key now; it cannot be retrieved again.",
        api_key: {
          id: apiKey.id,
          name: apiKey.name,
          key_prefix: apiKey.key_prefix,
          scopes: apiKey.scopes,
          status: apiKey.status,
          created_at: apiKey.created_at,
        },
        secret_key: secretKey,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to generate API key", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
