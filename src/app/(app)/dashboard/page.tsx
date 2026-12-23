import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  FileText,
  IndianRupee,
  Plus,
  ReceiptIndianRupee,
  Send,
  WalletCards,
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

function greetingForIndia(now: Date = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(now)
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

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
      icon: FileText,
      iconClass: "bg-blue-50 text-blue-600",
    },
    {
      label: "Pending quotations",
      value: String(pendingQuotes.length),
      hint: "Drafts and quotes awaiting customers",
      icon: Send,
      iconClass: "bg-amber-50 text-amber-600",
    },
    {
      label: "Confirmed bookings",
      value: String(confirmedBookings.length),
      hint: `${upcomingBookings.length} upcoming event${upcomingBookings.length === 1 ? "" : "s"}`,
      icon: CalendarClock,
      iconClass: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Advance payments recorded",
      value: formatINRCompact(totalPaymentsMinor),
      hint: "Manually recorded receipts",
      icon: WalletCards,
      iconClass: "bg-violet-50 text-violet-600",
    },
    {
      label: "Outstanding on confirmed",
      value: formatINRCompact(outstandingConfirmedMinor),
      hint: "Balance due on confirmed bookings",
      icon: ReceiptIndianRupee,
      iconClass: "bg-rose-50 text-rose-600",
    },
  ];

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={longTodayIndia()}
        title={`${greetingForIndia()}, ${profile.full_name.split(/\s+/)[0] || "there"}`}
        description={`Here is what is happening at ${profile.business_name} today. Every figure below comes directly from your saved records.`}
        actions={
          <ButtonLink href="/quotes/new" className="rounded-xl shadow-[0_8px_20px_-9px_rgba(37,99,235,0.9)]">
            <Plus className="size-4" />
            New quotation
          </ButtonLink>
        }
      />

      <section aria-label="Business summary" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.label}
              className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_8px_24px_-20px_rgba(15,27,51,0.25)]"
            >
              <CardContent className="flex flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[12.5px] font-medium leading-5 text-slate-500">{stat.label}</p>
                  <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${stat.iconClass}`}>
                    <Icon className="size-4" />
                  </span>
                </div>
                <div>
                  <p className="text-[27px] font-semibold leading-none tracking-[-0.04em] text-slate-950 tabular-nums">
                    {stat.value}
                  </p>
                  <p className="mt-2 text-[11.5px] leading-4 text-slate-500">{stat.hint}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)] lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4.5">
            <div>
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                Upcoming confirmed events
              </CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">One confirmed event per calendar date</p>
            </div>
            <ButtonLink href="/bookings" variant="ghost" size="sm" className="rounded-lg text-blue-700 hover:bg-blue-50">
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
              <ul className="divide-y divide-slate-100">
                {upcomingBookings.slice(0, 4).map((booking) => {
                  const quote = quoteById.get(booking.quotation_id);
                  const paid = quote ? (paidByQuote.get(quote.id) ?? 0) : 0;
                  const outstanding = quote ? Math.max(0, quote.grand_total_minor - paid) : 0;
                  const parts = formatDate(booking.event_date, "short").split(" ");
                  return (
                    <li key={booking.id} className="flex items-center gap-3.5 px-5 py-3.5">
                      <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{parts[1]}</span>
                        <span className="text-base font-semibold leading-tight text-slate-900 tabular-nums">{parts[0]}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/quotes/${booking.quotation_id}`}
                          className="block truncate text-sm font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {booking.event_name}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {quote?.client_name ?? "Customer"} · {quote?.event_venue ?? "Venue not set"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-[13px] font-semibold text-slate-900 tabular-nums">{formatINRCompact(outstanding)}</p>
                        <p className="mt-0.5 text-[10.5px] text-slate-500">outstanding</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)] lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4.5">
            <div>
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">Recent quotations</CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">Including drafts created through MCP</p>
            </div>
            <ButtonLink href="/quotes/new" variant="outline" size="sm" className="rounded-lg bg-white">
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
                    <TableRow className="border-slate-100 hover:bg-transparent">
                      <TableHead className="h-9 pl-5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                        Quotation
                      </TableHead>
                      <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                        Event
                      </TableHead>
                      <TableHead className="hidden h-9 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 sm:table-cell">
                        Source
                      </TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                        Total
                      </TableHead>
                      <TableHead className="h-9 pr-5 text-right text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentQuotes.map((quote) => (
                      <TableRow key={quote.id} className="border-slate-100/90 hover:bg-slate-50/70">
                        <TableCell className="py-3 pl-5">
                          <Link href={`/quotes/${quote.id}`} className="group block">
                            <p className="text-[13px] font-semibold text-slate-900 group-hover:text-blue-700">
                              {quote.quote_number}
                            </p>
                            <p className="mt-0.5 max-w-[140px] truncate text-xs text-slate-500">{quote.client_name}</p>
                          </Link>
                        </TableCell>
                        <TableCell className="py-3">
                          <Link href={`/quotes/${quote.id}`} className="block">
                            <p className="max-w-[160px] truncate text-[13px] font-medium text-slate-800">{quote.event_name}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{formatDate(quote.event_date)}</p>
                          </Link>
                        </TableCell>
                        <TableCell className="hidden py-3 sm:table-cell">
                          <SourceBadge source={quote.source} />
                        </TableCell>
                        <TableCell className="py-3 text-right">
                          <p className="text-[13px] font-semibold text-slate-900 tabular-nums">
                            {formatINRCompact(quote.grand_total_minor)}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-slate-500">{formatDateTimeIndia(quote.created_at)}</p>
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

      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 text-sm text-slate-600 shadow-[0_1px_2px_rgba(15,27,51,0.04)] sm:flex-row sm:items-center">
        <p className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-blue-600" />
          <span>
            <span className="font-medium text-slate-900">Tip:</span> Draft and published quotations do not reserve a date.
            Only a confirmed booking locks it.
          </span>
        </p>
        <ButtonLink href="/integrations" variant="ghost" size="sm" className="rounded-lg text-blue-700 hover:bg-blue-50">
          Claude MCP setup
          <ArrowUpRight className="size-3.5" />
        </ButtonLink>
      </div>
    </div>
  );
}
