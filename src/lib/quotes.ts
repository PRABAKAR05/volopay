import { addDays, indiaToday, isValidDateString } from "@/lib/dates";
import { computeQuoteTotals, formatINR, parseRupeesToPaise } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  BookingRow,
  PaymentMethod,
  PaymentRow,
  PublicQuotationResult,
  QuotationRow,
  QuotationStatus,
} from "@/lib/types";
import {
  DEFAULT_PAYMENT_TERMS,
  DEFAULT_VALIDITY_DAYS,
  paymentTermsField,
  type QuoteFormValues,
} from "@/lib/validation";

export class QuoteFlowError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? friendlyMessage(code));
    this.name = "QuoteFlowError";
    this.code = code;
  }
}

const FRIENDLY_MESSAGES: Record<string, string> = {
  QUOTATION_NOT_FOUND: "Quotation not found.",
  OWNER_NOT_FOUND: "Business profile not found. Please sign in again.",
  QUOTATION_LOCKED: "This quotation is no longer editable. Revoke the published link to make changes.",
  ONLY_DRAFTS_CAN_BE_PUBLISHED: "Only draft quotations can be published.",
  ONLY_PUBLISHED_QUOTATIONS_CAN_BE_REVOKED: "Only published quotations can be returned to draft.",
  QUOTATION_HAS_NO_ITEMS: "Add at least one service item before publishing.",
  QUOTATION_CANNOT_BE_CANCELLED: "This quotation can no longer be cancelled.",
  INVALID_STATUS_TRANSITION: "That status change is not allowed.",
  ACCEPTED_QUOTATION_READ_ONLY: "Accepted quotations are read-only.",
  QUOTATION_READ_ONLY: "This quotation is read-only.",
  QUOTATION_SNAPSHOT_IMMUTABLE: "A published quotation snapshot cannot be changed.",
  QUOTATION_STATE_INVALID: "The quotation state is invalid.",
  PAYMENT_NOT_ALLOWED: "Payments can only be recorded against accepted quotations.",
  INVALID_AMOUNT: "Enter a payment amount greater than zero.",
  INVALID_METHOD: "Choose a valid payment method.",
  INVALID_DATE: "Choose a valid payment date.",
  REFERENCE_TOO_LONG: "Keep the reference note under 300 characters.",
  PAYMENT_EXCEEDS_OUTSTANDING: "Payment exceeds the outstanding balance.",
  ITEMS_REQUIRED: "Add at least one service item.",
  OWNER_REQUIRED: "An authenticated business is required.",
  INVALID_EVENT_DATE: "Event date cannot be in the past (Asia/Kolkata).",
  INVALID_EXPIRY_DATE: "Expiry date cannot be in the past (Asia/Kolkata).",
  INVALID_PAYMENT_TERMS: "Add payment terms under 2,000 characters.",
  QUOTATION_EXPIRED_CANNOT_PUBLISH: "This draft has expired. Update its expiry date before publishing.",
  EVENT_DATE_PASSED: "The event date has already passed.",
  DATE_CONFLICT: "Another confirmed booking already exists on this event date.",
  QUOTATION_PUBLISH_FIELDS_MISSING: "The quotation could not be published because required fields are missing.",
  QUOTATION_SNAPSHOT_MISSING: "This quotation has no published snapshot.",
};

export function friendlyMessage(code: string): string {
  return FRIENDLY_MESSAGES[code] ?? "Something went wrong. Please try again.";
}

function errorCodeFromMessage(message: string): string {
  const known = Object.keys(FRIENDLY_MESSAGES).find((code) => message.includes(code));
  if (known) return known;
  if (message.includes("INVALID_STATUS_TRANSITION")) return "INVALID_STATUS_TRANSITION";
  if (message.includes("duplicate key") || message.includes("unique constraint")) return "CONFLICT";
  return "UNKNOWN";
}

