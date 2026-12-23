/**
 * End-to-end MCP test against a running QuoteFlow server.
 * Uses the official @modelcontextprotocol/sdk Client over Streamable HTTP, exactly as an
 * MCP client would, against the real `/api/mcp` route and Supabase database.
 *
 * Usage:
 *   1. Start the app: npm run build && npm run start (or npm run dev)
 *   2. npm run test:mcp
 * Optional env: MCP_TEST_URL (default http://localhost:3000/api/mcp)
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { createClient } from "@supabase/supabase-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { addDays, indiaToday } from "../src/lib/dates";
import { generateMcpToken } from "../src/lib/security";
import { declareTestState, finishTests, test } from "./lib/test-harness";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) throw new Error("Missing Supabase env in .env.local.");

const MCP_URL = process.env.MCP_TEST_URL ?? "http://localhost:3000/api/mcp";
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}
function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`Assertion failed: ${message}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

type ToolJson = Record<string, unknown>;
function parseToolText(result: { content?: Array<{ type: string; text?: string }> }): ToolJson {
  const text = result.content?.find((c) => c.type === "text")?.text;
  if (!text) throw new Error("Tool result had no text content");
  return JSON.parse(text) as ToolJson;
}

async function createOwner(): Promise<{ id: string; businessName: string }> {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const email = `mcp-test-${suffix}@example.com`;
  const businessName = `MCP Test Events ${suffix}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: "McpTestPass123!",
    email_confirm: true,
    user_metadata: { full_name: "MCP Test Owner", business_name: businessName },
  });
  if (error || !data.user) throw new Error(`Could not create MCP test owner: ${error?.message}`);
  return { id: data.user.id, businessName };
}

async function setOwnerToken(ownerId: string, token: { hash: string; last4: string } | null): Promise<void> {
  const { error } = await admin
    .from("profiles")
    .update(
      token
        ? {
            mcp_token_hash: token.hash,
            mcp_token_last4: token.last4,
            mcp_token_created_at: new Date().toISOString(),
            mcp_last_used_at: null,
            mcp_last_tool: null,
          }
        : {
            mcp_token_hash: null,
            mcp_token_last4: null,
            mcp_token_created_at: null,
            mcp_last_used_at: null,
            mcp_last_tool: null,
          }
    )
    .eq("id", ownerId);
  if (error) throw new Error(`Could not set MCP token: ${error.message}`);
}

async function rawPost(init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (!headers.has("Accept")) headers.set("Accept", "application/json, text/event-stream");
  return fetch(MCP_URL, {
    method: "POST",
    ...init,
    headers,
    body:
      init.body ??
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "raw-probe", version: "1.0.0" },
        },
      }),
  });
}

async function newClient(token: string): Promise<{ client: Client; transport: StreamableHTTPClientTransport }> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: "quoteflow-mcp-integration-test", version: "1.0.0" });
  await client.connect(transport);
  return { client, transport };
}

async function main() {
  const today = indiaToday();
  const owner = await createOwner();
  const active = generateMcpToken();
  await setOwnerToken(owner.id, active);

  await test("MCP HTTP: server is reachable", async () => {
    const res = await fetch(`${MCP_URL.replace(/\/api\/mcp$/, "")}/login`, { redirect: "manual" });
    assert(res.status > 0, "server answers");
  });

  await test("MCP HTTP: GET and DELETE are rejected with 405 and Allow: POST", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await fetch(MCP_URL, { method, headers: { Authorization: `Bearer ${active.token}` } });
      assertEqual(res.status, 405, `${method} status`);
      assertEqual(res.headers.get("allow"), "POST", `${method} Allow header`);
    }
  });

  await test("MCP HTTP: missing, malformed and unknown bearer tokens return 401", async () => {
    const noAuth = await rawPost();
    assertEqual(noAuth.status, 401, "no Authorization -> 401");
    assert((noAuth.headers.get("www-authenticate") ?? "").startsWith("Bearer"), "WWW-Authenticate Bearer header");
    const badFormat = await rawPost({ headers: { Authorization: "Bearer not-a-valid-token" } });
    assertEqual(badFormat.status, 401, "malformed token -> 401");
    const basic = await rawPost({ headers: { Authorization: `Basic ${active.token}` } });
    assertEqual(basic.status, 401, "wrong scheme -> 401");
    const unknown = generateMcpToken();
    const unknownRes = await rawPost({ headers: { Authorization: `Bearer ${unknown.token}` } });
    assertEqual(unknownRes.status, 401, "unknown but well-formed token -> 401");
    const body = (await unknownRes.json()) as { error?: string };
    assertEqual(body.error, "UNAUTHORIZED", "unknown token error body");
  });

  await test("MCP HTTP: disallowed browser Origin is rejected with 403 before processing", async () => {
    const evil = await rawPost({
      headers: { Authorization: `Bearer ${active.token}`, Origin: "https://evil.example" },
    });
    assertEqual(evil.status, 403, "evil origin status");
    const evilBody = (await evil.json()) as { error?: string };
    assertEqual(evilBody.error, "ORIGIN_NOT_ALLOWED", "origin error body");
    const allowed = await rawPost({
      headers: { Authorization: `Bearer ${active.token}`, Origin: "http://localhost:3000" },
    });
    assert(allowed.status !== 403, `own origin is allowed (got ${allowed.status})`);
  });

  let client!: Client;
  let transport!: StreamableHTTPClientTransport;

  await test("MCP SDK: initialize and tools/list expose the three Claude tools", async () => {
    const conn = await newClient(active.token);
    client = conn.client;
    transport = conn.transport;
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assertEqual(JSON.stringify(names), JSON.stringify(["check_availability", "create_quote", "get_quote_status"]), "tool names");
    for (const tool of listed.tools) {
      assert(Boolean(tool.description && tool.description.length > 40), `${tool.name} has a useful description`);
      assert(tool.inputSchema && tool.inputSchema.type === "object", `${tool.name} has object input schema`);
    }
    const createTool = listed.tools.find((t) => t.name === "create_quote");
    const props = Object.keys((createTool?.inputSchema.properties ?? {}) as Record<string, unknown>);
    for (const required of ["client_name", "event_name", "event_date", "event_venue", "items", "discount_percentage", "tax_rate", "advance_percentage", "validity_days"]) {
      assert(props.includes(required), `create_quote schema includes ${required}`);
    }
    const req = new Set((createTool?.inputSchema.required ?? []) as string[]);
    assert(req.has("client_name") && req.has("event_name") && req.has("event_date") && req.has("event_venue") && req.has("items"), "required fields include client/event/items");
    assert(!req.has("tax_rate") && !req.has("discount_percentage") && !req.has("advance_percentage") && !req.has("validity_days"), "pricing fields are optional with defaults");
  });

  await test("MCP SDK: check_availability returns available for an open date", async () => {
    const eventDate = addDays(today, 33);
    const result = await client.callTool({ name: "check_availability", arguments: { event_date: eventDate } });
    assert(!result.isError, `check availability should succeed: ${JSON.stringify(result)}`);
    const payload = parseToolText(result as { content?: Array<{ type: string; text?: string }> });
    assertEqual(payload.available, true, "available");
    assertEqual(payload.event_date, eventDate, "date echoed");
    assert(typeof payload.explanation === "string" && payload.explanation.includes("No confirmed booking"), "explanation mentions rule");
  });

  await test("MCP SDK: create_quote saves a validated draft with omitted optional pricing defaults and zero GST", async () => {
    const eventDate = addDays(today, 34);
    const result = await client.callTool({
      name: "create_quote",
      arguments: {
        client_name: "Sneha Reddy",
        client_contact: "+91 90000 11122",
        event_name: "Sneha Haldi",
        event_date: eventDate,
        event_venue: "Novotel, Hyderabad",
        items: [
          { description: "Haldi backdrop", quantity: 1, unit_price: 48000 },
          { description: "Marigold strings", quantity: 2, unit_price: 2500.5 },
        ],
      },
    });
    assert(!result.isError, `create_quote should succeed: ${JSON.stringify(result)}`);
    const payload = parseToolText(result as { content?: Array<{ type: string; text?: string }> });
    assertEqual(payload.status, "DRAFT", "draft status");
    assertEqual(/^QF-\d{4}-\d{4}$/.test(String(payload.quote_number)), true, "quote number format");
    assertEqual(payload.grand_total_minor, 5_300_100, "grand total paise: 48,000 + 2 × 2,500.50 = ₹53,001.00");
    assertEqual(payload.grand_total, "₹53,001.00", "formatted total");
    assertEqual(payload.required_advance_minor, 0, "advance default 0");
    assertEqual(payload.required_advance, "₹0.00", "formatted advance");
    assertEqual((payload.availability as { available?: boolean }).available, true, "availability returned");
    assertEqual(payload.availability_warning, null, "no availability warning");
    assert(String(payload.editor_url).endsWith(`/quotes/${payload.quote_id}`), "editor URL points to saved quote");

    const { data: row, error } = await admin
      .from("quotations")
      .select("id, status, source, discount_percentage, tax_rate, advance_percentage, discount_amount_minor, tax_amount_minor, subtotal_minor, grand_total_minor, required_advance_minor, expiry_date, payment_terms, public_token")
      .eq("id", payload.quote_id as string)
      .eq("owner_id", owner.id)
      .single();
    assert(!error && row, `quote persisted: ${error?.message}`);
    assertEqual(row!.status, "DRAFT", "DB status");
    assertEqual(row!.source, "claude_mcp", "DB source claude_mcp");
    assertEqual(Number(row!.discount_percentage), 0, "discount default 0");
    assertEqual(Number(row!.tax_rate), 0, "tax default 0");
    assertEqual(Number(row!.advance_percentage), 0, "advance default 0");
    assertEqual(Number(row!.discount_amount_minor), 0, "no discount amount");
    assertEqual(Number(row!.tax_amount_minor), 0, "no GST assumed");
    assertEqual(Number(row!.subtotal_minor), 5_300_100, "subtotal = 48,000 + 2*2,500.50 = ₹53,001");
    assertEqual(Number(row!.grand_total_minor), 5_300_100, "grand total stored");
    assertEqual(Number(row!.required_advance_minor), 0, "advance stored 0");
    assertEqual(row!.expiry_date, addDays(today, 15), "expiry = today in India + 15 days");
    assertEqual(row!.payment_terms, "Payment due as agreed.", "default payment terms");
    assertEqual(row!.public_token, null, "draft not published");

    // MCP key tracking is real DB state, not a fake connected badge.
    const { data: profile } = await admin.from("profiles").select("mcp_last_tool, mcp_last_used_at, mcp_token_last4").eq("id", owner.id).single();
    assertEqual(profile?.mcp_last_tool, "create_quote", "last tool recorded");
    assert(Boolean(profile?.mcp_last_used_at), "last used timestamp recorded");
    assertEqual(profile?.mcp_token_last4, active.last4, "profile stores only last4");
    const { data: rawHashCheck } = await admin.from("profiles").select("mcp_token_hash").eq("id", owner.id).single();
    assertEqual(rawHashCheck?.mcp_token_hash, active.hash, "profile stores SHA-256 hash, not raw key");
    assert(!JSON.stringify(profile).includes(active.token), "profile query did not contain raw key");
  });

  await test("MCP SDK: create_quote applies explicit discount/tax/advance with authoritative server arithmetic", async () => {
    const eventDate = addDays(today, 35);
    const result = await client.callTool({
      name: "create_quote",
      arguments: {
        client_name: "Arun Kumar",
        event_name: "Arun & Divya Wedding",
        event_date: eventDate,
        event_venue: "Leela Palace, Chennai",
        items: [
          { description: "Stage decoration", quantity: 1, unit_price: 35000 },
          { description: "Entrance decoration", quantity: 1, unit_price: 25000 },
        ],
        discount_percentage: 10,
        tax_rate: 18,
        advance_percentage: 50,
        validity_days: 10,
        payment_terms: "50% advance to confirm.",
        notes: "Created by the MCP HTTP test.",
      },
    });
    assert(!result.isError, `create_quote GST example: ${JSON.stringify(result)}`);
    const payload = parseToolText(result as { content?: Array<{ type: string; text?: string }> });
    assertEqual(payload.grand_total_minor, 6_372_000, "grand total 63,720.00");
    assertEqual(payload.grand_total, "₹63,720.00", "formatted grand total");
    assertEqual(payload.required_advance_minor, 3_186_000, "advance 31,860.00");
    assertEqual(payload.required_advance, "₹31,860.00", "formatted advance");
    const { data: row, error } = await admin
      .from("quotations")
      .select("grand_total_minor, required_advance_minor, discount_amount_minor, tax_amount_minor, taxable_amount_minor, expiry_date, notes, payment_terms")
      .eq("id", payload.quote_id as string)
      .single();
    assert(!error && row, `GST quote persisted: ${error?.message}`);
    assertEqual(Number(row!.discount_amount_minor), 600_000, "discount 6,000");
    assertEqual(Number(row!.taxable_amount_minor), 5_400_000, "taxable 54,000");
    assertEqual(Number(row!.tax_amount_minor), 972_000, "tax 9,720");
    assertEqual(Number(row!.grand_total_minor), 6_372_000, "grand 63,720");
    assertEqual(Number(row!.required_advance_minor), 3_186_000, "advance 31,860");
    assertEqual(row!.expiry_date, addDays(today, 10), "validity_days respected");
    assertEqual(row!.payment_terms, "50% advance to confirm.", "payment terms stored");
    assertEqual(row!.notes, "Created by the MCP HTTP test.", "notes stored");
  });

  await test("MCP SDK: get_quote_status works by quote_number and by UUID, and scopes to owner", async () => {
    const listed = await admin
      .from("quotations")
      .select("id, quote_number, grand_total_minor")
      .eq("owner_id", owner.id)
      .order("created_at", { ascending: true });
    assert(listed.data && listed.data.length >= 2, "two drafts created");
    const first = listed.data![0];
    const byNumber = await client.callTool({ name: "get_quote_status", arguments: { quote_id: first.quote_number } });
    assert(!byNumber.isError, `status by number: ${JSON.stringify(byNumber)}`);
    const payloadNumber = parseToolText(byNumber as { content?: Array<{ type: string; text?: string }> });
    assertEqual(payloadNumber.quote_id, first.id, "same id by number");
    assertEqual(payloadNumber.status, "DRAFT", "draft status");
    assertEqual(payloadNumber.grand_total_minor, 5_300_100, "authoritative grand total");
    assertEqual(payloadNumber.outstanding_balance_minor, 0, "no active outstanding for draft");
    assertEqual(payloadNumber.recorded_payments_minor, 0, "no payments");
    assertEqual(payloadNumber.payments_retained, false, "not retained");
    assertEqual(payloadNumber.booking_status, "NOT_CONFIRMED", "no booking");
    const byId = await client.callTool({ name: "get_quote_status", arguments: { quote_id: first.id } });
    assert(!byId.isError, "status by UUID");
    const payloadId = parseToolText(byId as { content?: Array<{ type: string; text?: string }> });
    assertEqual(payloadId.quote_number, first.quote_number, "same quote by UUID");
    const missing = await client.callTool({ name: "get_quote_status", arguments: { quote_id: "QF-0000-0000" } });
    assertEqual(missing.isError, true, "unknown quote returns tool error");
    const missingPayload = parseToolText(missing as { content?: Array<{ type: string; text?: string }> });
    assertEqual(missingPayload.error, "QUOTE_NOT_FOUND", "unknown quote error code");
  });

  await test("MCP SDK: invalid tool inputs return safe tool errors, never DB details", async () => {
    const past = await client.callTool({
      name: "create_quote",
      arguments: {
        client_name: "Past",
        event_name: "Past Event",
        event_date: addDays(today, -3),
        event_venue: "Nowhere",
        items: [{ description: "Item", quantity: 1, unit_price: 100 }],
      },
    });
    assertEqual(past.isError, true, "past date is error");
    const pastPayload = parseToolText(past as { content?: Array<{ type: string; text?: string }> });
    assertEqual(pastPayload.error, "INVALID_EVENT_DATE", "past date error code");
    assert(!String(pastPayload.message).toLowerCase().includes("postgres"), "no database internals leaked");

    const badTax = await client.callTool({
      name: "create_quote",
      arguments: {
        client_name: "Bad Tax",
        event_name: "Bad Tax Event",
        event_date: addDays(today, 36),
        event_venue: "Somewhere",
        items: [{ description: "Item", quantity: 1, unit_price: 100 }],
        tax_rate: 150,
      },
    });
    assertEqual(badTax.isError, true, "tax rate > 100 rejected by schema");
    const badItem = await client.callTool({
      name: "create_quote",
      arguments: {
        client_name: "Bad Item",
        event_name: "Bad Item Event",
        event_date: addDays(today, 36),
        event_venue: "Somewhere",
        items: [{ description: "Item", quantity: 0, unit_price: 100 }],
      },
    });
    assertEqual(badItem.isError, true, "zero quantity rejected");
    const badDate = await client.callTool({ name: "check_availability", arguments: { event_date: "2026-02-30" } });
    assertEqual(badDate.isError, true, "invalid calendar date rejected");

    const { count } = await admin
      .from("quotations")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", owner.id);
    assertEqual(count, 2, "failed calls created no extra quotations");
  });

  await test("MCP auth: regenerating key invalidates old key; revoking blocks access", async () => {
    const rotated = generateMcpToken();
    await setOwnerToken(owner.id, rotated);
    const oldRes = await rawPost({ headers: { Authorization: `Bearer ${active.token}` } });
    assertEqual(oldRes.status, 401, "old token rejected after rotation");
    const newRes = await rawPost({ headers: { Authorization: `Bearer ${rotated.token}` } });
    assert(newRes.status === 200, `new token accepted (got ${newRes.status})`);

    const conn2 = await newClient(rotated.token);
    const ok = await conn2.client.callTool({ name: "check_availability", arguments: { event_date: addDays(today, 40) } });
    assert(!ok.isError, "new key works over MCP SDK");
    await conn2.transport.close();
    await conn2.client.close();

    await setOwnerToken(owner.id, null);
    const revokedRes = await rawPost({ headers: { Authorization: `Bearer ${rotated.token}` } });
    assertEqual(revokedRes.status, 401, "revoked key rejected");
    const { data: finalProfile } = await admin
      .from("profiles")
      .select("mcp_token_hash, mcp_token_last4, mcp_token_created_at")
      .eq("id", owner.id)
      .single();
    assertEqual(finalProfile?.mcp_token_hash, null, "hash cleared on revoke");
    assertEqual(finalProfile?.mcp_token_last4, null, "last4 cleared on revoke");
  });

  try {
    await transport?.close();
    await client?.close();
  } catch {
    // best-effort cleanup
  }
  finishTests();
}

declareTestState();
main().catch((error) => {
  console.error("\nMCP TEST RUN FAILED:", error);
  process.exit(1);
});
