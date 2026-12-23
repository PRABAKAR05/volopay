import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  IndianRupee,
  Plus,
} from "lucide-react";
import { ButtonLink } from "@/components/button-link";
import { EmptyState } from "@/components/empty-state";
import { QuoteStatusBadge, SourceBadge } from "@/components/mark-badges";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTimeIndia, indiaToday } from "@/lib/dates";
import { formatINRCompact } from "@/lib/money";
import { expireOwnerQuotations } from "@/lib/quotes";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BookingRow, PaymentRow, QuotationRow } from "@/lib/types";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard" };

function longTodayIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
}

export default async function DashboardPage() {
  const { profile } = await requireProfile();
  await expireOwnerQuotations(profile.id).catch(() => 0);

  const supabase = await createSupabaseServerClient();
  const [quotesResult, bookingsResult, paymentsResult] = await Promise.all([
    supabase.from("quotations").select("*").order("created_at", { ascending: false }),
    supabase.from("bookings").select("*").order("event_date", { ascending: true }),
    supabase.from("payments").select("id, quotation_id, amount_minor").order("created_at", { ascending: false }),
  ]);

  if (quotesResult.error || bookingsResult.error || paymentsResult.error) {
    throw new Error("Could not load your workspace.");
  }

  const quotations = (quotesResult.data ?? []) as QuotationRow[];
  const bookings = (bookingsResult.data ?? []) as BookingRow[];
  const payments = (paymentsResult.data ?? []) as Pick<PaymentRow, "id" | "quotation_id" | "amount_minor">[];
  const today = indiaToday();

  const quoteById = new Map(quotations.map((quote) => [quote.id, quote]));
  const paidByQuote = new Map<string, number>();
  for (const payment of payments) {
    paidByQuote.set(payment.quotation_id, (paidByQuote.get(payment.quotation_id) ?? 0) + payment.amount_minor);
  }

  const pendingQuotes = quotations.filter((quote) => quote.status === "DRAFT" || quote.status === "PUBLISHED");
  const confirmedBookings = bookings
    .filter((booking) => booking.status === "CONFIRMED")
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
  const upcomingBookings = confirmedBookings.filter((booking) => booking.event_date >= today);
  const totalPaymentsMinor = payments.reduce((sum, payment) => sum + payment.amount_minor, 0);
  const outstandingConfirmedMinor = confirmedBookings.reduce((sum, booking) => {
    const quote = quoteById.get(booking.quotation_id);
    if (!quote) return sum;
    const paid = paidByQuote.get(quote.id) ?? 0;
    return sum + Math.max(0, quote.grand_total_minor - paid);
  }, 0);
  const recentQuotes = quotations.slice(0, 6);

  const stats = [
    {
      label: "Total quotations",
      value: String(quotations.length),
      hint: "All quotations in your workspace",
    },
    {
      label: "Pending quotations",
      value: String(pendingQuotes.length),
      hint: "Drafts and quotes awaiting customers",
    },
    {
      label: "Confirmed bookings",
      value: String(confirmedBookings.length),
      hint: `${upcomingBookings.length} upcoming event${upcomingBookings.length === 1 ? "" : "s"}`,
    },
    {
      label: "Advance payments recorded",
      value: formatINRCompact(totalPaymentsMinor),
      hint: "Manually recorded receipts",
    },
    {
      label: "Outstanding on confirmed",
      value: formatINRCompact(outstandingConfirmedMinor),
      hint: "Balance due on confirmed bookings",
    },
  ];

  return (
    <div className="space-y-7">
      <PageHeader
        title="Operations overview"
        description={`${longTodayIndia()}. Live quotation, booking and payment records for ${profile.business_name}.`}
        actions={
          <ButtonLink href="/quotes/new" className="rounded-[var(--radius-control)] shadow-[var(--shadow-raised)]">
            <Plus className="size-4" />
            New quotation
          </ButtonLink>
        }
      />

      <section aria-label="Business summary" className="border-y border-border bg-card">
        <div className="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-5">
        {stats.map((stat, index) => {
          const isLead = index === 0;
          return (
            <div key={stat.label} className={isLead ? "bg-[var(--color-ink)] px-5 py-5 text-primary-foreground sm:col-span-2 lg:col-span-1" : "px-5 py-5"}>
              <p className={isLead ? "text-sm text-primary-foreground/65" : "text-sm text-muted-foreground"}>{stat.label}</p>
              <p className={isLead ? "mt-5 text-[30px] font-semibold leading-none tracking-[-0.04em] tabular-nums" : "mt-5 text-[27px] font-semibold leading-none tracking-[-0.04em] text-foreground tabular-nums"}>{stat.value}</p>
              <p className={isLead ? "mt-2 text-xs leading-4 text-primary-foreground/55" : "mt-2 text-xs leading-4 text-muted-foreground"}>{stat.hint}</p>
            </div>
          );
        })}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="gap-0 overflow-hidden rounded-[var(--radius)] border-border bg-card py-0 shadow-[var(--shadow-raised)] lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-4.5">
            <div>
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-foreground">
                Upcoming confirmed events
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">One confirmed event per calendar date</p>
            </div>
            <ButtonLink href="/bookings" variant="ghost" size="sm" className="rounded-[var(--radius-control)] text-primary hover:bg-accent">
              Bookings
              <ArrowUpRight className="size-3.5" />
            </ButtonLink>
          </CardHeader>
          <CardContent className="p-0">
            {upcomingBookings.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="size-5" />}
                title="No upcoming confirmed events"
                description="Once a customer accepts a quotation, confirm the booking from the quote page after checking date availability."
                className="py-10"
              />
            ) : (
              <ul className="divide-y divide-border">
                {upcomingBookings.slice(0, 4).map((booking) => {
                  const quote = quoteById.get(booking.quotation_id);
                  const paid = quote ? (paidByQuote.get(quote.id) ?? 0) : 0;
                  const outstanding = quote ? Math.max(0, quote.grand_total_minor - paid) : 0;
                  const parts = formatDate(booking.event_date, "short").split(" ");
                  return (
                    <li key={booking.id} className="flex items-center gap-3.5 px-5 py-3.5">
                      <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] border border-border bg-muted">
                        <span className="text-[10px] font-semibold text-muted-foreground">{parts[1]}</span>
                        <span className="text-base font-semibold leading-tight text-foreground tabular-nums">{parts[0]}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/quotes/${booking.quotation_id}`}
                          className="block truncate text-sm font-semibold text-foreground hover:text-primary"
                        >
                          {booking.event_name}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {quote?.client_name ?? "Customer"} · {quote?.event_venue ?? "Venue not set"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-semibold text-foreground tabular-nums">{formatINRCompact(outstanding)}</p>
                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">outstanding</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-[var(--radius)] border-border bg-card py-0 shadow-[var(--shadow-raised)] lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-4.5">
            <div>
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-foreground">Recent quotations</CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">Including drafts created through MCP</p>
            </div>
            <ButtonLink href="/quotes/new" variant="outline" size="sm" className="rounded-[var(--radius-control)] bg-card">
              <Plus className="size-3.5" />
              Add manually
            </ButtonLink>
          </CardHeader>
          <CardContent className="p-0">
            {recentQuotes.length === 0 ? (
              <EmptyState
                icon={<IndianRupee className="size-5" />}
                title="No quotations yet"
                description="Create your first quotation manually, or connect Claude and ask it to draft one for you."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <ButtonLink href="/quotes/new" size="sm" className="rounded-lg">
                      <Plus className="size-4" />
                      New quotation
                    </ButtonLink>
                    <ButtonLink href="/integrations" variant="outline" size="sm" className="rounded-lg bg-white">
                      Connect Claude
                    </ButtonLink>
                  </div>
                }
                className="py-12"
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border hover:bg-transparent">
                      <TableHead className="h-9 pl-5 text-[11px] font-semibold text-muted-foreground">
                        Quotation
                      </TableHead>
                      <TableHead className="h-9 text-[11px] font-semibold text-muted-foreground">
                        Event
                      </TableHead>
                      <TableHead className="hidden h-9 text-[11px] font-semibold text-muted-foreground sm:table-cell">
                        Source
                      </TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold text-muted-foreground">
                        Total
                      </TableHead>
                      <TableHead className="h-9 pr-5 text-right text-[11px] font-semibold text-muted-foreground">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentQuotes.map((quote) => (
                      <TableRow key={quote.id} className="border-border hover:bg-muted/60">
                        <TableCell className="py-3 pl-5">
                          <Link href={`/quotes/${quote.id}`} className="group block">
                            <p className="text-[13px] font-semibold text-foreground group-hover:text-primary">
                              {quote.quote_number}
                            </p>
                            <p className="mt-0.5 max-w-[140px] truncate text-xs text-muted-foreground">{quote.client_name}</p>
                          </Link>
                        </TableCell>
                        <TableCell className="py-3">
                          <Link href={`/quotes/${quote.id}`} className="block">
                            <p className="max-w-[160px] truncate text-[13px] font-medium text-foreground">{quote.event_name}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(quote.event_date)}</p>
                          </Link>
                        </TableCell>
                        <TableCell className="hidden py-3 sm:table-cell">
                          <SourceBadge source={quote.source} />
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <p className="text-[13px] font-semibold text-foreground tabular-nums">
                            {formatINRCompact(quote.grand_total_minor)}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-muted-foreground">{formatDateTimeIndia(quote.created_at)}</p>
                        </TableCell>
                        <TableCell className="py-3 pr-5 text-right">
                          <QuoteStatusBadge status={quote.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col items-start justify-between gap-3 border-y border-border bg-[var(--color-teal-wash)] px-5 py-4 text-sm text-foreground sm:flex-row sm:items-center">
        <p className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            <span className="font-medium text-foreground">Date protection:</span> Draft and published quotations do not reserve a date.
            Only a confirmed booking locks it.
          </span>
        </p>
        <ButtonLink href="/integrations" variant="ghost" size="sm" className="rounded-[var(--radius-control)] text-primary hover:bg-primary-foreground/50">
          Claude MCP setup
          <ArrowUpRight className="size-3.5" />
        </ButtonLink>
      </div>
    </div>
  );
}