async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc(fn, args);
  if (error) {
    throw new QuoteFlowError(errorCodeFromMessage(error.message), undefined);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Draft payload construction
// ---------------------------------------------------------------------------

export type QuoteDraftInput = {
  clientName: string;
  clientContact?: string | null;
  eventName: string;
  eventDate: string;
  eventVenue: string;
  items: Array<{ description: string; quantity: string | number; unitPrice: string | number }>;
  discountPercentage: string | number;
  taxRate: string | number;
  advancePercentage: string | number;
  paymentTerms: string;
  notes?: string | null;
  expiryDate: string;
};

export type QuoteRpcPayload = {
  client_name: string;
  client_contact: string | null;
  event_name: string;
  event_date: string;
  event_venue: string;
  discount_percentage: string;
  tax_rate: string;
  advance_percentage: string;
  subtotal_minor: number;
  discount_amount_minor: number;
  taxable_amount_minor: number;
  tax_amount_minor: number;
  grand_total_minor: number;
  required_advance_minor: number;
  payment_terms: string;
  notes: string | null;
  expiry_date: string;
  source: "manual" | "claude_mcp";
  items: Array<{ description: string; quantity: string; unit_price_minor: number }>;
};

export function buildQuotePayload(
  input: QuoteDraftInput,
  source: "manual" | "claude_mcp" = "manual"
): QuoteRpcPayload {
  const totals = computeQuoteTotals({
    items: input.items,
    discountPercentage: input.discountPercentage,
    taxRate: input.taxRate,
    advancePercentage: input.advancePercentage,
  });

  const paymentTerms = paymentTermsField.safeParse(input.paymentTerms);
  if (!paymentTerms.success) {
    throw new QuoteFlowError("INVALID_PAYMENT_TERMS", "Add payment terms under 2,000 characters.");
  }
  if (!isValidDateString(input.eventDate)) throw new QuoteFlowError("INVALID_EVENT_DATE", "Choose a valid event date.");
  if (!isValidDateString(input.expiryDate)) throw new QuoteFlowError("INVALID_EXPIRY_DATE", "Choose a valid expiry date.");

  return {
    client_name: input.clientName.trim(),
    client_contact: input.clientContact?.trim() || null,
    event_name: input.eventName.trim(),
    event_date: input.eventDate,
    event_venue: input.eventVenue.trim(),
    discount_percentage: totals.discountPercentage,
    tax_rate: totals.taxRate,
    advance_percentage: totals.advancePercentage,
    subtotal_minor: totals.subtotalMinor,
    discount_amount_minor: totals.discountAmountMinor,
    taxable_amount_minor: totals.taxableAmountMinor,
    tax_amount_minor: totals.taxAmountMinor,
    grand_total_minor: totals.grandTotalMinor,
    required_advance_minor: totals.requiredAdvanceMinor,
    payment_terms: paymentTerms.data,
    notes: input.notes?.trim() || null,
    expiry_date: input.expiryDate,
    source,
    items: totals.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price_minor: item.unitPriceMinor,
    })),
  };
}

export function formValuesToDraftInput(values: QuoteFormValues): QuoteDraftInput {
  return {
    clientName: values.clientName,
    clientContact: values.clientContact ?? null,
    eventName: values.eventName,
    eventDate: values.eventDate,
    eventVenue: values.eventVenue,
    items: values.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
    discountPercentage: values.discountPercentage,
    taxRate: values.taxRate,
    advancePercentage: values.advancePercentage,
    paymentTerms: values.paymentTerms,
    notes: values.notes ?? null,
    expiryDate: values.expiryDate,
  };
}

// ---------------------------------------------------------------------------
// Owner mutations (always called after server-side auth; ownerId comes from session)
// ---------------------------------------------------------------------------

export async function createQuoteDraft(
  ownerId: string,
  input: QuoteDraftInput,
  source: "manual" | "claude_mcp" = "manual"
): Promise<{ id: string; quoteNumber: string }> {
  const payload = buildQuotePayload(input, source);
  const result = await callRpc<{ id: string; quote_number: string }>("create_quotation_for_owner", {
    p_owner_id: ownerId,
    p_payload: payload,
  });
  return { id: result.id, quoteNumber: result.quote_number };
}

