/**
 * Seeds a complete demo workspace for a single owner identified by DEMO_* env vars.
 * Resets only that demo owner's quotations/bookings/payments before reseeding, so it is
 * safe to re-run. Requires a direct Postgres URL (DATABASE_URL) if the demo owner already
 * has data and the database is not the local Supabase stack.
 *
 * Usage: npm run seed:demo
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

import { createClient } from "@supabase/supabase-js";
import { Pool } from "pg";
import { addDays, indiaToday } from "../src/lib/dates";
import { formatINR } from "../src/lib/money";
import {
  acceptPublicQuotation,
  cancelQuote,
  confirmBooking,
  createQuoteDraft,
  createQuoteFromMcp,
  publishQuote,
  recordPayment,
} from "../src/lib/quotes";
import { getAppUrl } from "../src/lib/env";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");

const email = process.env.DEMO_EMAIL?.trim().toLowerCase();
const password = process.env.DEMO_PASSWORD;
const fullName = process.env.DEMO_FULL_NAME?.trim() || "Demo Owner";
const businessName = process.env.DEMO_BUSINESS_NAME?.trim() || "Bloom Events";
if (!email || !password) {
  throw new Error("Set DEMO_EMAIL and DEMO_PASSWORD in .env.local before running npm run seed:demo.");
}
if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  throw new Error("DEMO_PASSWORD must be at least 8 characters and include a letter and a number.");
}

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const appUrl = getAppUrl();
const isLocal = /localhost|127\.0\.0\.1/.test(url);
const databaseUrl = process.env.DATABASE_URL ?? (isLocal ? "postgresql://postgres:postgres@127.0.0.1:54322/postgres" : null);

async function main() {
  // 1. Find or create the demo auth user.
  let userId: string | null = null;
  const { data: list, error: listError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listError) throw new Error(`Could not list users: ${listError.message}`);
  userId = list.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;

  if (userId) {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, business_name: businessName },
    });
    if (error) throw new Error(`Could not update demo user: ${error.message}`);
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, business_name: businessName },
    });
    if (error || !data.user) throw new Error(`Could not create demo user: ${error?.message}`);
    userId = data.user.id;
  }

  // 2. Ensure profile details match env values (idempotent; never touches MCP key fields).
  const { error: profileError } = await admin
    .from("profiles")
    .upsert({ id: userId, full_name: fullName, business_name: businessName, email }, { onConflict: "id" });
  if (profileError) throw new Error(`Could not upsert demo profile: ${profileError.message}`);

  // 3. Reset only this owner's operational data (if any) so seeded links and totals are deterministic.
  const { count: existingQuotes, error: countError } = await admin
    .from("quotations")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", userId);
  if (countError) throw new Error(`Could not count existing demo quotations: ${countError.message}`);

  if ((existingQuotes ?? 0) > 0) {
    if (!databaseUrl) {
      throw new Error(
        "Demo owner already has data. Set DATABASE_URL (Postgres connection string) to reset and reseed it."
      );
    }
    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Bypass lifecycle triggers for this scoped cleanup only.
      await client.query("set local session_replication_role = 'replica'");
      await client.query("delete from public.bookings where owner_id = $1", [userId]);
      await client.query("delete from public.payments where owner_id = $1", [userId]);
      await client.query(
        "delete from public.quotation_items where quotation_id in (select id from public.quotations where owner_id = $1)",
        [userId]
      );
      await client.query("delete from public.quotations where owner_id = $1", [userId]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw new Error(`Could not reset demo data: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      client.release();
      await pool.end();
    }
  }

  const ownerId = userId;
  const today = indiaToday();
  const summary: Array<{ label: string; quoteNumber: string; event: string; status: string; total: string; link?: string }> = [];

  function record(label: string, quoteNumber: string, event: string, status: string, total: string, token?: string) {
    summary.push({ label, quoteNumber, event, status, total, link: token ? `${appUrl}/q/${token}` : undefined });
  }

  async function quoteTotal(id: string): Promise<string> {
    const { data, error } = await admin.from("quotations").select("grand_total_minor").eq("id", id).single();
    if (error || !data) throw new Error(`Could not read seeded quote total: ${error?.message}`);
    return formatINR(data.grand_total_minor as number);
  }

  // 4a. Confirmed booking with a partial advance: the worked example from the brief.
  // ₹60,000 subtotal, 10% discount -> ₹54,000 taxable, 18% tax -> ₹63,720.
  // 50% required advance = ₹31,860. ₹20,000 paid -> outstanding ₹43,720.
  const confirmed = await createQuoteFromMcp(
    ownerId,
    {
      client_name: "Arun Kumar",
      client_contact: "+91 98765 43210",
      event_name: "Arun & Divya Wedding",
      event_date: addDays(today, 45),
      event_venue: "Leela Palace, Chennai",
      items: [
        { description: "Stage decoration", quantity: 1, unit_price: 35000 },
        { description: "Entrance decoration", quantity: 1, unit_price: 25000 },
      ],
      discount_percentage: 10,
      tax_rate: 18,
      advance_percentage: 50,
      payment_terms: "50% advance to confirm the booking. Balance before the event date.",
      notes: "Includes setup and teardown. Draft created through the MCP draft flow, then reviewed and published by the business.",
    },
    appUrl
  );
  const confirmedPub = await publishQuote(ownerId, confirmed.quote_id);
  const confirmedAccept = await acceptPublicQuotation(confirmedPub.publicToken, "Arun Kumar");
  if (!confirmedAccept.ok) throw new Error(`Seed accept failed: ${confirmedAccept.message}`);
  const confirmedBooking = await confirmBooking(ownerId, confirmed.quote_id);
  if (!confirmedBooking.ok) throw new Error(`Seed confirm failed: ${confirmedBooking.message}`);
  const confirmedPay = await recordPayment(ownerId, confirmed.quote_id, {
    amountMinor: 2_000_000,
    paymentDate: today,
    paymentMethod: "UPI",
    referenceNote: "Advance received via UPI (demo seed)",
  });
  if (!confirmedPay.ok) throw new Error(`Seed payment failed: ${confirmedPay.message}`);
  record("Confirmed + advance recorded", confirmed.quote_number, "Arun & Divya Wedding", "ACCEPTED / booking CONFIRMED", confirmed.grand_total, confirmedPub.publicToken);

  // 4b. Accepted, awaiting owner confirmation (no booking, no payment yet).
  const awaiting = await createQuoteDraft(
    ownerId,
    {
      clientName: "Meera Iyer",
      clientContact: "+91 90000 12345",
      eventName: "Meera Reception",
      eventDate: addDays(today, 60),
      eventVenue: "ITC Grand Chola, Chennai",
      items: [
        { description: "Floral stage and mandap", quantity: "1", unitPrice: "42000" },
        { description: "Table centrepieces", quantity: "12", unitPrice: "850" },
      ],
      discountPercentage: "0",
      taxRate: "0",
      advancePercentage: "25",
      paymentTerms: "25% advance within 3 days of acceptance. Balance 7 days before the event.",
      notes: "No GST charged on this quotation.",
      expiryDate: addDays(today, 15),
    },
    "manual"
  );
  const awaitingPub = await publishQuote(ownerId, awaiting.id);
  const awaitingAccept = await acceptPublicQuotation(awaitingPub.publicToken, "Meera Iyer");
  if (!awaitingAccept.ok) throw new Error(`Seed accept failed: ${awaitingAccept.message}`);
  record(
    "Accepted, awaiting confirmation",
    awaiting.quoteNumber,
    "Meera Reception",
    "ACCEPTED / unconfirmed",
    await quoteTotal(awaiting.id),
    awaitingPub.publicToken
  );

  // 4c. Published quotation, open for customer acceptance (with GST).
  const shared = await createQuoteFromMcp(
    ownerId,
    {
      client_name: "Ananya Sharma",
      client_contact: "+91 98888 77777",
      event_name: "Ananya & Rohan Sangeet",
      event_date: addDays(today, 28),
      event_venue: "Radisson Blu, GRT, Chennai",
      items: [
        { description: "Sangeet stage with LED backdrop", quantity: 1, unit_price: 45000 },
        { description: "LED par lights", quantity: 8, unit_price: 1200 },
      ],
      discount_percentage: 5,
      tax_rate: 18,
      advance_percentage: 40,
      validity_days: 15,
      payment_terms: "40% advance to confirm. Balance on or before the event date.",
      notes: "Prices include labour and transport within Chennai city limits.",
    },
    appUrl
  );
  const sharedPub = await publishQuote(ownerId, shared.quote_id);
  record("Published link awaiting customer", shared.quote_number, "Ananya & Rohan Sangeet", "PUBLISHED", shared.grand_total, sharedPub.publicToken);

  // 4d. Another published draft (manual, no discount, zero GST).
  const published2 = await createQuoteDraft(
    ownerId,
    {
      clientName: "Sanjay Menon",
      clientContact: "+91 91234 56780",
      eventName: "Sanjay's 60th Birthday",
      eventDate: addDays(today, 20),
      eventVenue: "Private lawn, ECR",
      items: [
        { description: "Balloon arch and welcome board", quantity: "1", unitPrice: "9500" },
        { description: "Buffet table styling", quantity: "2", unitPrice: "4500" },
      ],
      discountPercentage: "0",
      taxRate: "0",
      advancePercentage: "0",
      paymentTerms: "Full payment on setup.",
      notes: "",
      expiryDate: addDays(today, 15),
    },
    "manual"
  );
  const published2Pub = await publishQuote(ownerId, published2.id);
  record(
    "Published link awaiting customer",
    published2.quoteNumber,
    "Sanjay's 60th Birthday",
    "PUBLISHED",
    await quoteTotal(published2.id),
    published2Pub.publicToken
  );

  // 4e. Draft to review/publish from the dashboard.
  const draft = await createQuoteDraft(
    ownerId,
    {
      clientName: "Rahul Verma",
      clientContact: "rahul@example.com",
      eventName: "Corporate Annual Day",
      eventDate: addDays(today, 75),
      eventVenue: "Hyatt Regency, Chennai",
      items: [
        { description: "Main stage and truss lighting", quantity: "1", unitPrice: "65000" },
        { description: "Printed standees", quantity: "4", unitPrice: "2500" },
      ],
      discountPercentage: "5",
      taxRate: "18",
      advancePercentage: "50",
      paymentTerms: "50% advance on confirmation. Balance 10 days before the event.",
      notes: "Draft awaiting client's final approval on stage size.",
      expiryDate: addDays(today, 15),
    },
    "manual"
  );
  record("Draft to review", draft.quoteNumber, "Corporate Annual Day", "DRAFT", await quoteTotal(draft.id));

  // 4f. Cancelled confirmed booking with a retained payment (excluded from active outstanding).
  const cancelled = await createQuoteDraft(
    ownerId,
    {
      clientName: "Kavya Rao",
      clientContact: "+91 99887 76655",
      eventName: "Kavya's Engagement",
      eventDate: addDays(today, 50),
      eventVenue: "Taj Coromandel, Chennai",
      items: [
        { description: "Engagement stage and backdrop", quantity: "1", unitPrice: "38000" },
        { description: "Fresh flower arrangements", quantity: "6", unitPrice: "1500" },
      ],
      discountPercentage: "0",
      taxRate: "0",
      advancePercentage: "30",
      paymentTerms: "30% advance to confirm. Balance before the event.",
      notes: "Postponed indefinitely by the client; advance retained per terms.",
      expiryDate: addDays(today, 15),
    },
    "manual"
  );
  const cancelledPub = await publishQuote(ownerId, cancelled.id);
  const cancelledAccept = await acceptPublicQuotation(cancelledPub.publicToken, "Kavya Rao");
  if (!cancelledAccept.ok) throw new Error(`Seed accept failed: ${cancelledAccept.message}`);
  const cancelledBooking = await confirmBooking(ownerId, cancelled.id);
  if (!cancelledBooking.ok) throw new Error(`Seed confirm failed: ${cancelledBooking.message}`);
  const cancelledPay = await recordPayment(ownerId, cancelled.id, {
    amountMinor: 1_500_000,
    paymentDate: addDays(today, -5),
    paymentMethod: "BANK_TRANSFER",
    referenceNote: "Advance retained after cancellation (demo seed)",
  });
  if (!cancelledPay.ok) throw new Error(`Seed payment failed: ${cancelledPay.message}`);
  await cancelQuote(ownerId, cancelled.id);
  record(
    "Cancelled booking with retained payment",
    cancelled.quoteNumber,
    "Kavya's Engagement",
    "CANCELLED / booking CANCELLED",
    await quoteTotal(cancelled.id)
  );

  console.log("\nQuoteFlow demo workspace seeded.\n");
  console.log(`App URL:   ${appUrl}/login`);
  console.log(`Email:     ${email}`);
  console.log(`Password:  ${password}`);
  console.log(`Business:  ${businessName} (${fullName})\n`);
  for (const row of summary) {
    console.log(`- ${row.label}: ${row.quoteNumber} | ${row.event} | ${row.status} | ${row.total}`);
    if (row.link) console.log(`  Public link: ${row.link}`);
  }
  console.log("\nOpen /dashboard after signing in. Integrations -> Generate MCP key for a fresh Claude key.");
}

main().catch((error) => {
  console.error("SEED FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
