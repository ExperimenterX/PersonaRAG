import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";

export async function GET(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/assistants");
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "assistant:read");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const assistants = platformStore.listAssistants(auth.orgId);
  return NextResponse.json({
    data: assistants,
    total: assistants.length,
    org_id: auth.orgId,
  });
}

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/assistants");
  if (proxied) return proxied;

  const auth = extractAuthContext(req);
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (!body.name || typeof body.name !== "string") {
      return NextResponse.json({ error: "Assistant 'name' is required" }, { status: 400 });
    }

    const assistant = platformStore.createAssistant(auth.orgId, {
      name: body.name,
      description: body.description,
      system_prompt: body.system_prompt,
      model: body.model,
      temperature: body.temperature,
      knowledge_base_ids: body.knowledge_base_ids,
      public_access: body.public_access,
    });

    return NextResponse.json({ data: assistant }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Failed to create assistant", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