export async function updateQuoteDraft(ownerId: string, quotationId: string, input: QuoteDraftInput): Promise<void> {
  if (input.expiryDate < indiaToday()) {
    throw new QuoteFlowError("INVALID_EXPIRY_DATE", "Expiry date cannot be in the past.");
  }
  const payload = buildQuotePayload(input, "manual");
  await callRpc<{ id: string }>("update_quotation_draft", {
    p_owner_id: ownerId,
    p_quotation_id: quotationId,
    p_payload: payload,
  });
}

export async function publishQuote(ownerId: string, quotationId: string): Promise<{ publicToken: string; quoteNumber: string }> {
  const result = await callRpc<{ id: string; quote_number: string; public_token: string }>("publish_quotation", {
    p_owner_id: ownerId,
    p_quotation_id: quotationId,
  });
  return { publicToken: result.public_token, quoteNumber: result.quote_number };
}

export async function revokePublishedQuote(ownerId: string, quotationId: string): Promise<void> {
  await callRpc("revoke_published_quotation", { p_owner_id: ownerId, p_quotation_id: quotationId });
}

export async function cancelQuote(ownerId: string, quotationId: string): Promise<void> {
  await callRpc("cancel_quotation", { p_owner_id: ownerId, p_quotation_id: quotationId });
}

export type ConfirmBookingResult =
  | { ok: true; alreadyConfirmed: boolean; bookingId: string; eventDate: string }
  | {
      ok: false;
      error: "NOT_FOUND" | "QUOTATION_NOT_ACCEPTED" | "DATE_CONFLICT" | "EVENT_DATE_PASSED";
      message: string;
    };

export async function confirmBooking(ownerId: string, quotationId: string): Promise<ConfirmBookingResult> {
  const raw = await callRpc<{
    ok: boolean;
    already_confirmed?: boolean;
    booking_id?: string;
    event_date?: string;
    error?: "NOT_FOUND" | "QUOTATION_NOT_ACCEPTED" | "DATE_CONFLICT" | "EVENT_DATE_PASSED";
    message?: string;
  }>("confirm_booking", { p_owner_id: ownerId, p_quotation_id: quotationId });

  if (!raw.ok) {
    const code = raw.error ?? "NOT_FOUND";
    const messages: Record<string, string> = {
      NOT_FOUND: "Quotation not found.",
      QUOTATION_NOT_ACCEPTED: "Only accepted quotations can be confirmed as bookings.",
      DATE_CONFLICT:
        "Another confirmed booking already exists on this event date. Cancel that booking first or choose a different date.",
      EVENT_DATE_PASSED: "The event date has already passed and cannot be confirmed as an upcoming booking.",
    };
    return { ok: false, error: code, message: raw.message ?? messages[code] ?? "Could not confirm booking." };
  }

  return {
    ok: true,
    alreadyConfirmed: Boolean(raw.already_confirmed),
    bookingId: raw.booking_id as string,
    eventDate: raw.event_date as string,
  };
}

export async function cancelBooking(ownerId: string, bookingId: string): Promise<{ ok: boolean; error?: string }> {
  const raw = await callRpc<{ ok: boolean; error?: string }>("cancel_booking", {
    p_owner_id: ownerId,
    p_booking_id: bookingId,
  });
  return { ok: Boolean(raw.ok), error: raw.error };
}

export type RecordPaymentResult =
  | { ok: true; paymentId: string; recordedPaymentsMinor: number; outstandingMinor: number }
  | { ok: false; error: string; message: string; outstandingMinor?: number };

