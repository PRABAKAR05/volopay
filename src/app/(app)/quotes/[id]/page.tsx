import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Info,
  Link2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  cancelBookingAction,
  cancelQuoteAction,
  confirmBookingAction,
  revokeQuoteAction,
} from "@/app/(app)/quotes/actions";
import { ButtonLink } from "@/components/button-link";
import { ConfirmSubmitButton, CopyButton, FormAlert } from "@/components/form-controls";
import { BookingStatusBadge, QuoteStatusBadge, SourceBadge } from "@/components/mark-badges";
import { PaymentsPanel } from "@/components/payments-panel";
import { QuoteDocument, type QuoteDocumentData } from "@/components/quote-document";
import { QuoteEditorForm, type QuoteEditorInitialValues } from "@/components/quote-editor-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireProfile } from "@/lib/auth";
import { formatDate, formatDateTimeIndia, indiaToday } from "@/lib/dates";
import { getAppUrl } from "@/lib/env";
import { formatINR, formatQuantity, minorToRupeesInput } from "@/lib/money";
import { NOTICE_MESSAGES, parseNoticeParams } from "@/lib/notices";
import { expireOwnerQuotations } from "@/lib/quotes";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  BookingRow,
  PaymentRow,
  QuotationItemRow,
  QuotationRow,
  QuotationWithRelations,
} from "@/lib/types";

export const metadata: Metadata = { title: "Quotation" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ConflictBooking = {
  id: string;
  event_name: string;
  event_date: string;
  quotation_id: string;
};

function buildDocData(quote: QuotationRow, items: QuotationItemRow[]): QuoteDocumentData {
  const snapshot = quote.published_snapshot;
  if (snapshot) {
    return {
      quote_number: snapshot.quote_number,
      client_name: snapshot.client_name,
      client_contact: snapshot.client_contact,
      event_name: snapshot.event_name,
      event_date: snapshot.event_date,
      event_venue: snapshot.event_venue,
      items: snapshot.items,
      discount_percentage: snapshot.discount_percentage,
      tax_rate: snapshot.tax_rate,
      advance_percentage: snapshot.advance_percentage,
      subtotal_minor: snapshot.subtotal_minor,
      discount_amount_minor: snapshot.discount_amount_minor,
      taxable_amount_minor: snapshot.taxable_amount_minor,
      tax_amount_minor: snapshot.tax_amount_minor,
      grand_total_minor: snapshot.grand_total_minor,
      required_advance_minor: snapshot.required_advance_minor,
      payment_terms: snapshot.payment_terms,
      notes: snapshot.notes,
      expiry_date: snapshot.expiry_date,
    };
  }
  return {
    quote_number: quote.quote_number,
    client_name: quote.client_name,
    client_contact: quote.client_contact,
    event_name: quote.event_name,
    event_date: quote.event_date,
    event_venue: quote.event_venue,
    items: items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price_minor: item.unit_price_minor,
    })),
    discount_percentage: quote.discount_percentage,
    tax_rate: quote.tax_rate,
    advance_percentage: quote.advance_percentage,
    subtotal_minor: quote.subtotal_minor,
    discount_amount_minor: quote.discount_amount_minor,
    taxable_amount_minor: quote.taxable_amount_minor,
    tax_amount_minor: quote.tax_amount_minor,
    grand_total_minor: quote.grand_total_minor,
    required_advance_minor: quote.required_advance_minor,
    payment_terms: quote.payment_terms,
    notes: quote.notes,
    expiry_date: quote.expiry_date,
  };
}

