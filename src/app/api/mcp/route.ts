import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getAppUrl, isLocalAppUrl } from "@/lib/env";
import { buildQuoteFlowMcpServer } from "@/lib/mcp/server";
import { consumeRateLimit, extractBearerToken, getClientIp, sha256Hex } from "@/lib/security";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function jsonResponse(status: number, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

/**
 * Claude connects from Anthropic infrastructure (usually without an Origin header).
 * Browser-origin requests are accepted only from QuoteFlow itself or Anthropic/Claude domains,
 * which prevents DNS-rebinding attacks without blocking real Claude traffic.
 */
function isAllowedMcpOrigin(origin: string | null, appUrl: string): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && !isLocalAppUrl(appUrl)) return false;
    const own = new URL(appUrl);
    if (parsed.origin === own.origin) return true;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "claude.ai" ||
      host.endsWith(".claude.ai") ||
      host === "claude.com" ||
      host.endsWith(".claude.com") ||
      host === "anthropic.com" ||
      host.endsWith(".anthropic.com")
    );
  } catch {
    return false;
  }
}

function isHttpsRequest(request: Request, appUrl: string): boolean {
  if (isLocalAppUrl(appUrl)) return true;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwardedProto) return forwardedProto === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const appUrl = getAppUrl();

  if (!isHttpsRequest(request, appUrl)) {
    return jsonResponse(403, { error: "HTTPS_REQUIRED", message: "QuoteFlow MCP requires HTTPS." });
  }

  const origin = request.headers.get("origin");
  if (!isAllowedMcpOrigin(origin, appUrl)) {
    return jsonResponse(403, { error: "ORIGIN_NOT_ALLOWED", message: "Origin is not allowed." });
  }

  const ip = getClientIp(request.headers);

  let token: string | null;
  try {
    token = extractBearerToken(request.headers.get("authorization"));
  } catch {
    token = null;
  }

  if (!token) {
    try {
      await consumeRateLimit("mcp-unauth-ip", ip, 60, 60);
    } catch {
      // Do not reveal internal errors on unauthenticated requests.
    }
    return jsonResponse(
      401,
      { error: "UNAUTHORIZED", message: "Provide a valid QuoteFlow MCP key as Authorization: Bearer <key>." },
      { "WWW-Authenticate": 'Bearer realm="quoteflow-mcp"' }
    );
  }

  // The raw key is never logged or stored. The SHA-256 digest is the database lookup key.
  const tokenHash = sha256Hex(token);

  try {
    const ipLimit = await consumeRateLimit("mcp-ip", ip, 300, 60);
    if (!ipLimit.allowed) {
      return jsonResponse(
        429,
        { error: "RATE_LIMITED", message: "Too many MCP requests. Please retry shortly." },
        { "Retry-After": String(Math.max(1, ipLimit.retryAfterSeconds)) }
      );
    }
    const tokenLimit = await consumeRateLimit("mcp-token", tokenHash, 120, 60);
    if (!tokenLimit.allowed) {
      return jsonResponse(
        429,
        { error: "RATE_LIMITED", message: "Too many MCP requests for this key. Please retry shortly." },
        { "Retry-After": String(Math.max(1, tokenLimit.retryAfterSeconds)) }
      );
    }
  } catch {
    return jsonResponse(503, { error: "SERVICE_UNAVAILABLE", message: "Could not process the request right now." });
  }

  const admin = createAdminClient();
  const { data: owner, error: ownerError } = await admin
    .from("profiles")
    .select("id")
    .eq("mcp_token_hash", tokenHash)
    .maybeSingle();

  if (ownerError) {
    return jsonResponse(503, { error: "SERVICE_UNAVAILABLE", message: "Could not process the request right now." });
  }
  if (!owner) {
    return jsonResponse(
      401,
      { error: "UNAUTHORIZED", message: "This QuoteFlow MCP key is invalid or has been revoked." },
      { "WWW-Authenticate": 'Bearer realm="quoteflow-mcp"' }
    );
  }

  const ownerId = (owner as { id: string }).id;
  const server = buildQuoteFlowMcpServer({ ownerId, appUrl });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 64 * 1024,
  });

  let mcpResponse: Response;
  try {
    await server.connect(transport);
    mcpResponse = await transport.handleRequest(request);
  } catch {
    return jsonResponse(500, { error: "MCP_ERROR", message: "Could not process the MCP request." });
  } finally {
    try {
      await transport.close();
      await server.close();
    } catch {
      // Best-effort cleanup for stateless requests.
    }
  }

  const headers = new Headers(mcpResponse.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");

  return new Response(mcpResponse.body, {
    status: mcpResponse.status,
    statusText: mcpResponse.statusText,
    headers,
  });
}

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: "METHOD_NOT_ALLOWED", message: "Use POST for the stateless QuoteFlow MCP endpoint." }), {
    status: 405,
    headers: {
      Allow: "POST",
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(): Promise<Response> {
  return methodNotAllowed();
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowed();
}
