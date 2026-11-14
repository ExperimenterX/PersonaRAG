import { NextRequest, NextResponse } from "next/server";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const auth = extractAuthContext(req, "usage:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const org = platformStore.getOrganization(auth.orgId);
  const stats = platformStore.getUsageStats(auth.orgId);

  return NextResponse.json({
    organization: {
      id: org?.id,
      name: org?.name,
      plan: org?.plan,
      monthly_query_quota: org?.monthly_query_quota,
      monthly_token_quota: org?.monthly_token_quota,
    },
    usage: stats,
  });
}