function ShareCard({ quote }: { quote: QuotationRow }) {
  const publicUrl = `${getAppUrl()}/q/${quote.public_token}`;
  return (
    <Card className="gap-0 overflow-hidden rounded-2xl border-blue-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
      <CardHeader className="border-b border-blue-100 bg-blue-50/60 px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Link2 className="size-4" />
          </span>
          <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
            Share with your customer
          </CardTitle>
        </div>
        <p className="mt-1.5 text-xs leading-5 text-slate-600">
          This quotation is published and locked. The customer can review it and accept through this secure link.
        </p>
      </CardHeader>
      <CardContent className="p-5">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Public customer link</p>
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1.5 pl-3">
          <span
            className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-600"
            data-testid="public-link"
            title={publicUrl}
          >
            {publicUrl}
          </span>
          <CopyButton
            value={publicUrl}
            size="sm"
            label="Copy link"
            copiedLabel="Copied"
            className="h-8 shrink-0 rounded-lg bg-white px-2.5 text-xs"
          />
        </div>

        <ButtonLink
          href={publicUrl}
          target="_blank"
          rel="noreferrer"
          variant="outline"
          className="mt-2.5 h-10 w-full rounded-xl bg-white"
        >
          <ExternalLink className="size-4" />
          Open customer page
        </ButtonLink>

        <div className="mt-4 space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Published</span>
            <span className="font-medium text-slate-800">{formatDateTimeIndia(quote.published_at)} IST</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-slate-500">Acceptance deadline</span>
            <span className="font-medium text-slate-800">{formatDate(quote.expiry_date, "long")}</span>
          </div>
        </div>

        <p className="mt-3 text-[11.5px] leading-5 text-slate-500">
          Need to change prices or services? Revoke the link first. The quotation returns to draft, this link stops
          working immediately, and publishing again creates a new link.
        </p>

        <form action={revokeQuoteAction} className="mt-4">
          <input type="hidden" name="quotationId" value={quote.id} />
          <input type="hidden" name="returnTo" value={`/quotes/${quote.id}`} />
          <ConfirmSubmitButton
            variant="outline"
            confirmMessage="Revoke this customer link and return the quotation to draft? The current link will stop working immediately. You will get a new link when you publish again."
            className="h-10 w-full rounded-xl border-slate-300 bg-white"
          >
            <RotateCcw className="size-4" />
            Revoke link &amp; edit
          </ConfirmSubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}

function BookingCard({
  quote,
  booking,
  conflictingBooking,
  today,
}: {
  quote: QuotationRow;
  booking: BookingRow | null;
  conflictingBooking: ConflictBooking | null;
  today: string;
}) {
  const confirmed = booking?.status === "CONFIRMED";
  const previousCancelled = booking?.status === "CANCELLED";
  const past = quote.event_date < today;

  return (
    <Card
      className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]"
      data-testid="booking-card"
    >
      <CardHeader className="border-b border-slate-100 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`flex size-7 items-center justify-center rounded-lg ${
                confirmed ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
              }`}
            >
              <CalendarCheck2 className="size-4" />
            </span>
            <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">Booking</CardTitle>
          </div>
          {booking ? <BookingStatusBadge status={booking.status} /> : null}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">One confirmed event per calendar date.</p>
      </CardHeader>
      <CardContent className="p-5">
        {confirmed && booking ? (
          <>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3.5">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="size-4" />
                Booking confirmed
              </p>
              <p className="mt-1.5 text-[13px] leading-5 text-emerald-800">
                <span className="font-medium">{formatDate(booking.event_date, "long")}</span> is reserved for this event.
                No other booking can be confirmed for this business on the same date.
              </p>
              <p className="mt-2 text-[11.5px] text-emerald-700/80">
                Confirmed {formatDateTimeIndia(booking.confirmed_at)} IST
              </p>
            </div>

            <p className="mt-3 text-xs leading-5 text-slate-600">
              Cancelling this booking frees the date immediately. The quotation stays accepted and payment records are
              preserved.
            </p>
            <div className="mt-3 flex gap-2">
              <ButtonLink href="/bookings" variant="outline" size="sm" className="h-9 flex-1 rounded-lg bg-white">
                View bookings
              </ButtonLink>
              <form action={cancelBookingAction} className="flex-1">
                <input type="hidden" name="bookingId" value={booking.id} />
                <input type="hidden" name="returnTo" value={`/quotes/${quote.id}`} />
                <ConfirmSubmitButton
                  variant="outline"
                  size="sm"
                  confirmMessage={`Cancel the confirmed booking for ${quote.event_name} on ${formatDate(quote.event_date, "long")}? The date will become available again for this business.`}
                  className="h-9 w-full rounded-lg border-rose-200 bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                >
                  <CalendarX2 className="size-3.5" />
                  Cancel booking
                </ConfirmSubmitButton>
              </form>
            </div>
          </>
        ) : (
          <>
            {previousCancelled && booking ? (
              <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-5 text-slate-600">
                The previous booking was cancelled on {formatDateTimeIndia(booking.cancelled_at)} IST. The date is no
                longer reserved by this quotation.
              </div>
            ) : null}

            {past ? (
              <FormAlert tone="warning">
                The event date <span className="font-medium">{formatDate(quote.event_date, "long")}</span> has already
                passed, so this quotation cannot be confirmed as an upcoming booking.
              </FormAlert>
            ) : conflictingBooking ? (
              <>
                <FormAlert tone="warning">
                  <span className="font-semibold">Date unavailable.</span> Another confirmed booking
                  {conflictingBooking.event_name ? ` (“${conflictingBooking.event_name}”)` : ""} already exists on{" "}
                  {formatDate(quote.event_date, "long")}. Under the one-event-per-date rule, only one confirmed booking
                  is allowed per date.
                </FormAlert>
                <Button type="button" disabled className="mt-3 h-10 w-full rounded-xl">
                  <CalendarClock className="size-4" />
                  Confirm booking
                </Button>
                <p className="mt-2.5 text-[11.5px] leading-5 text-slate-500">
                  Cancel the existing confirmed booking from the Bookings page to free this date, or keep this quote
                  unconfirmed.
                </p>
              </>
            ) : (
              <>
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-sky-900">
                    <CheckCircle2 className="size-4" />
                    Date available
                  </p>
                  <p className="mt-1.5 text-[13px] leading-5 text-sky-800">
                    No confirmed booking exists on {formatDate(quote.event_date, "long")}. Customer acceptance alone does
                    not reserve the date.
                  </p>
                </div>
                <form action={confirmBookingAction} className="mt-3">
                  <input type="hidden" name="quotationId" value={quote.id} />
                  <input type="hidden" name="returnTo" value={`/quotes/${quote.id}`} />
                  <ConfirmSubmitButton
                    confirmMessage={`Confirm this booking for ${quote.event_name} on ${formatDate(quote.event_date, "long")}? This reserves the date immediately.`}
                    className="h-10 w-full rounded-xl shadow-[0_8px_20px_-10px_rgba(37,99,235,0.9)]"
                    data-testid="confirm-booking-button"
                  >
                    <CalendarCheck2 className="size-4" />
                    Confirm booking
                  </ConfirmSubmitButton>
                </form>
                <p className="mt-2.5 text-[11.5px] leading-5 text-slate-500">
                  Confirmation reserves the date immediately. If another request confirms the same date at the same
                  time, PostgreSQL rejects the duplicate.
                </p>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function CancelQuoteCard({ quote, payments }: { quote: QuotationRow; payments: PaymentRow[] }) {
  const accepted = quote.status === "ACCEPTED";
  return (
    <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
      <CardContent className="p-5">
        <p className="text-sm font-semibold text-slate-900">Cancel this quotation</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {accepted
            ? "If a booking is confirmed, cancelling the quotation also cancels that booking. Recorded payments are preserved and are not refunded automatically."
            : "The customer link will stop accepting. This cannot be undone."}
        </p>
        <form action={cancelQuoteAction} className="mt-3">
          <input type="hidden" name="quotationId" value={quote.id} />
          <input type="hidden" name="returnTo" value={`/quotes/${quote.id}`} />
          <ConfirmSubmitButton
            variant="outline"
            confirmMessage={
              accepted
                ? payments.length > 0
                  ? "Cancel this accepted quotation? Any confirmed booking is cancelled in the same transaction. Recorded payments are preserved, not refunded. This cannot be undone."
                  : "Cancel this accepted quotation? Any confirmed booking is cancelled in the same transaction. This cannot be undone."
                : "Cancel this quotation? The customer will no longer be able to accept it. This cannot be undone."
            }
            className="h-9 w-full rounded-lg border-rose-200 bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800"
          >
            <XCircle className="size-4" />
            Cancel quotation
          </ConfirmSubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}

export default async function QuoteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const { profile } = await requireProfile();
  await expireOwnerQuotations(profile.id).catch(() => 0);

  const supabase = await createSupabaseServerClient();
  const { data: quoteData, error: quoteError } = await supabase
    .from("quotations")
    // bookings and payments each have a direct FK plus a composite (quotation_id, owner_id) FK,
    // so PostgREST needs explicit relationship names to avoid ambiguous embeds (PGRST201).
    .select(
      "*, quotation_items(*), bookings!bookings_quotation_id_fkey(*), payments!payments_quotation_id_fkey(*)"
    )
    .eq("id", id)
    .maybeSingle();

  if (quoteError) {
    console.error("[quote detail] failed to load quotation:", quoteError.message);
    notFound();
  }
  if (!quoteData) notFound();
  const quote = quoteData as unknown as QuotationWithRelations;
  const items = [...(quote.quotation_items ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
  );
  const payments = [...(quote.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // bookings.quotation_id is UNIQUE, so PostgREST embeds it as one object rather than an array.
  const booking = Array.isArray(quote.bookings) ? quote.bookings[0] ?? null : quote.bookings ?? null;
  const today = indiaToday();

  let conflictingBooking: ConflictBooking | null = null;
  if (quote.status === "ACCEPTED" && booking?.status !== "CONFIRMED" && quote.event_date >= today) {
    const { data: conflictData } = await supabase
      .from("bookings")
      .select("id, event_name, event_date, quotation_id")
      .eq("status", "CONFIRMED")
      .eq("event_date", quote.event_date)
      .neq("quotation_id", quote.id)
      .limit(1)
      .maybeSingle();
    conflictingBooking = (conflictData as ConflictBooking | null) ?? null;
  }

  const query = await searchParams;
  const { notice: parsedNotice, error: parsedError } = parseNoticeParams(query);
  let notice = parsedNotice;
  if (query.published === "1") notice = NOTICE_MESSAGES.published;
  else if (query.created === "1") notice = NOTICE_MESSAGES.created;
  else if (query.saved === "1") notice = NOTICE_MESSAGES.saved;
  const errorMessage = parsedError;

  const docData = buildDocData(quote, items);
  const paidMinor = payments.reduce((sum, payment) => sum + payment.amount_minor, 0);
  const editorInitialValues: QuoteEditorInitialValues = {
    clientName: quote.client_name,
    clientContact: quote.client_contact ?? "",
    eventName: quote.event_name,
    eventDate: quote.event_date,
    eventVenue: quote.event_venue,
    items:
      items.length > 0
        ? items.map((item) => ({
            description: item.description,
            quantity: formatQuantity(item.quantity),
            unitPrice: minorToRupeesInput(item.unit_price_minor),
          }))
        : [{ description: "", quantity: "1", unitPrice: "" }],
    discountPercentage: formatQuantity(String(quote.discount_percentage)),
    taxRate: formatQuantity(String(quote.tax_rate)),
    advancePercentage: formatQuantity(String(quote.advance_percentage)),
    paymentTerms: quote.payment_terms,
    notes: quote.notes ?? "",
    expiryDate: quote.expiry_date,
  };

  const isDraft = quote.status === "DRAFT";

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/dashboard"
          className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="size-3.5" />
          Back to dashboard
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-600">
                {quote.quote_number}
              </span>
              <QuoteStatusBadge status={quote.status} />
              {booking ? <BookingStatusBadge status={booking.status} /> : null}
              <SourceBadge source={quote.source} />
            </div>
            <h1 className="mt-2.5 text-balance text-2xl font-semibold tracking-[-0.035em] text-slate-950 sm:text-[30px] sm:leading-tight">
              {quote.event_name}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              {quote.client_name} · {formatDate(quote.event_date, "long")} · {quote.event_venue}
            </p>
          </div>

          {isDraft ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
              <Clock3 className="size-3.5" />
              Editing draft · totals recalculate on save
            </span>
          ) : (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">
                Total <span className="ml-1 text-sm font-semibold text-slate-900 tabular-nums">{formatINR(quote.grand_total_minor)}</span>
              </span>
            </div>
          )}
        </div>
      </div>

      {notice ? (
        <FormAlert tone={notice.tone}>{notice.message}</FormAlert>
      ) : null}
      {errorMessage ? <FormAlert tone="error">{errorMessage}</FormAlert> : null}

      {isDraft ? (
        <>
          {quote.source === "claude_mcp" ? (
            <div className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3.5 text-sm text-violet-900">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white">
                <Sparkles className="size-3.5" />
              </span>
              <div>
                <p className="font-semibold">This draft was created through MCP.</p>
                <p className="mt-0.5 text-[12.5px] leading-5 text-violet-800">
                  QuoteFlow validated the inputs and calculated the totals. Review the services, event details and
                  payment terms, make any changes you need, then publish when ready.
                </p>
              </div>
            </div>
          ) : null}

          <QuoteEditorForm mode="edit" quotationId={quote.id} initialValues={editorInitialValues} today={today} />
        </>
      ) : (
        <>
          {quote.status === "ACCEPTED" ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-4 text-sky-900 sm:flex-row sm:items-start">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
                <CheckCircle2 className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  Accepted by {quote.accepted_by_name ?? "customer"} on {formatDateTimeIndia(quote.accepted_at)} IST
                </p>
                <p className="mt-1 text-[12.5px] leading-5 text-sky-800">
                  The customer accepted the published snapshot exactly as it was shared. Accepted quotations are
                  read-only. Acceptance is recorded customer consent, not a legally certified digital signature.
                </p>
              </div>
            </div>
          ) : null}

          {quote.status === "EXPIRED" ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-900">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                <Clock3 className="size-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">This quotation expired on {formatDate(quote.expiry_date, "long")}</p>
                <p className="mt-1 text-[12.5px] leading-5 text-amber-800">
                  Expired quotations are read-only and can no longer be accepted. The customer link shows the expired
                  status. Create a new quotation if the customer still wants to proceed.
                </p>
              </div>
            </div>
          ) : null}

          {quote.status === "CANCELLED" ? (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 text-rose-900">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                <XCircle className="size-5" />
              </span>
              <div>
                <p className="text-sm font-semibold">
                  Quotation cancelled{quote.cancelled_at ? ` on ${formatDateTimeIndia(quote.cancelled_at)} IST` : ""}
                </p>
                <p className="mt-1 text-[12.5px] leading-5 text-rose-800">
                  This quotation can no longer be accepted or confirmed. Any linked booking was cancelled in the same
                  transaction. Payment records are kept below for your accounts and are not part of active outstanding
                  balances.
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_356px]">
            <div>
              <QuoteDocument data={docData} />
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-[11.5px] text-slate-500">
                <span>Created {formatDateTimeIndia(quote.created_at)} IST</span>
                <span>Source: {quote.source === "claude_mcp" ? "MCP integration" : "Manual entry"}</span>
                {quote.published_at ? <span>Published {formatDateTimeIndia(quote.published_at)} IST</span> : null}
                {quote.status === "CANCELLED" && paidMinor > 0 ? (
                  <span className="font-medium text-rose-700">Payments retained: {formatINR(paidMinor)}</span>
                ) : null}
              </div>
            </div>

            <aside className="space-y-4">
              {quote.status === "PUBLISHED" ? (
                <>
                  <ShareCard quote={quote} />
                  <CancelQuoteCard quote={quote} payments={payments} />
                </>
              ) : null}

              {quote.status === "ACCEPTED" ? (
                <>
                  <BookingCard quote={quote} booking={booking} conflictingBooking={conflictingBooking} today={today} />
                  <PaymentsPanel
                    quote={{
                      id: quote.id,
                      status: quote.status,
                      grand_total_minor: quote.grand_total_minor,
                      required_advance_minor: quote.required_advance_minor,
                      advance_percentage: quote.advance_percentage,
                    }}
                    payments={payments}
                    today={today}
                  />
                  <CancelQuoteCard quote={quote} payments={payments} />
                </>
              ) : null}

              {quote.status === "CANCELLED" ? (
                <PaymentsPanel
                  quote={{
                    id: quote.id,
                    status: quote.status,
                    grand_total_minor: quote.grand_total_minor,
                    required_advance_minor: quote.required_advance_minor,
                    advance_percentage: quote.advance_percentage,
                  }}
                  payments={payments}
                  today={today}
                />
              ) : null}

              {quote.status === "EXPIRED" ? (
                <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
                  <CardContent className="p-5">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                      <Info className="size-4.5" />
                    </span>
                    <p className="mt-3 text-sm font-semibold text-slate-900">No further action available</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Expired quotations cannot be revived, edited or accepted. Payments cannot be recorded.
                    </p>
                    <ButtonLink href="/dashboard" variant="outline" className="mt-4 h-10 w-full rounded-xl bg-white">
                      Back to dashboard
                    </ButtonLink>
                  </CardContent>
                </Card>
              ) : null}

              {quote.status === "PUBLISHED" ? (
                <div className="rounded-xl border border-slate-200 bg-white/60 px-3.5 py-3 text-[11.5px] leading-5 text-slate-500">
                  <ShieldAlert className="mr-1.5 inline size-3.5 -translate-y-px text-slate-400" />
                  Published quotes are snapshots. The customer will accept exactly the services, prices and terms shown
                  here. Payments can be recorded once the customer accepts.
                </div>
              ) : null}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
