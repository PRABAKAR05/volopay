import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  CheckCircle2,
  Clock3,
  Info,
  ReceiptIndianRupee,
  ShieldAlert,
  WalletCards,
} from "lucide-react";
import { cancelBookingAction } from "@/app/(app)/quotes/actions";
import { ButtonLink } from "@/components/button-link";
import { DateAvailabilityChecker } from "@/components/date-availability-checker";
import { EmptyState } from "@/components/empty-state";
import { ConfirmSubmitButton, FormAlert } from "@/components/form-controls";
import { BookingStatusBadge, QuoteStatusBadge } from "@/components/mark-badges";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireProfile } from "@/lib/auth";
import { formatDate, formatDateTimeIndia, indiaToday } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { parseNoticeParams } from "@/lib/notices";
import { expireOwnerQuotations } from "@/lib/quotes";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BookingRow, PaymentRow, QuotationRow } from "@/lib/types";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile } = await requireProfile();
  await expireOwnerQuotations(profile.id).catch(() => 0);

  const supabase = await createSupabaseServerClient();
  const [bookingsResult, quotesResult, paymentsResult] = await Promise.all([
    supabase.from("bookings").select("*").order("created_at", { ascending: false }),
    supabase.from("quotations").select("*").order("created_at", { ascending: false }),
    supabase.from("payments").select("id, quotation_id, amount_minor").order("created_at", { ascending: false }),
  ]);

  if (bookingsResult.error || quotesResult.error || paymentsResult.error) {
    throw new Error("Could not load your bookings.");
  }

  const bookings = (bookingsResult.data ?? []) as BookingRow[];
  const quotations = (quotesResult.data ?? []) as QuotationRow[];
  const payments = (paymentsResult.data ?? []) as Pick<PaymentRow, "id" | "quotation_id" | "amount_minor">[];
  const today = indiaToday();

  const quoteById = new Map(quotations.map((quote) => [quote.id, quote]));
  const paidByQuote = new Map<string, number>();
  for (const payment of payments) {
    paidByQuote.set(payment.quotation_id, (paidByQuote.get(payment.quotation_id) ?? 0) + payment.amount_minor);
  }

  const activeConfirmed = bookings.filter((booking) => booking.status === "CONFIRMED");
  const confirmedByQuoteId = new Map(activeConfirmed.map((booking) => [booking.quotation_id, booking]));
  const confirmedByDate = new Map(activeConfirmed.map((booking) => [booking.event_date, booking]));

  const upcomingConfirmed = activeConfirmed
    .filter((booking) => booking.event_date >= today)
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || a.created_at.localeCompare(b.created_at));

  const awaitingConfirmation = quotations
    .filter(
      (quote) =>
        quote.status === "ACCEPTED" && !confirmedByQuoteId.has(quote.id) && quote.event_date >= today
    )
    .sort((a, b) => a.event_date.localeCompare(b.event_date));

  const cancelledWithPayments = bookings
    .filter((booking) => booking.status === "CANCELLED" && (paidByQuote.get(booking.quotation_id) ?? 0) > 0)
    .sort((a, b) => (b.cancelled_at ?? b.updated_at).localeCompare(a.cancelled_at ?? a.updated_at));

  const bookedDates = activeConfirmed
    .filter((booking) => booking.event_date >= today)
    .map((booking) => ({ event_date: booking.event_date, event_name: booking.event_name }));
  const lastCancelledByQuoteId = new Map<string, BookingRow>();
  for (const booking of bookings) {
    if (booking.status === "CANCELLED" && !lastCancelledByQuoteId.has(booking.quotation_id)) {
      lastCancelledByQuoteId.set(booking.quotation_id, booking);
    }
  }

  const query = await searchParams;
  const { notice, error } = parseNoticeParams(query);

  const confirmedBookingsTotal = upcomingConfirmed.length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Calendar control"
        title="Bookings"
        description="Only confirmed bookings reserve an event date. Drafts, published quotes and accepted quotations never block your calendar."
        actions={
          <ButtonLink href="/quotes/new" variant="outline" className="rounded-xl bg-white">
            <ReceiptIndianRupee className="size-4" />
            New quotation
          </ButtonLink>
        }
      />

      {notice ? <FormAlert tone={notice.tone}>{notice.message}</FormAlert> : null}
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card
            className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]"
            data-testid="confirmed-bookings"
          >
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4.5">
              <div>
                <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <CalendarCheck2 className="size-4" />
                  </span>
                  Upcoming confirmed events
                </CardTitle>
                <p className="mt-1.5 text-xs text-slate-500">
                  {confirmedBookingsTotal} confirmed event{confirmedBookingsTotal === 1 ? "" : "s"} from today onward
                </p>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {upcomingConfirmed.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays className="size-5" />}
                  title="No upcoming confirmed events"
                  description="When a customer accepts a quotation, confirm the booking from its quote page after checking that the date is free. Only then is the date reserved."
                  action={
                    awaitingConfirmation.length > 0 ? (
                      <ButtonLink href={`/quotes/${awaitingConfirmation[0].id}`} size="sm" className="rounded-lg">
                        Review accepted quotation
                      </ButtonLink>
                    ) : undefined
                  }
                  className="py-11"
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {upcomingConfirmed.map((booking) => {
                    const quote = quoteById.get(booking.quotation_id);
                    const paid = paidByQuote.get(booking.quotation_id) ?? 0;
                    const grand = quote?.grand_total_minor ?? 0;
                    const outstanding = Math.max(0, grand - paid);
                    const parts = formatDate(booking.event_date, "short").split(" ");
                    const advanceRequired = quote?.required_advance_minor ?? 0;
                    const advanceMet = paid >= advanceRequired;

                    return (
                      <li key={booking.id} className="p-5" data-testid={`booking-row-${booking.quotation_id}`}>
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                          <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50/70">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700/80">
                              {parts[1]}
                            </span>
                            <span className="text-xl font-semibold leading-tight tracking-[-0.03em] text-emerald-950 tabular-nums">
                              {parts[0]}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  href={`/quotes/${booking.quotation_id}`}
                                  className="block truncate text-[15px] font-semibold tracking-[-0.015em] text-slate-950 hover:text-blue-700"
                                >
                                  {booking.event_name}
                                </Link>
                                <p className="mt-1 text-[13px] text-slate-600">
                                  {quote?.client_name ?? "Customer"}
                                  {quote?.event_venue ? ` · ${quote.event_venue}` : ""}
                                </p>
                              </div>
                              <BookingStatusBadge status={booking.status} />
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2">
                                <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-slate-500">Grand total</p>
                                <p className="mt-0.5 text-[13.5px] font-semibold text-slate-900 tabular-nums">{formatINR(grand)}</p>
                              </div>
                              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2">
                                <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-slate-500">Paid</p>
                                <p className="mt-0.5 text-[13.5px] font-semibold text-slate-900 tabular-nums">{formatINR(paid)}</p>
                              </div>
                              <div className="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 sm:col-span-1">
                                <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-slate-500">Outstanding</p>
                                <p className="mt-0.5 text-[13.5px] font-semibold text-slate-950 tabular-nums">{formatINR(outstanding)}</p>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-slate-500">
                              <span>
                                {advanceRequired === 0
                                  ? "No advance required"
                                  : advanceMet
                                    ? `Required advance received (${formatINR(advanceRequired)})`
                                    : `${formatINR(advanceRequired - paid)} short of advance target ${formatINR(advanceRequired)}`}
                              </span>
                              <span>Confirmed {formatDateTimeIndia(booking.confirmed_at)} IST</span>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              <ButtonLink
                                href={`/quotes/${booking.quotation_id}`}
                                size="sm"
                                className="h-9 rounded-lg px-3.5"
                              >
                                {outstanding > 0 ? "Record payment" : "Open quotation"}
                                <ArrowUpRight className="size-3.5" />
                              </ButtonLink>
                              <ButtonLink
                                href={`/quotes/${booking.quotation_id}`}
                                variant="outline"
                                size="sm"
                                className="h-9 rounded-lg bg-white"
                              >
                                Edit / view quote
                              </ButtonLink>
                              <form action={cancelBookingAction}>
                                <input type="hidden" name="bookingId" value={booking.id} />
                                <input type="hidden" name="returnTo" value="/bookings" />
                                <ConfirmSubmitButton
                                  variant="ghost"
                                  size="sm"
                                  confirmMessage={`Cancel the confirmed booking for ${booking.event_name} on ${formatDate(booking.event_date, "long")}? The date will become available again. Payments already recorded are preserved.`}
                                  className="h-9 rounded-lg px-3 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <CalendarX2 className="size-3.5" />
                                  Cancel booking
                                </ConfirmSubmitButton>
                              </form>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card
            className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]"
            data-testid="awaiting-confirmation"
          >
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4.5">
              <div>
                <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                    <CalendarClock className="size-4" />
                  </span>
                  Accepted, awaiting booking confirmation
                </CardTitle>
                <p className="mt-1.5 text-xs text-slate-500">
                  These customers have accepted. Their dates are still open until you confirm.
                </p>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                {awaitingConfirmation.length}
              </span>
            </CardHeader>
            <CardContent className="p-0">
              {awaitingConfirmation.length === 0 ? (
                <p className="px-5 py-7 text-center text-[13px] text-slate-500">
                  Nothing is waiting for confirmation right now.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {awaitingConfirmation.map((quote) => {
                    const conflict = confirmedByDate.get(quote.event_date);
                    const cancelledBooking = lastCancelledByQuoteId.get(quote.id);
                    const paid = paidByQuote.get(quote.id) ?? 0;
                    return (
                      <li key={quote.id} className="px-5 py-4" data-testid={`awaiting-row-${quote.id}`}>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/quotes/${quote.id}`}
                                className="truncate text-sm font-semibold text-slate-950 hover:text-blue-700"
                              >
                                {quote.event_name}
                              </Link>
                              <QuoteStatusBadge status={quote.status} />
                              {cancelledBooking ? <BookingStatusBadge status="CANCELLED" /> : null}
                            </div>
                            <p className="mt-1 text-xs leading-5 text-slate-600">
                              {quote.client_name} · {formatDate(quote.event_date, "long")} · {quote.event_venue}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-slate-500">
                              Accepted by {quote.accepted_by_name ?? "customer"} on {formatDateTimeIndia(quote.accepted_at)} IST
                              {paid > 0 ? ` · ${formatINR(paid)} recorded` : ""}
                            </p>
                            <div className="mt-2.5">
                              {conflict ? (
                                <p className="inline-flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-5 text-amber-900">
                                  <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                                  <span>
                                    Date conflict: already confirmed for{" "}
                                    <span className="font-semibold">{conflict.event_name}</span>. Only one confirmed event
                                    is allowed per date.
                                  </span>
                                </p>
                              ) : cancelledBooking ? (
                                <p className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11.5px] text-slate-600">
                                  <Info className="size-3.5" />
                                  Previous booking cancelled — this date is available again.
                                </p>
                              ) : (
                                <p className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11.5px] text-sky-800">
                                  <CheckCircle2 className="size-3.5" />
                                  Date is open. Confirm from the quotation page.
                                </p>
                              )}
                            </div>
                          </div>
                          <ButtonLink
                            href={`/quotes/${quote.id}`}
                            variant={conflict ? "outline" : "default"}
                            size="sm"
                            className={`h-9 shrink-0 self-start rounded-lg ${conflict ? "bg-white" : ""}`}
                          >
                            {conflict ? "Review quotation" : "Review & confirm"}
                            <ArrowUpRight className="size-3.5" />
                          </ButtonLink>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {cancelledWithPayments.length > 0 ? (
            <Card
              className="gap-0 overflow-hidden rounded-2xl border-slate-300/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]"
              data-testid="cancelled-retained-payments"
            >
              <CardHeader className="border-b border-slate-100 px-5 py-4.5">
                <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                    <WalletCards className="size-4" />
                  </span>
                  Cancelled bookings with retained payments
                </CardTitle>
                <p className="mt-1.5 text-xs leading-5 text-slate-500">
                  These bookings are cancelled and their dates are free. Their payment records are kept for your
                  accounts, but they are not included in active outstanding balances. QuoteFlow does not process
                  refunds.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <ul className="divide-y divide-slate-100">
                  {cancelledWithPayments.map((booking) => {
                    const quote = quoteById.get(booking.quotation_id);
                    const paid = paidByQuote.get(booking.quotation_id) ?? 0;
                    return (
                      <li
                        key={booking.id}
                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                        data-testid={`cancelled-payment-row-${booking.quotation_id}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/quotes/${booking.quotation_id}`}
                              className="truncate text-sm font-semibold text-slate-900 hover:text-blue-700"
                            >
                              {booking.event_name}
                            </Link>
                            <BookingStatusBadge status="CANCELLED" />
                            {quote ? <QuoteStatusBadge status={quote.status} /> : null}
                          </div>
                          <p className="mt-1 text-xs text-slate-600">
                            {quote?.client_name ?? "Customer"} · Event {formatDate(booking.event_date, "long")} · Cancelled{" "}
                            {formatDateTimeIndia(booking.cancelled_at ?? booking.updated_at)} IST
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3 sm:text-right">
                          <div>
                            <p className="text-sm font-semibold text-slate-900 tabular-nums">{formatINR(paid)}</p>
                            <p className="text-[11px] font-medium text-rose-600">Retained · not active outstanding</p>
                          </div>
                          <ButtonLink
                            href={`/quotes/${booking.quotation_id}`}
                            variant="outline"
                            size="sm"
                            className="h-9 rounded-lg bg-white"
                          >
                            View records
                          </ButtonLink>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_14px_36px_-28px_rgba(15,27,51,0.35)]">
            <CardHeader className="border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Clock3 className="size-4" />
                </span>
                <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  Check date availability
                </CardTitle>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Compare any event date with your confirmed bookings before quoting or confirming.
              </p>
            </CardHeader>
            <CardContent className="p-5">
              <DateAvailabilityChecker today={today} bookedDates={bookedDates} />
              <ButtonLink href="/quotes/new" className="mt-4 h-10 w-full rounded-xl">
                Create quotation
                <ArrowUpRight className="size-4" />
              </ButtonLink>
            </CardContent>
          </Card>

          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-slate-950 py-0 text-white shadow-[0_14px_36px_-24px_rgba(15,27,51,0.5)]">
            <CardContent className="p-5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-blue-200">
                <ShieldAlert className="size-4.5" />
              </span>
              <p className="mt-3 text-sm font-semibold">How date locking works</p>
              <ul className="mt-2.5 space-y-2 text-[12.5px] leading-5 text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Only CONFIRMED bookings reserve a date.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Draft, published and accepted quotes never block a date.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Cancelled bookings free the date for a future confirmed booking.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  One confirmed event per date is enforced by a PostgreSQL unique index.
                </li>
              </ul>
              <p className="mt-3.5 rounded-xl bg-white/[0.06] px-3 py-2.5 text-[11.5px] leading-5 text-slate-300">
                Payment records on cancelled bookings stay in history — {" "}
                <span className="font-medium text-white">retained but not counted as active outstanding</span>.
              </p>
            </CardContent>
          </Card>

          <p className="px-1 text-[11.5px] leading-5 text-slate-500">
            Outstanding on this page is shown only for active, confirmed bookings. Accepted quotes that are not yet
            confirmed appear above but do not contribute to confirmed-booking outstanding totals on the dashboard.
          </p>
        </aside>
      </div>
    </div>
  );
}
