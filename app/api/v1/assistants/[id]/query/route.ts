import { NextRequest, NextResponse } from "next/server";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";
import { executeTenantQuery } from "@/lib/platform/retrieval";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = extractAuthContext(req, "assistant:query");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: assistantId } = await params;
  const assistant = platformStore.getAssistant(auth.orgId, assistantId);

  if (!assistant) {
    return NextResponse.json(
      { error: "Assistant not found or does not belong to authorized tenant" },
      { status: 404 }
    );
  }

  try {
    const body = await req.json();
    const query = body.query || body.question || body.q || "";

    if (!query || typeof query !== "string" || !query.trim()) {
      return NextResponse.json(
        { error: "Field 'query' is required and cannot be empty" },
        { status: 400 }
      );
    }

    const answer = await executeTenantQuery(assistant, query, {
      apiKeyId: auth.apiKey?.id,
      temperature: body.temperature,
    });

    return NextResponse.json({
      assistant_id: assistant.id,
      assistant_name: assistant.name,
      ...answer,
    });
  } catch (err: unknown) {
    console.error("[Query API Error]", err);
    return NextResponse.json(
      { error: "Failed to execute query", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