export async function recordPayment(
  ownerId: string,
  quotationId: string,
  input: { amountMinor: number; paymentDate: string; paymentMethod: PaymentMethod; referenceNote?: string | null }
): Promise<RecordPaymentResult> {
  const raw = await callRpc<{
    ok: boolean;
    payment_id?: string;
    recorded_payments_minor?: number;
    outstanding_minor?: number;
    error?: string;
    message?: string;
  }>("record_payment", {
    p_owner_id: ownerId,
    p_quotation_id: quotationId,
    p_amount_minor: input.amountMinor,
    p_payment_date: input.paymentDate,
    p_payment_method: input.paymentMethod,
    p_reference_note: input.referenceNote?.trim() || null,
  });

  if (!raw.ok) {
    const code = raw.error ?? "UNKNOWN";
    return {
      ok: false,
      error: code,
      message: raw.message ?? friendlyMessage(code),
      outstandingMinor: raw.outstanding_minor,
    };
  }
  return {
    ok: true,
    paymentId: raw.payment_id as string,
    recordedPaymentsMinor: raw.recorded_payments_minor as number,
    outstandingMinor: raw.outstanding_minor as number,
  };
}

export async function expireOwnerQuotations(ownerId: string): Promise<number> {
  return callRpc<number>("expire_owner_quotations", { p_owner_id: ownerId });
}

// ---------------------------------------------------------------------------
// Public portal (token is the capability; RPC returns only customer-safe data)
// ---------------------------------------------------------------------------

const PUBLIC_TOKEN_RE = /^[0-9a-f]{64}$/;

export async function getPublicQuotation(token: string): Promise<PublicQuotationResult> {
  if (!PUBLIC_TOKEN_RE.test(token)) return { found: false };
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("get_public_quotation", { p_token: token });
  if (error) throw new Error(`Could not load public quotation: ${error.message}`);
  return data as PublicQuotationResult;
}

export type PublicAcceptanceResult =
  | { ok: true; acceptedAt: string; acceptedByName: string }
  | { ok: false; error: string; message: string };

const ACCEPTANCE_MESSAGES: Record<string, string> = {
  NOT_FOUND: "This quotation link is invalid or has been revoked.",
  INVALID_NAME: "Enter your full name to accept the quotation.",
  ALREADY_ACCEPTED: "This quotation has already been accepted.",
  QUOTATION_EXPIRED: "This quotation has expired and can no longer be accepted.",
  QUOTATION_CANCELLED: "This quotation has been cancelled and can no longer be accepted.",
};

export async function acceptPublicQuotation(token: string, customerName: string): Promise<PublicAcceptanceResult> {
  if (!PUBLIC_TOKEN_RE.test(token)) {
    return { ok: false, error: "NOT_FOUND", message: ACCEPTANCE_MESSAGES.NOT_FOUND };
  }
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("accept_quotation_public", {
    p_token: token,
    p_customer_name: customerName,
  });
  if (error) throw new Error(`Could not accept quotation: ${error.message}`);
  const result = data as { ok: boolean; error?: string; accepted_at?: string; accepted_by_name?: string };
  if (!result.ok) {
    const code = result.error ?? "NOT_FOUND";
    return { ok: false, error: code, message: ACCEPTANCE_MESSAGES[code] ?? "Could not accept this quotation." };
  }
  return { ok: true, acceptedAt: result.accepted_at as string, acceptedByName: result.accepted_by_name as string };
}

// ---------------------------------------------------------------------------
// MCP-backed operations (owner resolved from the hashed bearer token only)
// ---------------------------------------------------------------------------

export type AvailabilityResult = {
  available: boolean;
  event_date: string;
  explanation: string;
};

