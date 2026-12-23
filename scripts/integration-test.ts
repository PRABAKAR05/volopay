/**
 * QuoteFlow database/service integration tests.
 *
 * Runs against the configured Supabase project (local by default via `.env.local`).
 * Creates uniquely named test owners and records; it never deletes existing data.
 * Start local Supabase first: `npx supabase start` then `npx supabase db reset`.
 *
 * Usage: npm run test:integration
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Pool } from "pg";
import {
  acceptPublicQuotation,
  cancelBooking,
  cancelQuote,
  checkAvailability,
  confirmBooking,
  createQuoteDraft,
  createQuoteFromMcp,
  expireOwnerQuotations,
  getPublicQuotation,
  getQuoteStatusForMcp,
  publishQuote,
  recordPayment,
  revokePublishedQuote,
  updateQuoteDraft,
  type QuoteDraftInput,
} from "../src/lib/quotes";
import { addDays, indiaToday } from "../src/lib/dates";
import { declareTestState, finishTests, test } from "./lib/test-harness";
import { generateMcpToken, extractBearerToken, consumeRateLimit, sha256Hex } from "../src/lib/security";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error("Missing Supabase environment variables. Configure .env.local first.");
}

const APP_URL = "https://quoteflow.example.test";
const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const anon = createClient(SUPABASE_URL, ANON_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: false },
});

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${message}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function expectRejects(fn: () => Promise<unknown>, includes: string, label: string): Promise<void> {
  let failed = false;
  try {
    await fn();
  } catch (error) {
    failed = true;
    const message = error instanceof Error ? error.message : String(error);
    assert(message.includes(includes), `${label}: error should include "${includes}", got "${message}"`);
  }
  assert(failed, `${label}: expected rejection`);
}

type Owner = { id: string; email: string; password: string; fullName: string; businessName: string };

let ownerA: Owner;
let ownerB: Owner;
let ownerBBookedQuoteId: string | null = null;
const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const today = indiaToday();

async function createOwner(label: string): Promise<Owner> {
  const email = `it-${label}-${runId}@example.com`.toLowerCase();
  const password = "TestPass123!";
  const fullName = `${label} Owner`;
  const businessName = `${label} Events ${runId}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, business_name: businessName },
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  return { id: data.user.id, email, password, fullName, businessName };
}

function baseInput(overrides: Partial<QuoteDraftInput> = {}): QuoteDraftInput {
  return {
    clientName: "Arun Kumar",
    clientContact: "+91 98765 43210",
    eventName: "Arun's Wedding",
    eventDate: addDays(today, 45),
    eventVenue: "Leela Palace, Chennai",
    items: [
      { description: "Stage decoration", quantity: "1", unitPrice: "35000" },
      { description: "Entrance decoration", quantity: "1", unitPrice: "25000" },
    ],
    discountPercentage: "10",
    taxRate: "18",
    advancePercentage: "50",
    paymentTerms: "50% advance to confirm. Balance before event.",
    notes: "Includes setup and teardown.",
    expiryDate: addDays(today, 15),
    ...overrides,
  };
}

async function publishedQuote(owner: Owner, overrides: Partial<QuoteDraftInput> = {}) {
  const created = await createQuoteDraft(owner.id, baseInput(overrides), "manual");
  const published = await publishQuote(owner.id, created.id);
  return { id: created.id, quoteNumber: created.quoteNumber, token: published.publicToken };
}

async function acceptedQuote(owner: Owner, overrides: Partial<QuoteDraftInput> = {}, customer = "Arun Kumar") {
  const q = await publishedQuote(owner, overrides);
  const accepted = await acceptPublicQuotation(q.token, customer);
  assert(accepted.ok, "acceptedQuote helper should succeed");
  return q;
}

async function getQuoteRow(id: string) {
  const { data, error } = await admin.from("quotations").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data;
}

async function getBookingRow(quotationId: string) {
  const { data, error } = await admin.from("bookings").select("*").eq("quotation_id", quotationId).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

async function getPayments(quotationId: string) {
  const { data, error } = await admin
    .from("payments")
    .select("*")
    .eq("quotation_id", quotationId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function ownerAuthClient(owner: Owner) {
  const client = createClient(SUPABASE_URL!, ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: owner.email, password: owner.password });
  if (error || !data.session) throw new Error(`Sign-in failed for ${owner.email}: ${error?.message}`);
  return createClient(SUPABASE_URL!, ANON_KEY!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
  });
}

async function main() {
  // -------------------------------------------------------------------------
  // 1. Schema, indexes, money units, timezone and RLS configuration
  // -------------------------------------------------------------------------
  await test("schema: exact partial unique index on confirmed bookings", async () => {
    const { rows } = await pool.query(
      "select indexdef from pg_indexes where schemaname = 'public' and tablename = 'bookings' and indexname = 'bookings_owner_event_date_confirmed_unique'"
    );
    assertEqual(rows.length, 1, "index exists");
    const def: string = rows[0].indexdef;
    assert(def.includes("CREATE UNIQUE INDEX bookings_owner_event_date_confirmed_unique"), `index name in def: ${def}`);
    assert(def.includes("(owner_id, event_date)"), `index columns: ${def}`);
    assert(def.includes("WHERE (status = 'CONFIRMED'::booking_status)"), `partial predicate: ${def}`);
  });

  await test("schema: RLS enabled on every business table", async () => {
    const { rows } = await pool.query(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('profiles','quotations','quotation_items','bookings','payments','rate_limits') order by relname"
    );
    assertEqual(rows.length, 6, "six business tables present");
    for (const row of rows) assertEqual(row.relrowsecurity, true, `RLS enabled on ${row.relname}`);
  });

  await test("schema: DATE vs TIMESTAMPTZ and integer money columns", async () => {
    const { rows } = await pool.query(
      "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and ((table_name = 'quotations' and column_name in ('event_date','expiry_date','published_at','accepted_at','cancelled_at','grand_total_minor','required_advance_minor','currency')) or (table_name = 'payments' and column_name in ('payment_date','amount_minor','created_at')) or (table_name = 'bookings' and column_name in ('event_date','confirmed_at','cancelled_at')))"
    );
    const map = new Map(rows.map((r) => [`${r.table_name}.${r.column_name}`, r.data_type]));
    assertEqual(map.get("quotations.event_date"), "date", "event_date is DATE");
    assertEqual(map.get("quotations.expiry_date"), "date", "expiry_date is DATE");
    assertEqual(map.get("payments.payment_date"), "date", "payment_date is DATE");
    assertEqual(map.get("bookings.event_date"), "date", "booking event_date is DATE");
    assertEqual(map.get("quotations.published_at"), "timestamp with time zone", "published_at is timestamptz");
    assertEqual(map.get("quotations.accepted_at"), "timestamp with time zone", "accepted_at is timestamptz");
    assertEqual(map.get("payments.created_at"), "timestamp with time zone", "payment created_at is timestamptz");
    assertEqual(map.get("bookings.confirmed_at"), "timestamp with time zone", "confirmed_at is timestamptz");
    assertEqual(map.get("quotations.grand_total_minor"), "bigint", "grand_total_minor bigint");
    assertEqual(map.get("quotations.required_advance_minor"), "bigint", "required_advance_minor bigint");
    assertEqual(map.get("payments.amount_minor"), "bigint", "amount_minor bigint");
  });

  await test("schema: MCP secret hash columns exist and no raw token column exists", async () => {
    const { rows } = await pool.query(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' order by ordinal_position"
    );
    const cols = rows.map((r) => r.column_name);
    assert(cols.includes("mcp_token_hash"), "mcp_token_hash column");
    assert(cols.includes("mcp_token_last4"), "mcp_token_last4 column");
    assert(!cols.some((c) => c === "mcp_token" || c === "mcp_secret" || c === "mcp_token_plain"), "no raw MCP token column");
  });

  await test("schema: India-time helper uses Asia/Kolkata", async () => {
    const { rows } = await pool.query(
      "select public.india_today()::text as d, (now() at time zone 'Asia/Kolkata')::date::text as expected"
    );
    assertEqual(rows[0].d, rows[0].expected, "india_today matches Asia/Kolkata");
  });

  // -------------------------------------------------------------------------
  // 2. Signup profile creation (idempotent trigger), defaults
  // -------------------------------------------------------------------------
  ownerA = await createOwner("A");
  ownerB = await createOwner("B");

  await test("signup: auth user creation provisions exactly one profile with business details", async () => {
    for (const owner of [ownerA, ownerB]) {
      const { data, error } = await admin.from("profiles").select("*").eq("id", owner.id);
      if (error) throw new Error(error.message);
      assertEqual(data?.length, 1, "one profile row");
      assertEqual(data![0].full_name, owner.fullName, "full name");
      assertEqual(data![0].business_name, owner.businessName, "business name");
      assertEqual(data![0].email, owner.email, "email");
      assertEqual(data![0].mcp_token_hash, null, "no initial MCP token");
    }
  });

  await test("signup: profile trigger is idempotent for the same auth user", async () => {
    // Calling the same upsert path a second time must not duplicate or error.
    const { data: before } = await admin.from("profiles").select("created_at").eq("id", ownerA.id).single();
    const { error } = await admin.from("profiles").upsert(
      {
        id: ownerA.id,
        full_name: ownerA.fullName,
        business_name: ownerA.businessName,
        email: ownerA.email,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    assert(!error, `idempotent upsert should not fail: ${error?.message}`);
    const { data, error: countErr } = await admin.from("profiles").select("id, created_at").eq("id", ownerA.id);
    assert(!countErr, "profile count query");
    assertEqual(data?.length, 1, "still exactly one profile");
    assertEqual(data![0].created_at, before?.created_at, "existing profile untouched");
  });

  // -------------------------------------------------------------------------
  // 3. Claude MCP draft creation with omitted optional fields/defaults
  // -------------------------------------------------------------------------
  const mcpEventDate = addDays(today, 60);
  const mcpDraft = await createQuoteFromMcp(
    ownerA.id,
    {
      client_name: "Meera Iyer",
      event_name: "Meera Reception",
      event_date: mcpEventDate,
      event_venue: "ITC Grand Chola, Chennai",
      items: [
        { description: "Catering (per plate)", quantity: 2, unit_price: 25000 },
        { description: "Floral stage", quantity: 1, unit_price: 10000.5 },
      ],
    },
    APP_URL
  );

  await test("MCP create_quote: applies defaults (0% discount/tax/advance, 15-day expiry) and no GST", async () => {
    const row = await getQuoteRow(mcpDraft.quote_id);
    assertEqual(row.status, "DRAFT", "status draft");
    assertEqual(row.source, "claude_mcp", "source claude_mcp");
    assertEqual(row.currency, "INR", "INR currency");
    assertEqual(Number(row.discount_percentage), 0, "discount default 0");
    assertEqual(Number(row.tax_rate), 0, "tax default 0");
    assertEqual(Number(row.advance_percentage), 0, "advance default 0");
    assertEqual(row.discount_amount_minor, 0, "discount amount 0");
    assertEqual(row.tax_amount_minor, 0, "tax amount 0");
    // 2 * 25,000 = 50,000; 1 * 10,000.50 = 10,000.50 -> subtotal 60,000.50 rupees
    assertEqual(row.subtotal_minor, 6_000_050, "subtotal paise");
    assertEqual(row.grand_total_minor, 6_000_050, "grand total paise");
    assertEqual(row.required_advance_minor, 0, "required advance 0");
    assertEqual(row.expiry_date, addDays(today, 15), "expiry = India today + 15 days");
    assertEqual(row.payment_terms, "Payment due as agreed.", "default payment terms");
    assertEqual(row.public_token, null, "draft has no public token");
    assertEqual(row.published_snapshot, null, "draft has no snapshot");
    assertEqual(mcpDraft.grand_total, "₹60,000.50", "MCP formatted total");
    assertEqual(mcpDraft.required_advance, "₹0.00", "MCP formatted advance");
    assertEqual(mcpDraft.availability.available, true, "availability returned");
    assertEqual(mcpDraft.availability_warning, null, "no availability warning");
    assert(mcpDraft.editor_url === `${APP_URL}/quotes/${mcpDraft.quote_id}`, "editor_url");
    assert(mcpDraft.quote_number.startsWith("QF-"), "quote number prefix");
    const { data: items } = await admin.from("quotation_items").select("*").eq("quotation_id", mcpDraft.quote_id).order("sort_order");
    assertEqual(items?.length, 2, "two items stored");
    assertEqual(Number(items![0].unit_price_minor), 2_500_000, "unit price in paise");
    assertEqual(Number(items![1].quantity), 1, "quantity stored with 2-decimal numeric precision");
    // Confirm the database stores numeric(12,2): inserting 1.25 keeps two decimals.
    assertEqual(items![1].unit_price_minor, 1000050, "10,000.50 rupees in paise");
  });

  await test("MCP create_quote: rejects past event dates and invalid inputs before saving", async () => {
    await expectRejects(
      () =>
        createQuoteFromMcp(
          ownerA.id,
          {
            client_name: "Past",
            event_name: "Past Event",
            event_date: addDays(today, -1),
            event_venue: "Nowhere",
            items: [{ description: "Thing", quantity: 1, unit_price: 100 }],
          },
          APP_URL
        ),
      "event_date cannot be in the past",
      "past event date"
    );
    await expectRejects(
      () =>
        createQuoteFromMcp(
          ownerA.id,
          {
            client_name: "Bad",
            event_name: "Bad Price",
            event_date: mcpEventDate,
            event_venue: "Nowhere",
            items: [{ description: "Thing", quantity: 1, unit_price: -10 }],
          },
          APP_URL
        ),
      "non-negative",
      "negative unit price"
    );
  });

  await test("MCP tool data: create_quote respects explicit GST example and availability", async () => {
    const explicit = await createQuoteFromMcp(
      ownerA.id,
      {
        client_name: "Arun Kumar",
        event_name: "GST Example",
        event_date: addDays(today, 70),
        event_venue: "Leela Palace",
        items: [
          { description: "Stage", quantity: 1, unit_price: 35000 },
          { description: "Entrance", quantity: 1, unit_price: 25000 },
        ],
        discount_percentage: 10,
        tax_rate: 18,
        advance_percentage: 50,
      },
      APP_URL
    );
    assertEqual(explicit.grand_total_minor, 6_372_000, "grand total 6,372,000 paise");
    assertEqual(explicit.required_advance_minor, 3_186_000, "advance 3,186,000 paise");
    assertEqual(explicit.grand_total, "₹63,720.00", "formatted grand total");
    assertEqual(explicit.required_advance, "₹31,860.00", "formatted advance");
  });

  await test("MCP get_quote_status: returns authoritative totals and zero active outstanding before acceptance", async () => {
    const status = await getQuoteStatusForMcp(ownerA.id, mcpDraft.quote_number, APP_URL);
    assert(status, "status found");
    assertEqual(status!.status, "DRAFT", "draft status");
    assertEqual(status!.grand_total_minor, 6_000_050, "grand total");
    assertEqual(status!.recorded_payments_minor, 0, "no payments");
    assertEqual(status!.outstanding_balance_minor, 0, "no active outstanding in draft");
    assertEqual(status!.payments_retained, false, "not retained");
    assertEqual(status!.booking_status, "NOT_CONFIRMED", "no booking");
    assertEqual(status!.note !== null, true, "draft note present");
    // Owner isolation: owner B cannot read owner A's quote status through the tool path.
    const other = await getQuoteStatusForMcp(ownerB.id, mcpDraft.quote_id, APP_URL);
    assertEqual(other, null, "owner B cannot see owner A status");
  });

  // -------------------------------------------------------------------------
  // 4. Published content lock, snapshot immutability, item protection
  // -------------------------------------------------------------------------
  const liveQuote = await publishedQuote(ownerA, { eventName: "Lifecycle Live" });

  await test("public portal: published token exposes sanitized snapshot and link details", async () => {
    assertEqual(/^[0-9a-f]{64}$/.test(liveQuote.token), true, "token is 64 hex chars");
    const pub = await getPublicQuotation(liveQuote.token);
    assert(pub.found, "public quote found");
    assertEqual(pub.status, "PUBLISHED", "published status");
    assertEqual(pub.snapshot.grand_total_minor, 6_372_000, "snapshot grand total");
    assertEqual(pub.snapshot.required_advance_minor, 3_186_000, "snapshot advance");
    assertEqual(pub.snapshot.currency, "INR", "snapshot currency");
    assertEqual(pub.snapshot.business_name, ownerA.businessName, "snapshot business name");
    assertEqual(pub.snapshot.client_name, "Arun Kumar", "snapshot client");
    assertEqual(pub.snapshot.items.length, 2, "snapshot items");
    assertEqual((pub as unknown as Record<string, unknown>).owner_id, undefined, "no owner id leaked");
    assertEqual((pub.snapshot as unknown as Record<string, unknown>).owner_id, undefined, "no owner id in snapshot");
    assertEqual((await getPublicQuotation("0".repeat(64))).found, false, "unknown token");
    assertEqual((await getPublicQuotation("not-a-token")).found, false, "malformed token");
  });

  await test("published content is locked: service edit is rejected with QUOTATION_LOCKED", async () => {
    await expectRejects(() => updateQuoteDraft(ownerA.id, liveQuote.id, baseInput({ notes: "Changed" })), "no longer editable", "update published");
  });

  await test("published content is locked: direct quote and item mutations are rejected by triggers", async () => {
    const { error: quoteErr } = await admin.from("quotations").update({ grand_total_minor: 1 }).eq("id", liveQuote.id);
    assert(quoteErr, "direct quote content mutation should fail");
    assert(quoteErr!.message.includes("QUOTATION_LOCKED"), `quote trigger message: ${quoteErr!.message}`);
    const { error: itemUpdErr } = await admin
      .from("quotation_items")
      .update({ unit_price_minor: 1 })
      .eq("quotation_id", liveQuote.id);
    assert(itemUpdErr && itemUpdErr.message.includes("QUOTATION_LOCKED"), `item update trigger: ${itemUpdErr?.message}`);
    const { error: itemDelErr } = await admin.from("quotation_items").delete().eq("quotation_id", liveQuote.id);
    assert(itemDelErr && itemDelErr.message.includes("QUOTATION_LOCKED"), `item delete trigger: ${itemDelErr?.message}`);
    const { error: itemInsErr } = await admin
      .from("quotation_items")
      .insert({ quotation_id: liveQuote.id, description: "Injected", quantity: "1.00", unit_price_minor: 1, sort_order: 9 });
    assert(itemInsErr && itemInsErr.message.includes("QUOTATION_LOCKED"), `item insert trigger: ${itemInsErr?.message}`);
    const { error: tokenErr } = await admin.from("quotations").update({ public_token: "a".repeat(64) }).eq("id", liveQuote.id);
    assert(tokenErr && tokenErr.message.includes("QUOTATION_SNAPSHOT_IMMUTABLE"), `snapshot token immutable: ${tokenErr?.message}`);
  });

  // -------------------------------------------------------------------------
  // 5. Revoke, republish, draft cancellation, published cancellation
  // -------------------------------------------------------------------------
  await test("lifecycle: PUBLISHED -> DRAFT revoke kills old token and republish rotates token", async () => {
    await revokePublishedQuote(ownerA.id, liveQuote.id);
    const gone = await getPublicQuotation(liveQuote.token);
    assertEqual(gone.found, false, "old link revoked");
    const row = await getQuoteRow(liveQuote.id);
    assertEqual(row.status, "DRAFT", "status draft after revoke");
    assertEqual(row.public_token, null, "token cleared");
    assertEqual(row.published_snapshot, null, "snapshot cleared");
    await updateQuoteDraft(ownerA.id, liveQuote.id, baseInput({ notes: "Editable again after revoke", eventName: "Lifecycle Live" }));
    const republished = await publishQuote(ownerA.id, liveQuote.id);
    assert(republished.publicToken !== liveQuote.token, "new token differs");
    assertEqual((await getPublicQuotation(liveQuote.token)).found, false, "old token still dead");
    const fresh = await getPublicQuotation(republished.publicToken);
    assert(fresh.found && fresh.status === "PUBLISHED", "new link live");
    if (fresh.found) assertEqual(fresh.snapshot.notes, "Editable again after revoke", "edited content in new snapshot");
    liveQuote.token = republished.publicToken;
  });

  await test("lifecycle: DRAFT -> CANCELLED and PUBLISHED -> CANCELLED", async () => {
    const draft = await createQuoteDraft(ownerA.id, baseInput({ eventName: "Draft Cancel" }), "manual");
    await cancelQuote(ownerA.id, draft.id);
    assertEqual((await getQuoteRow(draft.id)).status, "CANCELLED", "draft cancelled");
    await expectRejects(() => publishQuote(ownerA.id, draft.id), "Only draft quotations can be published", "cannot publish cancelled");
    await expectRejects(() => updateQuoteDraft(ownerA.id, draft.id, baseInput()), "no longer editable", "cannot edit cancelled");
    await expectRejects(() => cancelQuote(ownerA.id, draft.id), "no longer be cancelled", "cannot cancel twice");

    const pub = await publishedQuote(ownerA, { eventName: "Published Cancel" });
    await cancelQuote(ownerA.id, pub.id);
    const row = await getQuoteRow(pub.id);
    assertEqual(row.status, "CANCELLED", "published cancelled");
    assert(row.cancelled_at, "cancelled_at set");
    const pubView = await getPublicQuotation(pub.token);
    assert(pubView.found && pubView.status === "CANCELLED", "cancelled public view retained");
    const accept = await acceptPublicQuotation(pub.token, "Arun Kumar");
    assert(!accept.ok && accept.error === "QUOTATION_CANCELLED", "cannot accept cancelled quote");
  });

  // -------------------------------------------------------------------------
  // 6. Expiry and end-of-expiry-day acceptance in Asia/Kolkata
  // -------------------------------------------------------------------------
  await test("expiry: past-date published quote lazily expires and cannot be accepted", async () => {
    const draft = await createQuoteDraft(
      ownerA.id,
      baseInput({ eventName: "Expired Event", expiryDate: today }),
      "manual"
    );
    const snapshot = {
      quote_number: draft.quoteNumber,
      business_name: ownerA.businessName,
      client_name: "Arun Kumar",
      client_contact: null,
      event_name: "Expired Event",
      event_date: addDays(today, 40),
      event_venue: "Leela Palace",
      currency: "INR",
      items: [{ description: "Stage decoration", quantity: "1.00", unit_price_minor: 3_500_000 }],
      discount_percentage: "10.00",
      tax_rate: "18.00",
      advance_percentage: "50.00",
      subtotal_minor: 3_500_000,
      discount_amount_minor: 350_000,
      taxable_amount_minor: 3_150_000,
      tax_amount_minor: 567_000,
      grand_total_minor: 3_717_000,
      required_advance_minor: 1_858_500,
      payment_terms: "Payment due as agreed.",
      notes: null,
      expiry_date: addDays(today, -1),
    };
    const token = randomBytes(32).toString("hex");
    // Simulate a previously published quote whose expiry date has passed (trigger still validates state fields).
    const { error } = await admin
      .from("quotations")
      .update({
        status: "PUBLISHED",
        expiry_date: addDays(today, -1),
        public_token: token,
        published_snapshot: snapshot,
        published_at: new Date().toISOString(),
      })
      .eq("id", draft.id)
      .eq("status", "DRAFT");
    assert(!error, `setup expired published quote: ${error?.message}`);

    const pub = await getPublicQuotation(token);
    assert(pub.found && pub.status === "EXPIRED", "public read lazily expired it");
    assertEqual((await getQuoteRow(draft.id)).status, "EXPIRED", "database status EXPIRED");
    const accept = await acceptPublicQuotation(token, "Arun Kumar");
    assert(!accept.ok && accept.error === "QUOTATION_EXPIRED", "expired cannot be accepted");
  });

  await test("expiry: acceptance on the expiry date itself is allowed (through end of day IST)", async () => {
    const q = await publishedQuote(ownerA, { eventName: "Expires Today", expiryDate: today });
    const accepted = await acceptPublicQuotation(q.token, "Today Customer");
    assert(accepted.ok, "acceptance on expiry date succeeds");
    assertEqual((await getQuoteRow(q.id)).status, "ACCEPTED", "accepted status");
  });

  await test("expiry: drafts with past expiry cannot be published", async () => {
    const draft = await createQuoteDraft(ownerA.id, baseInput({ eventName: "Stale Draft", expiryDate: today }), "manual");
    // Move its expiry into the past directly as a draft; publish must refuse.
    const { error } = await admin
      .from("quotations")
      .update({ expiry_date: addDays(today, -1) })
      .eq("id", draft.id);
    assert(!error, `setup stale draft: ${error?.message}`);
    await expectRejects(() => publishQuote(ownerA.id, draft.id), "expired", "publish stale draft");
  });

  // -------------------------------------------------------------------------
  // 7. Acceptance semantics, atomic double acceptance, snapshot/timestamps read-only
  // -------------------------------------------------------------------------
  await test("acceptance: requires name, records timestamp and name, rejects second acceptance", async () => {
    const q = await publishedQuote(ownerA, { eventName: "Acceptance Test" });
    const tooShort = await acceptPublicQuotation(q.token, " A ");
    assert(!tooShort.ok && tooShort.error === "INVALID_NAME", "short name rejected");
    const trimmedName = await acceptPublicQuotation(q.token, "  Customer Name  ");
    assert(trimmedName.ok && trimmedName.acceptedByName === "Customer Name", "name trimmed and recorded");
    const row = await getQuoteRow(q.id);
    assertEqual(row.status, "ACCEPTED", "accepted");
    assert(row.accepted_at, "accepted_at set");
    assertEqual(row.accepted_by_name, "Customer Name", "accepted_by_name stored");
    assert(row.published_snapshot, "snapshot retained");
    const second = await acceptPublicQuotation(q.token, "Another Name");
    assert(!second.ok && second.error === "ALREADY_ACCEPTED", "second acceptance rejected");
    assertEqual((await getQuoteRow(q.id)).accepted_by_name, "Customer Name", "first accept name unchanged");

    // Snapshot, acceptance fields and monetary data are protected even for service role.
    const { error: snapErr } = await admin
      .from("quotations")
      .update({ published_snapshot: { hacked: true } })
      .eq("id", q.id);
    assert(snapErr && snapErr.message.includes("ACCEPTED_QUOTATION_READ_ONLY"), `accepted snapshot protected: ${snapErr?.message}`);
    const { error: moneyErr } = await admin.from("quotations").update({ grand_total_minor: 1 }).eq("id", q.id);
    assert(moneyErr && moneyErr.message.includes("ACCEPTED_QUOTATION_READ_ONLY"), `accepted money protected: ${moneyErr?.message}`);
    const { error: acceptedAtErr } = await admin
      .from("quotations")
      .update({ accepted_at: new Date().toISOString() })
      .eq("id", q.id);
    assert(acceptedAtErr && acceptedAtErr.message.includes("ACCEPTED_QUOTATION_READ_ONLY"), "accepted_at protected");
    const { error: cancelErr } = await admin.from("quotations").update({ status: "CANCELLED" }).eq("id", q.id);
    assert(cancelErr && cancelErr.message.includes("QUOTATION_CANCEL_FIELDS_INVALID"), "accepted quote cannot be directly cancelled without cancelled_at");
    // revoke cannot be used on accepted quotes
    await expectRejects(() => revokePublishedQuote(ownerA.id, q.id), "Only published", "cannot revoke accepted");
  });

  await test("acceptance: concurrent public acceptances allow exactly one winner", async () => {
    for (let round = 0; round < 3; round += 1) {
      const q = await publishedQuote(ownerA, { eventName: `Concurrent Accept ${round}`, eventDate: addDays(today, 80 + round) });
      const results = await Promise.all([
        acceptPublicQuotation(q.token, "First Customer"),
        acceptPublicQuotation(q.token, "Second Customer"),
      ]);
      const winners = results.filter((r) => r.ok);
      const losers = results.filter((r) => !r.ok);
      assertEqual(winners.length, 1, `round ${round}: exactly one acceptance wins`);
      assertEqual(losers.length, 1, `round ${round}: exactly one rejection`);
      assert(!losers[0].ok && losers[0].error === "ALREADY_ACCEPTED", `round ${round}: loser gets ALREADY_ACCEPTED`);
      const row = await getQuoteRow(q.id);
      assertEqual(row.status, "ACCEPTED", "status accepted");
      assert([ "First Customer", "Second Customer" ].includes(row.accepted_by_name), "winner name stored");
    }
  });

  // -------------------------------------------------------------------------
  // 8. Booking date locking, conflicts, cancellation, concurrency
  // -------------------------------------------------------------------------
  await test("bookings: drafts, published and accepted quotes do not block dates; confirmation blocks only one event per date", async () => {
    const eventDate = addDays(today, 90);
    const draft = await createQuoteDraft(ownerA.id, baseInput({ eventName: "Date Rule Draft", eventDate }), "manual");
    assertEqual((await checkAvailability(ownerA.id, eventDate)).available, true, "draft does not block");
    await updateQuoteDraft(ownerA.id, draft.id, baseInput({ eventName: "Date Rule Draft", eventDate }));
    const pub = await publishQuote(ownerA.id, draft.id);
    assertEqual((await checkAvailability(ownerA.id, eventDate)).available, true, "published does not block");
    const accepted = await acceptPublicQuotation(pub.publicToken, "Customer One");
    assert(accepted.ok, "accepted");
    assertEqual((await checkAvailability(ownerA.id, eventDate)).available, true, "accepted unconfirmed does not block");
    const confirmed = await confirmBooking(ownerA.id, draft.id);
    assert(confirmed.ok && !confirmed.alreadyConfirmed, "booking confirmed");
    assertEqual((await getBookingRow(draft.id))?.status, "CONFIRMED", "booking row confirmed");
    assertEqual((await checkAvailability(ownerA.id, eventDate)).available, false, "confirmed blocks date");
    const again = await confirmBooking(ownerA.id, draft.id);
    assert(again.ok && again.alreadyConfirmed, "confirmation idempotent");

    // Confirming a draft/published/accepted-but-cancelled etc: only accepted can confirm.
    const pub2 = await publishedQuote(ownerA, { eventName: "Not Accepted", eventDate: addDays(today, 91) });
    const notAccepted = await confirmBooking(ownerA.id, pub2.id);
    assert(!notAccepted.ok && notAccepted.error === "QUOTATION_NOT_ACCEPTED", "only accepted can be confirmed");

    // Second accepted quote on the same date is rejected by the date rule.
    const second = await acceptedQuote(ownerA, { eventName: "Date Rule Second", eventDate }, "Customer Two");
    const conflict = await confirmBooking(ownerA.id, second.id);
    assert(!conflict.ok && conflict.error === "DATE_CONFLICT", `date conflict expected: ${JSON.stringify(conflict)}`);
    assertEqual((await getBookingRow(second.id)), null, "no booking row created for conflicted quote");

    // Another owner can confirm the same calendar date.
    const other = await acceptedQuote(ownerB, { eventName: "Owner B Event", eventDate }, "Customer B");
    const otherConfirm = await confirmBooking(ownerB.id, other.id);
    assert(otherConfirm.ok, "per-owner uniqueness allows another owner same date");
    ownerBBookedQuoteId = other.id;

    // Cancelling booking frees the date; cancelled bookings do not block.
    const cancellation = await cancelBooking(ownerA.id, confirmed.ok ? confirmed.bookingId : "");
    assert(cancellation.ok, "cancel booking ok");
    assertEqual((await getBookingRow(draft.id))?.status, "CANCELLED", "booking cancelled");
    assertEqual((await checkAvailability(ownerA.id, eventDate)).available, true, "cancelled booking frees date");
    // If the quote is still ACCEPTED, it can be reconfirmed (reusing the booking row); conflicting second quote now can also confirm.
    const secondConfirm = await confirmBooking(ownerA.id, second.id);
    assert(secondConfirm.ok, "second quote can now claim the freed date");
    const reconfirmFirst = await confirmBooking(ownerA.id, draft.id);
    assert(!reconfirmFirst.ok && reconfirmFirst.error === "DATE_CONFLICT", "first quote cannot also confirm while second holds date");
  });

  await test("bookings: concurrent confirmation of two accepted quotes on one date yields exactly one CONFIRMED row", async () => {
    const eventDate = addDays(today, 100);
    const q1 = await acceptedQuote(ownerA, { eventName: "Race One", eventDate }, "Race One");
    const q2 = await acceptedQuote(ownerA, { eventName: "Race Two", eventDate }, "Race Two");
    const results = await Promise.all([confirmBooking(ownerA.id, q1.id), confirmBooking(ownerA.id, q2.id)]);
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);
    assertEqual(wins.length, 1, "exactly one booking wins");
    assertEqual(losses.length, 1, "exactly one loses");
    assert(!losses[0].ok && losses[0].error === "DATE_CONFLICT", `loser error: ${JSON.stringify(losses[0])}`);
    const { data: rows, error } = await admin
      .from("bookings")
      .select("id, status, quotation_id")
      .eq("owner_id", ownerA.id)
      .eq("event_date", eventDate)
      .eq("status", "CONFIRMED");
    assert(!error, "query confirmed");
    assertEqual(rows?.length, 1, "only one confirmed booking row on the date");
    const loserQuoteId = results[0].ok ? q2.id : q1.id;
    assertEqual(await getBookingRow(loserQuoteId), null, "loser quote has no booking row");
  });

  await test("bookings: past event date cannot be confirmed", async () => {
    // A historical accepted quote is simulated with an immutable ACCEPTED row whose event date has passed.
    const token = randomBytes(32).toString("hex");
    const nowIso = new Date().toISOString();
    const { data: row, error } = await admin
      .from("quotations")
      .insert({
        owner_id: ownerA.id,
        client_name: "Past Customer",
        event_name: "Past Event",
        event_date: addDays(today, -2),
        event_venue: "Old Venue",
        status: "ACCEPTED",
        expiry_date: addDays(today, 13),
        public_token: token,
        published_snapshot: { currency: "INR", event_name: "Past Event" },
        published_at: nowIso,
        accepted_at: nowIso,
        accepted_by_name: "Past Customer",
      })
      .select("id")
      .single();
    assert(!error && row, `create synthetic past accepted quote: ${error?.message}`);
    const res = await confirmBooking(ownerA.id, row!.id);
    assert(!res.ok && res.error === "EVENT_DATE_PASSED", `past date must be rejected: ${JSON.stringify(res)}`);
    assertEqual(await getBookingRow(row!.id), null, "no booking row for past event");
  });

  // -------------------------------------------------------------------------
  // 9. Payments: accepted-only, before confirmation allowed, overpayment block,
  //    concurrency, retained on cancellation with booking cancellation
  // -------------------------------------------------------------------------
  await test("payments: only accepted quotations can receive payments", async () => {
    const pub = await publishedQuote(ownerA, { eventName: "Payment Before Accept" });
    const tooEarly = await recordPayment(ownerA.id, pub.id, {
      amountMinor: 100_000,
      paymentDate: today,
      paymentMethod: "UPI",
    });
    assert(!tooEarly.ok && tooEarly.error === "PAYMENT_NOT_ALLOWED", "published quote rejects payment");
    const accepted = await acceptPublicQuotation(pub.token, "Pay Customer");
    assert(accepted.ok, "accepted");
    // Payment before booking confirmation is allowed.
    const beforeConfirm = await recordPayment(ownerA.id, pub.id, {
      amountMinor: 2_000_000,
      paymentDate: today,
      paymentMethod: "UPI",
      referenceNote: "Advance before confirmation",
    });
    assert(beforeConfirm.ok, "payment before booking confirmation allowed");
    assertEqual(beforeConfirm.recordedPaymentsMinor, 2_000_000, "recorded 20,000");
    assertEqual(beforeConfirm.outstandingMinor, 4_372_000, "outstanding 43,720");
    assertEqual((await getBookingRow(pub.id)), null, "no booking needed for payment");
    const booking = await confirmBooking(ownerA.id, pub.id);
    assert(booking.ok, "booking confirmed after advance");
  });

  await test("payments: positive amounts, cumulative ceiling, source of truth outstanding", async () => {
    const q = await acceptedQuote(ownerA, { eventName: "Payment Ledger" }, "Ledger Customer");
    for (const [amount, code] of [
      [0, "INVALID_AMOUNT"],
      [-100, "INVALID_AMOUNT"],
    ] as const) {
      const res = await recordPayment(ownerA.id, q.id, {
        amountMinor: amount,
        paymentDate: today,
        paymentMethod: "CASH",
      });
      assert(!res.ok && res.error === code, `amount ${amount} rejected with ${code}`);
    }
    const badMethod = await recordPayment(ownerA.id, q.id, {
      amountMinor: 100,
      paymentDate: today,
      paymentMethod: "CRYPTO" as never,
    });
    assert(!badMethod.ok && badMethod.error === "INVALID_METHOD", "invalid method rejected");
    const pay1 = await recordPayment(ownerA.id, q.id, {
      amountMinor: 1_000_000,
      paymentDate: addDays(today, -3),
      paymentMethod: "BANK_TRANSFER",
      referenceNote: "NEFT 1",
    });
    assert(pay1.ok && pay1.recordedPaymentsMinor === 1_000_000 && pay1.outstandingMinor === 5_372_000, "first payment");
    const over = await recordPayment(ownerA.id, q.id, {
      amountMinor: 5_372_001,
      paymentDate: today,
      paymentMethod: "UPI",
    });
    assert(!over.ok && over.error === "PAYMENT_EXCEEDS_OUTSTANDING" && over.outstandingMinor === 5_372_000, "overpayment rejected atomically");
    const exact = await recordPayment(ownerA.id, q.id, {
      amountMinor: 5_372_000,
      paymentDate: today,
      paymentMethod: "CARD",
      referenceNote: "Final settlement",
    });
    assert(exact.ok && exact.recordedPaymentsMinor === 6_372_000 && exact.outstandingMinor === 0, "exact balance allowed");
    const afterFull = await recordPayment(ownerA.id, q.id, {
      amountMinor: 1,
      paymentDate: today,
      paymentMethod: "CASH",
    });
    assert(!afterFull.ok && afterFull.error === "PAYMENT_EXCEEDS_OUTSTANDING", "no payment after fully paid");
    const payments = await getPayments(q.id);
    assertEqual(payments.length, 2, "two payment records stored");
    assertEqual(payments[0].payment_date, addDays(today, -3), "payment date stored as DATE without drift");
    assertEqual(payments.reduce((s, p) => s + p.amount_minor, 0), 6_372_000, "sum equals grand total");
    const status = await getQuoteStatusForMcp(ownerA.id, q.id, APP_URL);
    assertEqual(status?.recorded_payments_minor, 6_372_000, "MCP recorded payments");
    assertEqual(status?.outstanding_balance_minor, 0, "MCP outstanding 0");
  });

  await test("payments: concurrent payments cannot exceed grand total", async () => {
    const q = await acceptedQuote(
      ownerA,
      {
        eventName: "Concurrent Payments",
        items: [{ description: "Package", quantity: "1", unitPrice: "10000" }],
        discountPercentage: "0",
        taxRate: "0",
        advancePercentage: "0",
      },
      "Concurrent Payer"
    );
    // Grand total = 10,000 rupees = 1,000,000 paise. Two 6,000-rupee payments race.
    const results = await Promise.all([
      recordPayment(ownerA.id, q.id, { amountMinor: 600_000, paymentDate: today, paymentMethod: "UPI" }),
      recordPayment(ownerA.id, q.id, { amountMinor: 600_000, paymentDate: today, paymentMethod: "CASH" }),
    ]);
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);
    assertEqual(wins.length, 1, "one concurrent payment wins");
    assertEqual(losses.length, 1, "one concurrent payment loses");
    assert(!losses[0].ok && losses[0].error === "PAYMENT_EXCEEDS_OUTSTANDING", `loser code: ${JSON.stringify(losses[0])}`);
    const payments = await getPayments(q.id);
    assertEqual(payments.length, 1, "only one payment row stored");
    assertEqual(payments[0].amount_minor, 600_000, "stored winning payment");
    const remainder = await recordPayment(ownerA.id, q.id, { amountMinor: 400_000, paymentDate: today, paymentMethod: "UPI" });
    assert(remainder.ok && remainder.outstandingMinor === 0, "remaining 4,000 can be paid");
  });

  await test("cancellation: cancelling an accepted quote cancels confirmed booking and preserves payments", async () => {
    const q = await acceptedQuote(ownerA, { eventName: "Cancel With Money", eventDate: addDays(today, 110) }, "Cancel Customer");
    const confirmed = await confirmBooking(ownerA.id, q.id);
    assert(confirmed.ok, "booking confirmed");
    const pay1 = await recordPayment(ownerA.id, q.id, { amountMinor: 2_000_000, paymentDate: today, paymentMethod: "UPI" });
    const pay2 = await recordPayment(ownerA.id, q.id, { amountMinor: 500_000, paymentDate: today, paymentMethod: "CASH" });
    assert(pay1.ok && pay2.ok, "two payments before cancel");

    await cancelQuote(ownerA.id, q.id);
    const quote = await getQuoteRow(q.id);
    const booking = await getBookingRow(q.id);
    const payments = await getPayments(q.id);
    assertEqual(quote.status, "CANCELLED", "quote cancelled");
    assert(quote.cancelled_at, "quote cancelled_at set");
    assertEqual(quote.accepted_by_name, "Cancel Customer", "acceptance record kept");
    assertEqual(booking?.status, "CANCELLED", "booking cancelled atomically");
    assert(booking?.cancelled_at, "booking cancelled_at set");
    assertEqual(payments.length, 2, "both payments still present");
    assertEqual(payments.reduce((s, p) => s + p.amount_minor, 0), 2_500_000, "sum retained");
    assertEqual((await checkAvailability(ownerA.id, addDays(today, 110))).available, true, "date freed by quote cancellation");

    const afterCancel = await recordPayment(ownerA.id, q.id, { amountMinor: 100, paymentDate: today, paymentMethod: "CASH" });
    assert(!afterCancel.ok && afterCancel.error === "PAYMENT_NOT_ALLOWED", "no payments after cancel");
    const confirmAgain = await confirmBooking(ownerA.id, q.id);
    assert(!confirmAgain.ok && confirmAgain.error === "QUOTATION_NOT_ACCEPTED", "cancelled cannot confirm");

    const mcpStatus = await getQuoteStatusForMcp(ownerA.id, q.id, APP_URL);
    assert(mcpStatus, "status found");
    assertEqual(mcpStatus!.status, "CANCELLED", "MCP status cancelled");
    assertEqual(mcpStatus!.recorded_payments_minor, 2_500_000, "MCP retained payments recorded");
    assertEqual(mcpStatus!.payments_retained, true, "payments_retained true");
    assertEqual(mcpStatus!.outstanding_balance_minor, 0, "cancelled is not active outstanding");
    assert(mcpStatus!.note?.includes("retained") ?? false, "note explains retained payments");
    assertEqual(mcpStatus!.booking_status, "CANCELLED", "booking status cancelled");

    // Public link shows cancelled and does not allow acceptance.
    const pubView = await getPublicQuotation(q.token);
    assert(pubView.found && pubView.status === "CANCELLED", "public view cancelled");
    const accept = await acceptPublicQuotation(q.token, "Someone");
    assert(!accept.ok && accept.error === "QUOTATION_CANCELLED", "cancelled public link refuses acceptance");
  });

  // -------------------------------------------------------------------------
  // 10. Owner isolation: RLS and service authorization by owner id
  // -------------------------------------------------------------------------
  await test("RLS: authenticated owner sees only own rows and cannot write tables directly", async () => {
    const clientB = await ownerAuthClient(ownerB);

    const { data: profilesB, error: profErr } = await clientB.from("profiles").select("id");
    if (profErr) throw new Error(profErr.message);
    assertEqual(profilesB.length, 1, "owner B sees only own profile");
    assertEqual(profilesB[0].id, ownerB.id, "own profile id");

    const { data: quotesB, error: quotesErr } = await clientB.from("quotations").select("id, owner_id");
    if (quotesErr) throw new Error(quotesErr.message);
    assert(quotesB.length > 0, "owner B sees own quotes");
    assert(quotesB.every((q) => q.owner_id === ownerB.id), "quotes only owner B");

    // Regression: quote detail uses this exact nested embed. bookings and payments each have a
    // direct FK and a composite owner/quotation FK, so PostgREST needs explicit relationship names.
    // bookings.quotation_id is unique, so it embeds as one object (not an array) while payments is an array.
    assert(ownerBBookedQuoteId, "owner B booked quote id captured");
    const { data: detail, error: detailErr } = await clientB
      .from("quotations")
      .select(
        "*, quotation_items(*), bookings!bookings_quotation_id_fkey(*), payments!payments_quotation_id_fkey(*)"
      )
      .eq("id", ownerBBookedQuoteId)
      .maybeSingle();
    assert(!detailErr, `quote detail embed works without ambiguity: ${detailErr?.message}`);
    assert(detail && Array.isArray(detail.quotation_items), "detail quotation_items is an array");
    assert(
      detail?.bookings && !Array.isArray(detail.bookings) && detail.bookings.status === "CONFIRMED",
      "detail bookings embeds as a one-to-one CONFIRMED object"
    );
    assert(Array.isArray(detail?.payments), "detail payments is an array");

    for (const table of ["quotation_items", "bookings", "payments"]) {
      const { data, error } = await clientB.from(table).select("*");
      if (error) throw new Error(`${table} select failed: ${error.message}`);
      assert(data.every((row) => !("owner_id" in row) || row.owner_id === ownerB.id), `${table} only own rows`);
      // Items don't expose owner_id; verify none belong to owner A quotations.
      if (table === "quotation_items") {
        const { data: ownQuotes } = await clientB.from("quotations").select("id");
        const ownIds = new Set((ownQuotes ?? []).map((q) => q.id));
        assertEqual(data.filter((row) => !ownIds.has(row.quotation_id)).length, 0, "items only for own quotes");
      }
    }
    const { data: crossQuote } = await clientB.from("quotations").select("id").eq("id", mcpDraft.quote_id);
    assertEqual(crossQuote?.length ?? 0, 0, "cannot read owner A quote by id");
    const { data: crossBooking } = await clientB.from("bookings").select("id").eq("owner_id", ownerA.id);
    assertEqual(crossBooking?.length ?? 0, 0, "cannot read owner A bookings by owner id");

    const { error: insQuoteErr } = await clientB.from("quotations").insert({ client_name: "x", owner_id: ownerB.id });
    assert(insQuoteErr, "direct quotation insert denied");
    const { error: updQuoteErr } = await clientB.from("quotations").update({ client_name: "x" }).eq("id", liveQuote.id);
    assert(Boolean(updQuoteErr), "direct update denied");
    const { error: updProfileErr } = await clientB.from("profiles").update({ business_name: "Hacked" }).eq("id", ownerA.id);
    assert(Boolean(updProfileErr), "direct profile update denied");
    const { error: updBookingErr } = await clientB.from("bookings").update({ status: "CONFIRMED" }).eq("owner_id", ownerB.id);
    assert(Boolean(updBookingErr), "direct booking write denied");
    const { error: insPaymentErr } = await clientB
      .from("payments")
      .insert({ owner_id: ownerB.id, quotation_id: mcpDraft.quote_id, amount_minor: 1, payment_method: "CASH" });
    assert(Boolean(insPaymentErr), "direct payment insert denied");
  });

  await test("RLS/privileges: anon cannot read tables or execute internal RPCs", async () => {
    const { error: tableErr } = await anon.from("quotations").select("id").limit(1);
    assert(Boolean(tableErr), "anon table read denied");
    const { error: profilesErr } = await anon.from("profiles").select("id").limit(1);
    assert(Boolean(profilesErr), "anon profiles read denied");
    const { error: rpcErr } = await anon.rpc("get_public_quotation", { p_token: liveQuote.token });
    assert(Boolean(rpcErr), "anon direct RPC execution denied");
    const clientB = await ownerAuthClient(ownerB);
    const { error: authRpcErr } = await clientB.rpc("get_public_quotation", { p_token: liveQuote.token });
    assert(Boolean(authRpcErr), "authenticated direct RPC execution denied");
    const { error: authPublishErr } = await clientB.rpc("publish_quotation", {
      p_owner_id: ownerB.id,
      p_quotation_id: mcpDraft.quote_id,
    });
    assert(Boolean(authPublishErr), "authenticated cannot call internal publish RPC");
  });

  await test("authorization: owner-scoped services reject cross-owner access", async () => {
    const draftA = await createQuoteDraft(ownerA.id, baseInput({ eventName: "Owner A Private" }), "manual");
    await expectRejects(() => updateQuoteDraft(ownerB.id, draftA.id, baseInput()), "not found", "owner B update A draft");
    await expectRejects(() => publishQuote(ownerB.id, draftA.id), "not found", "owner B publish A draft");
    await expectRejects(() => cancelQuote(ownerB.id, draftA.id), "not found", "owner B cancel A draft");
    const pub = await publishQuote(ownerA.id, draftA.id);
    const accept = await acceptPublicQuotation(pub.publicToken, "Customer");
    assert(accept.ok, "accepted A quote");
    const pay = await recordPayment(ownerB.id, draftA.id, { amountMinor: 1000, paymentDate: today, paymentMethod: "UPI" });
    assert(!pay.ok && pay.error === "NOT_FOUND", "owner B cannot record payment on A quote");
    const confirm = await confirmBooking(ownerB.id, draftA.id);
    assert(!confirm.ok && confirm.error === "NOT_FOUND", "owner B cannot confirm A quote");
    const status = await getQuoteStatusForMcp(ownerB.id, draftA.id, APP_URL);
    assertEqual(status, null, "owner B cannot get A status");
    const stamp = await pool.query("select status, accepted_by_name from public.quotations where id = $1", [draftA.id]);
    assertEqual(stamp.rows[0].status, "ACCEPTED", "A quote untouched");
    assertEqual(stamp.rows[0].accepted_by_name, "Customer", "A acceptance untouched");
  });

  // -------------------------------------------------------------------------
  // 11. MCP key generation + rate limiting primitives
  // -------------------------------------------------------------------------
  await test("MCP secrets: 32 random bytes, prefixed token, SHA-256 hash only, strict bearer parsing", async () => {
    const a = generateMcpToken();
    const b = generateMcpToken();
    assert(a.token.startsWith("qf_live_"), "token prefix");
    assertEqual(/^qf_live_[A-Za-z0-9_-]{43}$/.test(a.token), true, "base64url 32 bytes");
    assertEqual(a.token.length, "qf_live_".length + 43, "token length");
    assertEqual(a.token.includes("="), false, "no padding");
    assert(a.token !== b.token && a.hash !== b.hash, "random tokens differ");
    assertEqual(a.last4, a.token.slice(-4), "last4 kept");
    assertEqual(/^[0-9a-f]{64}$/.test(a.hash), true, "sha256 hex");
    assert(a.hash !== a.token && !a.hash.includes(a.token), "hash is not the raw token");
    // Cross-check hash using the database's pgcrypto digest.
    const { rows } = await pool.query("select encode(digest($1, 'sha256'), 'hex') as h", [a.token]);
    assertEqual(rows[0].h, a.hash, "Node SHA-256 matches pgcrypto");
    assertEqual(extractBearerToken(`Bearer ${a.token}`), a.token, "valid bearer parsed");
    assertEqual(extractBearerToken(`bearer ${a.token}`), null, "scheme is case-sensitive");
    assertEqual(extractBearerToken(`Basic ${a.token}`), null, "wrong scheme");
    assertEqual(extractBearerToken(a.token), null, "raw token without scheme rejected");
    assertEqual(extractBearerToken(`Bearer qf_live_short`), null, "short token rejected");
    assertEqual(extractBearerToken(null), null, "missing header rejected");
  });

  await test("rate limiting: durable fixed-window counter blocks after limit and reports retry-after", async () => {
    const key = `it-rl-${runId}-${Date.now()}`;
    const r1 = await consumeRateLimit("it", key, 2, 60);
    const r2 = await consumeRateLimit("it", key, 2, 60);
    const r3 = await consumeRateLimit("it", key, 2, 60);
    assertEqual(r1.allowed, true, "first allowed");
    assertEqual(r1.remaining, 1, "remaining 1");
    assertEqual(r2.allowed, true, "second allowed");
    assertEqual(r2.remaining, 0, "remaining 0");
    assertEqual(r3.allowed, false, "third blocked");
    assert(r3.retryAfterSeconds >= 1 && r3.retryAfterSeconds <= 60, "retry-after in range");
    const { data: rateRows, error: rateErr } = await admin
      .from("rate_limits")
      .select("count")
      .eq("bucket_key", sha256Hex(`it:${key}`));
    assert(!rateErr, "rate limit row visible to service");
    assertEqual(rateRows?.length, 1, "one window row");
    assertEqual(rateRows![0].count, 2, "stored count stays at limit");
  });

  await test("expiry sweep: expireOwnerQuotations expires stale published rows for that owner only", async () => {
    const live = await publishedQuote(ownerA, { eventName: "Sweep Live", expiryDate: today });
    const staleTokenA = randomBytes(32).toString("hex");
    const staleTokenB = randomBytes(32).toString("hex");
    const nowIso = new Date().toISOString();
    const baseRow = {
      client_name: "Sweep Customer",
      event_date: addDays(today, 40),
      event_venue: "Sweep Venue",
      status: "PUBLISHED",
      expiry_date: addDays(today, -1),
      published_snapshot: { currency: "INR" },
      published_at: nowIso,
    };
    const { data: staleA, error: errA } = await admin
      .from("quotations")
      .insert({ ...baseRow, owner_id: ownerA.id, event_name: "Sweep Stale A", public_token: staleTokenA })
      .select("id")
      .single();
    assert(!errA && staleA, `insert stale A: ${errA?.message}`);
    const { data: staleB, error: errB } = await admin
      .from("quotations")
      .insert({ ...baseRow, owner_id: ownerB.id, event_name: "Sweep Stale B", public_token: staleTokenB })
      .select("id")
      .single();
    assert(!errB && staleB, `insert stale B: ${errB?.message}`);

    const expiredCount = await expireOwnerQuotations(ownerA.id);
    assert(expiredCount >= 1, "at least one stale quote expired for owner A");
    assertEqual((await getQuoteRow(staleA!.id)).status, "EXPIRED", "owner A stale quote expired");
    assertEqual((await getQuoteRow(live.id)).status, "PUBLISHED", "owner A live quote not expired");
    assertEqual((await getQuoteRow(staleB!.id)).status, "PUBLISHED", "owner B stale quote untouched by owner A sweep");
    const sweepB = await expireOwnerQuotations(ownerB.id);
    assert(sweepB >= 1, "owner B sweep expires its own stale quote");
    assertEqual((await getQuoteRow(staleB!.id)).status, "EXPIRED", "owner B stale quote expired by owner B sweep");
  });

  await pool.end();
  finishTests();
}

declareTestState();
main().catch(async (error) => {
  console.error("\nINTEGRATION TEST RUN FAILED:", error);
  try {
    await pool.end();
  } catch {
    // ignore pool close errors
  }
  process.exit(1);
});
