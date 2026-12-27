import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { extractAuthContext } from "@/lib/platform/api_middleware";
import { platformStore } from "@/lib/platform/store";
import { executeTenantQuery } from "@/lib/platform/retrieval";
import { DEFAULT_RATE_LIMIT_RPM, globalRateLimiter } from "@/lib/platform/rate_limiter";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: assistantId } = await params;
  const proxied = await proxyToBackend(req, `/api/v1/assistants/${encodeURIComponent(assistantId)}/query`);
  if (proxied) return proxied;

  const auth = extractAuthContext(req, "assistant:query");
  if (!auth.authenticated || auth.errorResponse) {
    return auth.errorResponse || NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    const kbId = typeof body.kb_id === "string" && body.kb_id.trim() ? body.kb_id.trim() : undefined;

    if (!query || typeof query !== "string" || !query.trim()) {
      return NextResponse.json(
        { error: "Field 'query' is required and cannot be empty" },
        { status: 400 }
      );
    }

    // Enforce scoped rate limit: 10 req/min per user/API key, knowledge base, and assistant
    const primaryKbScope = kbId || assistant.knowledge_base_ids[0] || "default";
    const apiKeyScope = auth.apiKey?.id || (auth.isPublicToken ? "public_widget" : "dashboard");
    const limitRpm = auth.apiKey?.rate_limit_rpm ?? DEFAULT_RATE_LIMIT_RPM;

    const rateResult = globalRateLimiter.check(
      {
        userId: auth.apiKey?.created_by || auth.orgId,
        apiKeyId: apiKeyScope,
        kbId: primaryKbScope,
        assistantId: assistant.id,
      },
      limitRpm
    );

    const rateHeaders = {
      "X-RateLimit-Limit": String(rateResult.limit),
      "X-RateLimit-Remaining": String(rateResult.remaining),
      "X-RateLimit-Reset": String(Math.floor(rateResult.reset_at / 1000)),
    };

    if (!rateResult.allowed) {
      return NextResponse.json(
        {
          error: "Rate limit exceeded",
          message: `Limit of ${rateResult.limit} requests per minute reached for this API key, knowledge base, and assistant scope.`,
          retry_after_sec: rateResult.retry_after_sec,
        },
        {
          status: 429,
          headers: {
            ...rateHeaders,
            "Retry-After": String(rateResult.retry_after_sec),
          },
        }
      );
    }

    const answer = await executeTenantQuery(assistant, query, {
      apiKeyId: auth.apiKey?.id,
      temperature: body.temperature,
      kbId,
    });

    return NextResponse.json(
      {
        assistant_id: assistant.id,
        assistant_name: assistant.name,
        ...answer,
        rate_limit: {
          limit: rateResult.limit,
          remaining: rateResult.remaining,
          reset_at: rateResult.reset_at,
          retry_after_sec: rateResult.retry_after_sec,
          scope_key: rateResult.scope_key,
        },
      },
      { headers: rateHeaders }
    );
  } catch (err: unknown) {
    console.error("[Query API Error]", err);
    return NextResponse.json(
      { error: "Failed to execute query", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