export async function checkAvailability(ownerId: string, eventDate: string): Promise<AvailabilityResult> {
  if (!isValidDateString(eventDate)) {
    throw new QuoteFlowError("INVALID_DATE", "event_date must be a real calendar date in YYYY-MM-DD format.");
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("bookings")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("event_date", eventDate)
    .eq("status", "CONFIRMED")
    .limit(1);
  if (error) throw new Error(`Availability lookup failed: ${error.message}`);

  if (data && data.length > 0) {
    return {
      available: false,
      event_date: eventDate,
      explanation: `A confirmed booking already exists on ${eventDate}. Under the one-event-per-date rule, this date is unavailable. You can still create a draft quotation for another date, or the business owner can cancel the existing confirmed booking first.`,
    };
  }
  return {
    available: true,
    event_date: eventDate,
    explanation: `No confirmed booking exists on ${eventDate}. The date is currently available. Draft and published quotations do not reserve a date, and only the business owner can confirm a booking after the customer accepts.`,
  };
}

export type McpCreateQuoteInput = {
  client_name: string;
  client_contact?: string;
  event_name: string;
  event_date: string;
  event_venue: string;
  items: Array<{ description: string; quantity: number; unit_price: number }>;
  discount_percentage?: number;
  tax_rate?: number;
  advance_percentage?: number;
  validity_days?: number;
  payment_terms?: string;
  notes?: string;
};

export type McpCreateQuoteResult = {
  quote_id: string;
  quote_number: string;
  status: "DRAFT";
  grand_total_minor: number;
  grand_total: string;
  required_advance_minor: number;
  required_advance: string;
  availability: AvailabilityResult;
  availability_warning: string | null;
  editor_url: string;
  message: string;
};

export async function createQuoteFromMcp(
  ownerId: string,
  input: McpCreateQuoteInput,
  appUrl: string
): Promise<McpCreateQuoteResult> {
  const today = indiaToday();
  if (input.event_date < today) {
    throw new QuoteFlowError("INVALID_EVENT_DATE", "event_date cannot be in the past (Asia/Kolkata).");
  }
  const validityDays = input.validity_days ?? DEFAULT_VALIDITY_DAYS;

  const payload = buildQuotePayload(
    {
      clientName: input.client_name,
      clientContact: input.client_contact ?? null,
      eventName: input.event_name,
      eventDate: input.event_date,
      eventVenue: input.event_venue,
      items: input.items.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unit_price,
      })),
      discountPercentage: input.discount_percentage ?? 0,
      taxRate: input.tax_rate ?? 0,
      advancePercentage: input.advance_percentage ?? 0,
      paymentTerms: input.payment_terms || DEFAULT_PAYMENT_TERMS,
      notes: input.notes ?? null,
      expiryDate: addDays(today, validityDays),
    },
    "claude_mcp"
  );

  // Check availability before saving; drafts never reserve the date.
  const availability = await checkAvailability(ownerId, input.event_date);

  const created = await callRpc<{ id: string; quote_number: string }>("create_quotation_for_owner", {
    p_owner_id: ownerId,
    p_payload: payload,
  });

  // Prices returned to Claude are calculated by QuoteFlow, never supplied by Claude.
  return {
    quote_id: created.id,
    quote_number: created.quote_number,
    status: "DRAFT",
    grand_total_minor: payload.grand_total_minor,
    grand_total: formatINR(payload.grand_total_minor),
    required_advance_minor: payload.required_advance_minor,
    required_advance: formatINR(payload.required_advance_minor),
    availability,
    availability_warning: availability.available
      ? null
      : `Warning: ${input.event_date} already has a confirmed booking. This draft does not reserve the date and cannot be confirmed for that date unless the existing booking is cancelled.`,
    editor_url: `${appUrl}/quotes/${created.id}`,
    message: `Draft quotation ${created.quote_number} saved in QuoteFlow. The business owner can now review, edit and publish it.`,
  };
}

export type McpQuoteStatusResult = {
  quote_id: string;
  quote_number: string;
  status: QuotationStatus;
  event_date: string;
  grand_total_minor: number;
  grand_total: string;
  required_advance_minor: number;
  required_advance: string;
  recorded_payments_minor: number;
  recorded_payments: string;
  payments_retained: boolean;
  outstanding_balance_minor: number;
  outstanding_balance: string;
  booking_status: "CONFIRMED" | "CANCELLED" | "NOT_CONFIRMED";
  accepted_at: string | null;
  accepted_by_name: string | null;
  note: string | null;
  editor_url: string;
};

