import { NextRequest, NextResponse } from "next/server";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (auth.orgId !== id) {
    return NextResponse.json(
      { error: "Forbidden: You do not have access to this organization" },
      { status: 403 }
    );
  }

  const org = platformStore.getOrganization(id);
  if (!org) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  const members = Array.from(platformStore.members.values()).filter((m) => m.org_id === id);

  return NextResponse.json({
    data: {
      ...org,
      members,
    },
  });
}
