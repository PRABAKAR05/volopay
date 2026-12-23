import { createHash, randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/** SHA-256 hex digest. Used for MCP bearer secrets and rate-limit bucket keys. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export const MCP_TOKEN_PREFIX = "qf_live_";

/**
 * Generates a 256-bit random bearer secret (32 bytes from the OS CSPRNG).
 * Only the SHA-256 hash and last four characters are persisted.
 */
export function generateMcpToken(): { token: string; hash: string; last4: string } {
  const token = `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: sha256Hex(token), last4: token.slice(-4) };
}

/** Extracts a QuoteFlow bearer secret from an Authorization header. Returns null if absent/malformed. */
export function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(qf_live_[A-Za-z0-9_-]{43})$/.exec(header.trim());
  return match ? match[1] : null;
}

export function maskMcpToken(last4: string | null): string {
  return last4 ? `${MCP_TOKEN_PREFIX}${"•".repeat(12)}${last4}` : "Not generated";
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 80);
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 80);
  return "unknown";
}

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

/** Durable rate limit backed by PostgreSQL (works across serverless instances). */
export async function consumeRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
  cost = 1
): Promise<RateLimitResult> {
  const key = sha256Hex(`${scope}:${identifier}`);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
    p_cost: cost,
  });
  if (error) throw new Error(`Rate limit check failed: ${error.message}`);
  const result = data as { allowed: boolean; remaining: number; retry_after_seconds: number };
  return {
    allowed: Boolean(result.allowed),
    remaining: Number(result.remaining ?? 0),
    retryAfterSeconds: Number(result.retry_after_seconds ?? 0),
  };
}

export function tooManyRequests(retryAfterSeconds: number, message = "Too many requests. Please try again shortly."): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Retry-After": String(Math.max(1, retryAfterSeconds)),
      "Cache-Control": "no-store",
    },
  });
}

/** True when an Origin header is absent (server-to-server) or belongs to an allowed origin. */
export function isAllowedOrigin(origin: string | null, allowedOrigins: string[]): boolean {
  if (!origin) return true;
  return allowedOrigins.includes(origin);
}
