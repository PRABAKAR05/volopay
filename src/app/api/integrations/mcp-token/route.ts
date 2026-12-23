import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAppUrl, isLocalAppUrl } from "@/lib/env";
import { consumeRateLimit, generateMcpToken } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function requestIsHttps(request: Request): boolean {
  if (isLocalAppUrl(getAppUrl())) return true;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Generate/regenerate or revoke the signed-in owner's MCP key.
 * The raw key exists only in the response to a successful "generate" action.
 * It is never put in a URL, logged, or returned again by any endpoint.
 */
export async function POST(request: Request): Promise<Response> {
  if (!requestIsHttps(request)) {
    return json(403, { error: "HTTPS_REQUIRED", message: "HTTPS is required." });
  }

  const appOrigin = new URL(getAppUrl()).origin;
  const origin = request.headers.get("origin");
  if (origin && origin !== appOrigin) {
    return json(403, { error: "ORIGIN_NOT_ALLOWED", message: "Origin is not allowed." });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json(415, { error: "UNSUPPORTED_MEDIA_TYPE", message: "Send application/json." });
  }

  const user = await getCurrentUser();
  if (!user) {
    return json(401, { error: "UNAUTHORIZED", message: "Please sign in again." });
  }

  let action: "generate" | "revoke";
  try {
    const body = (await request.json()) as { action?: unknown };
    if (body.action !== "generate" && body.action !== "revoke") {
      return json(400, { error: "INVALID_ACTION", message: "Action must be generate or revoke." });
    }
    action = body.action;
  } catch {
    return json(400, { error: "INVALID_BODY", message: "Invalid JSON body." });
  }

  try {
    const limit = await consumeRateLimit("mcp-key-manage", user.id, 20, 60 * 60);
    if (!limit.allowed) {
      return json(429, { error: "RATE_LIMITED", message: "Too many key changes. Please try again later." });
    }
  } catch {
    return json(503, { error: "SERVICE_UNAVAILABLE", message: "Could not process the request right now." });
  }

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  if (action === "revoke") {
    const { error } = await admin
      .from("profiles")
      .update({
        mcp_token_hash: null,
        mcp_token_last4: null,
        mcp_token_created_at: null,
        mcp_last_used_at: null,
        mcp_last_tool: null,
      })
      .eq("id", user.id);
    if (error) return json(500, { error: "UPDATE_FAILED", message: "Could not revoke the MCP key." });
    return json(200, { revoked: true, endpoint: `${getAppUrl()}/api/mcp` });
  }

  const generated = generateMcpToken();
  const { error } = await admin
    .from("profiles")
    .update({
      mcp_token_hash: generated.hash,
      mcp_token_last4: generated.last4,
      mcp_token_created_at: nowIso,
      mcp_last_used_at: null,
      mcp_last_tool: null,
    })
    .eq("id", user.id);
  if (error) return json(500, { error: "UPDATE_FAILED", message: "Could not generate the MCP key." });

  return json(200, {
    token: generated.token,
    last4: generated.last4,
    createdAt: nowIso,
    endpoint: `${getAppUrl()}/api/mcp`,
    notice: "Copy this key now. QuoteFlow stores only a hash and cannot show it again.",
  });
}
