import { NextRequest, NextResponse } from "next/server";
import { platformStore } from "@/lib/platform/store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    let email = body.email;
    let name = body.name;
    let picture = body.picture;

    // If an id_token or credential was provided from Google Identity Services
    if (body.credential && typeof body.credential === "string") {
      try {
        // Decode payload from Google JWT
        const parts = body.credential.split(".");
        if (parts.length === 3) {
          const payloadJson = Buffer.from(parts[1], "base64").toString("utf8");
          const payload = JSON.parse(payloadJson);
          email = payload.email || email;
          name = payload.name || name;
          picture = payload.picture || picture;
        }
      } catch (decodeErr) {
        console.warn("[Google OAuth] Could not decode JWT credential:", decodeErr);
      }
    }

    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "Email is required to complete Google authentication" },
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
