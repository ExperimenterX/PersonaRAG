import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/platform/backend_proxy";
import { platformStore } from "@/lib/platform/store";

async function verifyGoogleIdToken(credential: string): Promise<{ email?: string; name?: string; picture?: string } | null> {
  const configuredClientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  // When a real Google OAuth client ID is configured, verify signature and audience via Google tokeninfo
  if (configuredClientId) {
    try {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyRes.ok) return null;
      const payload = (await verifyRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        picture?: string;
      };
      if (payload.aud !== configuredClientId) return null;
      if (payload.email_verified === "false" || payload.email_verified === false) return null;
      return { email: payload.email, name: payload.name, picture: payload.picture };
    } catch {
      return null;
    }
  }

  // Local preview fallback when Google OAuth credentials are not configured
  const parts = credential.split(".");
  if (parts.length !== 3) return null;
  try {
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as { email?: string; name?: string; picture?: string };
    return { email: payload.email, name: payload.name, picture: payload.picture };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const proxied = await proxyToBackend(req, "/api/v1/auth/google");
  if (proxied) return proxied;

  try {
    const body = await req.json();
    let email = typeof body.email === "string" ? body.email.trim() : "";
    let name = typeof body.name === "string" ? body.name.trim() : "";
    let picture = typeof body.picture === "string" ? body.picture.trim() : undefined;

    if (body.credential && typeof body.credential === "string") {
      const verified = await verifyGoogleIdToken(body.credential);
      if (!verified && (process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID)) {
        return NextResponse.json(
          { error: "Invalid Google ID token" },
          { status: 401 }
        );
      }
      if (verified) {
        email = verified.email || email;
        name = verified.name || name;
        picture = verified.picture || picture;
      }
    }

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "A valid email is required to complete Google authentication" },
        { status: 400 }
      );
    }

    const result = platformStore.findOrCreateUserWithWorkspace(email, name, picture);

    return NextResponse.json({
      success: true,
      message: "Successfully authenticated with Google",
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      },
      organization: {
        id: result.organization.id,
        name: result.organization.name,
        plan: result.organization.plan,
      },
      assistant: result.assistant,
      knowledge_base: result.knowledgeBase,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "Google authentication failed", details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