export async function getQuoteStatusForMcp(ownerId: string, quoteIdOrNumber: string, appUrl: string): Promise<McpQuoteStatusResult | null> {
  // Lazily expire stale published quotes before reporting status.
  await expireOwnerQuotations(ownerId);
  const admin = createAdminClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(quoteIdOrNumber);

  let query = admin.from("quotations").select("*").eq("owner_id", ownerId);
  query = isUuid ? query.eq("id", quoteIdOrNumber) : query.eq("quote_number", quoteIdOrNumber);
  const { data: quoteData, error } = await query.maybeSingle();
  if (error) throw new Error(`Quote lookup failed: ${error.message}`);
  if (!quoteData) return null;
  const quote = quoteData as QuotationRow;

  const [{ data: paymentData, error: paymentError }, { data: bookingData, error: bookingError }] = await Promise.all([
    admin.from("payments").select("amount_minor").eq("quotation_id", quote.id).eq("owner_id", ownerId),
    admin
      .from("bookings")
      .select("status")
      .eq("quotation_id", quote.id)
      .eq("owner_id", ownerId)
      .maybeSingle(),
  ]);
  if (paymentError) throw new Error(`Payment lookup failed: ${paymentError.message}`);
  if (bookingError) throw new Error(`Booking lookup failed: ${bookingError.message}`);

  const paid = ((paymentData ?? []) as Array<{ amount_minor: number }>).reduce((sum, p) => sum + p.amount_minor, 0);
  const isAccepted = quote.status === "ACCEPTED";
  const outstanding = isAccepted ? Math.max(0, quote.grand_total_minor - paid) : 0;
  const paymentsRetained = quote.status === "CANCELLED" && paid > 0;
  const bookingStatus = ((bookingData as { status?: "CONFIRMED" | "CANCELLED" } | null)?.status ?? "NOT_CONFIRMED") as
    | "CONFIRMED"
    | "CANCELLED"
    | "NOT_CONFIRMED";
  const note =
    quote.status === "CANCELLED"
      ? paid > 0
        ? "This quotation is cancelled. Recorded payments are retained in history and are not an active outstanding balance."
        : "This quotation is cancelled and has no active outstanding balance."
      : quote.status === "ACCEPTED"
        ? null
        : "Outstanding balance is only active while the quotation is ACCEPTED. No payment can be recorded in its current status.";

  return {
    quote_id: quote.id,
    quote_number: quote.quote_number,
    status: quote.status,
    event_date: quote.event_date,
    grand_total_minor: quote.grand_total_minor,
    grand_total: formatINR(quote.grand_total_minor),
    required_advance_minor: quote.required_advance_minor,
    required_advance: formatINR(quote.required_advance_minor),
    recorded_payments_minor: paid,
    recorded_payments: formatINR(paid),
    payments_retained: paymentsRetained,
    outstanding_balance_minor: outstanding,
    outstanding_balance: formatINR(outstanding),
    booking_status: bookingStatus,
    accepted_at: quote.accepted_at,
    accepted_by_name: quote.accepted_by_name,
    note,
    editor_url: `${appUrl}/quotes/${quote.id}`,
  };
}

export async function getComparisonPaymentForTests(
  ownerId: string,
  quotationId: string
): Promise<{ payments: PaymentRow[]; booking: BookingRow | null }> {
  const admin = createAdminClient();
  const [{ data: payments }, { data: booking }] = await Promise.all([
    admin.from("payments").select("*").eq("owner_id", ownerId).eq("quotation_id", quotationId),
    admin.from("bookings").select("*").eq("owner_id", ownerId).eq("quotation_id", quotationId).maybeSingle(),
  ]);
  return { payments: (payments ?? []) as PaymentRow[], booking: (booking as BookingRow | null) ?? null };
}

export function unitPriceNumberToMinor(value: number): number {
  return parseRupeesToPaise(value, "unit_price");
}
