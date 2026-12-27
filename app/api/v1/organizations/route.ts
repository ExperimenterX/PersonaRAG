import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/organizations");
  if (proxied) return proxied;

  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // List all organizations accessible by user (defaulting to current tenants)
  const orgs = Array.from(platformStore.organizations.values()).map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    plan: o.plan,
    storage_limit_mb: o.storage_limit_mb,
    monthly_query_quota: o.monthly_query_quota,
  }));

  return NextResponse.json({
    data: orgs,
    active_org_id: auth.orgId,
  });
}
