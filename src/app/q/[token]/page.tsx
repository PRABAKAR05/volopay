import type { Metadata } from "next";
import { cache } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  Link2Off,
  MapPin,
  ReceiptIndianRupee,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { AcceptQuoteForm } from "@/components/accept-quote-form";
import { BrandMark } from "@/components/brand";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate, formatDateTimeIndia } from "@/lib/dates";
import { computeLineTotalFromMinor, formatINR, formatQuantity } from "@/lib/money";
import { getPublicQuotation } from "@/lib/quotes";
import type { PublicQuotationResult, QuotationStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const loadPublicQuote = cache(async (token: string): Promise<PublicQuotationResult> => getPublicQuotation(token));

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "QF"
  );
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const result = await loadPublicQuote(token).catch(() => ({ found: false }) as PublicQuotationResult);
  if (!result.found) {
    return { title: "Quotation unavailable", robots: { index: false, follow: false }, referrer: "no-referrer" };
  }
  return {
    title: `${result.snapshot.quote_number} · ${result.snapshot.business_name}`,
    description: `Quotation for ${result.snapshot.event_name} from ${result.snapshot.business_name}.`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

function UnavailablePage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#f3f5f9] px-5 py-12">
      <Card className="w-full max-w-md gap-0 rounded-3xl border-slate-200/80 bg-white py-0 text-center shadow-[0_24px_70px_-40px_rgba(15,27,51,0.4)]">
        <CardContent className="p-8">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Link2Off className="size-5" />
          </div>
          <h1 className="mt-5 text-xl font-semibold tracking-[-0.03em] text-slate-950">This quotation link is unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            The link may be invalid or may have been revoked by the business. Please contact the business that shared
            it with you for an up-to-date quotation.
          </p>
          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <BrandMark className="size-6 rounded-lg" />
            <span>QuoteFlow</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function StatusPill({ status }: { status: QuotationStatus }) {
  const config: Record<QuotationStatus, { label: string; className: string }> = {
    DRAFT: { label: "Draft", className: "border-slate-200 bg-slate-100 text-slate-700" },
    PUBLISHED: { label: "Awaiting your response", className: "border-amber-200 bg-amber-50 text-amber-800" },
    ACCEPTED: { label: "Accepted", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    EXPIRED: { label: "Expired", className: "border-slate-200 bg-slate-100 text-slate-600" },
    CANCELLED: { label: "Cancelled", className: "border-rose-200 bg-rose-50 text-rose-700" },
  };
  const item = config[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold", item.className)}>
      {status === "ACCEPTED" ? <CheckCircle2 className="size-3" /> : null}
      {item.label}
    </span>
  );
}

export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let result: PublicQuotationResult;
  try {
    result = await loadPublicQuote(token);
  } catch {
    result = { found: false };
  }

  if (!result.found) return <UnavailablePage />;

  const { snapshot, status, accepted_at, accepted_by_name, expiry_date } = result;
  const taxLabel = "Tax";
  const hasTax = snapshot.tax_amount_minor > 0;
  const hasDiscount = snapshot.discount_percentage > 0 || snapshot.discount_amount_minor > 0;
  const balanceAfterAdvance = Math.max(0, snapshot.grand_total_minor - snapshot.required_advance_minor);
  const isPublished = status === "PUBLISHED";

  return (
    <div className="min-h-dvh bg-[#f3f5f9] pb-12">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-[12px] font-semibold text-white">
              {initials(snapshot.business_name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-[-0.015em] text-slate-950">{snapshot.business_name}</p>
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">Event services</p>
            </div>
          </div>
          <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-slate-500">Quotation</span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8">
        {status === "ACCEPTED" ? (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-emerald-900" data-testid="accepted-banner">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <CheckCircle2 className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">Quotation accepted by {accepted_by_name}</p>
              <p className="mt-1 text-[12.5px] leading-5 text-emerald-800">
                Recorded on {formatDateTimeIndia(accepted_at)} IST. The business owner will confirm the event date and
                booking, then collect the advance payment of {formatINR(snapshot.required_advance_minor)}.
              </p>
            </div>
          </div>
        ) : null}

        {status === "EXPIRED" ? (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-900" data-testid="expired-banner">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
              <Clock3 className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">This quotation has expired</p>
              <p className="mt-1 text-[12.5px] leading-5 text-amber-800">
                It was valid until {formatDate(expiry_date, "long")} and can no longer be accepted. Please contact{" "}
                {snapshot.business_name} if you would like a fresh quotation.
              </p>
            </div>
          </div>
        ) : null}

        {status === "CANCELLED" ? (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 text-rose-900" data-testid="cancelled-banner">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
              <XCircle className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold">This quotation has been cancelled</p>
              <p className="mt-1 text-[12.5px] leading-5 text-rose-800">
                It can no longer be accepted. Please contact {snapshot.business_name} for any questions.
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="space-y-5">
            <Card className="gap-0 overflow-hidden rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_22px_60px_-42px_rgba(15,27,51,0.4)]">
              <CardContent className="p-5 sm:p-7">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold text-slate-600">
                    {snapshot.quote_number}
                  </span>
                  <StatusPill status={status} />
                </div>

                <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                  <div className="min-w-0">
                    <h1 className="text-balance text-[28px] font-semibold leading-[1.1] tracking-[-0.04em] text-slate-950 sm:text-[36px]">
                      {snapshot.event_name}
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      Prepared by <span className="font-semibold text-slate-900">{snapshot.business_name}</span> for{" "}
                      <span className="font-semibold text-slate-900">{snapshot.client_name}</span>
                    </p>
                  </div>
                  <div className="shrink-0 rounded-2xl bg-slate-950 px-5 py-4 text-white">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Grand total</p>
                    <p className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[28px]">
                      {formatINR(snapshot.grand_total_minor)}
                    </p>
                    <p className="mt-2 text-[11px] text-slate-400">Inclusive of all charges shown below</p>
                  </div>
                </div>

                <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <CalendarDays className="size-4" />
                    </span>
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">Event date</p>
                      <p className="mt-0.5 text-[13px] font-medium leading-5 text-slate-900">
                        {formatDate(snapshot.event_date, "weekday")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 sm:col-span-2">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <MapPin className="size-4" />
                    </span>
                    <div>
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-500">Venue</p>
                      <p className="mt-0.5 text-[13px] font-medium leading-5 text-slate-900">{snapshot.event_venue}</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="gap-0 rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
              <CardContent className="p-5 sm:p-7">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-slate-950">Services &amp; pricing</h2>
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">INR</span>
                </div>

                <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
                  {snapshot.items.map((item, index) => {
                    const lineTotal = computeLineTotalFromMinor(item.quantity, item.unit_price_minor);
                    return (
                      <div key={`${item.description}-${index}`} className="flex items-start justify-between gap-4 px-4 py-3.5">
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-5 text-slate-900">{item.description}</p>
                          <p className="mt-1 text-xs text-slate-500 tabular-nums">
                            {formatQuantity(item.quantity)} × {formatINR(item.unit_price_minor)}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold text-slate-950 tabular-nums">
                          {lineTotal !== null ? formatINR(lineTotal) : "—"}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex justify-end">
                  <div className="w-full max-w-[360px]">
                    <dl className="space-y-2.5 text-sm">
                      <div className="flex justify-between gap-4">
                        <dt className="text-slate-600">Subtotal</dt>
                        <dd className="font-medium text-slate-900 tabular-nums">{formatINR(snapshot.subtotal_minor)}</dd>
                      </div>
                      {hasDiscount ? (
                        <div className="flex justify-between gap-4">
                          <dt className="text-slate-600">
                            Discount <span className="text-xs text-slate-400">({formatQuantity(snapshot.discount_percentage)}%)</span>
                          </dt>
                          <dd className="font-medium text-slate-900 tabular-nums">− {formatINR(snapshot.discount_amount_minor)}</dd>
                        </div>
                      ) : null}
                      <div className="flex justify-between gap-4 border-t border-dashed border-slate-200 pt-2.5">
                        <dt className="text-slate-600">Taxable amount</dt>
                        <dd className="font-medium text-slate-900 tabular-nums">{formatINR(snapshot.taxable_amount_minor)}</dd>
                      </div>
                      {hasTax || Number(snapshot.tax_rate) > 0 ? (
                        <div className="flex justify-between gap-4">
                          <dt className="text-slate-600">
                            {taxLabel} <span className="text-xs text-slate-400">({formatQuantity(snapshot.tax_rate)}%)</span>
                          </dt>
                          <dd className="font-medium text-slate-900 tabular-nums">{formatINR(snapshot.tax_amount_minor)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-slate-950 px-4 py-4 text-white">
                      <span className="text-sm font-medium text-slate-300">Grand total</span>
                      <span className="text-[22px] font-semibold tracking-[-0.03em] tabular-nums">
                        {formatINR(snapshot.grand_total_minor)}
                      </span>
                    </div>

                    <div className="mt-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-blue-950">Required advance to confirm</p>
                          <p className="mt-0.5 text-[11px] text-blue-700/80">
                            {formatQuantity(snapshot.advance_percentage)}% of grand total
                          </p>
                        </div>
                        <p className="flex shrink-0 items-center gap-1.5 text-base font-semibold text-blue-950 tabular-nums">
                          <ReceiptIndianRupee className="size-4" />
                          {formatINR(snapshot.required_advance_minor)}
                        </p>
                      </div>
                      {balanceAfterAdvance > 0 ? (
                        <p className="mt-2.5 border-t border-blue-100 pt-2.5 text-[11.5px] leading-5 text-blue-800">
                          Balance after advance: <span className="font-semibold">{formatINR(balanceAfterAdvance)}</span>, payable
                          as per the payment terms below.
                        </p>
                      ) : (
                        <p className="mt-2.5 border-t border-blue-100 pt-2.5 text-[11.5px] leading-5 text-blue-800">
                          The full amount is due as an advance. No balance remains after the advance.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="gap-0 rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
              <CardContent className="grid gap-6 p-5 sm:grid-cols-2 sm:p-7">
                <div>
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Payment terms</h2>
                  <p className="mt-2.5 whitespace-pre-line text-sm leading-6 text-slate-700">{snapshot.payment_terms}</p>
                </div>
                <div>
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Notes</h2>
                  {snapshot.notes ? (
                    <p className="mt-2.5 whitespace-pre-line text-sm leading-6 text-slate-700">{snapshot.notes}</p>
                  ) : (
                    <p className="mt-2.5 text-sm text-slate-400">No additional notes.</p>
                  )}
                </div>
              </CardContent>
            </Card>

            <p className="px-1 text-[11.5px] leading-5 text-slate-500">
              <ShieldCheck className="mr-1.5 inline size-3.5 -translate-y-px text-slate-400" />
              Acceptance records the customer&apos;s name, the exact published quotation and a timestamp. It is recorded
              customer consent, not a legally certified digital signature.
            </p>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-6">
            {isPublished ? (
              <Card
                className="gap-0 overflow-hidden rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_20px_50px_-36px_rgba(15,27,51,0.4)]"
                data-testid="accept-panel"
              >
                <CardContent className="p-5">
                  <p className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-blue-700">
                    <Sparkles className="size-3" />
                    Ready for your response
                  </p>
                  <h2 className="mt-3 text-xl font-semibold tracking-[-0.03em] text-slate-950">Accept this quotation</h2>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-600">
                    Enter your name and confirm below. The business will then confirm the event date and booking.
                  </p>
                  <div className="mt-4">
                    <AcceptQuoteForm token={token} grandTotalLabel={formatINR(snapshot.grand_total_minor)} />
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {status === "ACCEPTED" ? (
              <Card className="gap-0 overflow-hidden rounded-3xl border-emerald-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]" data-testid="accepted-panel">
                <CardContent className="p-5">
                  <span className="flex size-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="size-5" />
                  </span>
                  <h2 className="mt-3 text-xl font-semibold tracking-[-0.03em] text-slate-950">Accepted. Thank you.</h2>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-600">
                    {accepted_by_name} accepted this quotation on {formatDateTimeIndia(accepted_at)} IST.
                  </p>
                  <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-[13px] leading-5 text-slate-600">
                    <p className="font-semibold text-slate-900">What happens next</p>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-4">
                      <li>The business checks availability and confirms your event booking.</li>
                      <li>They contact you to collect the required advance of {formatINR(snapshot.required_advance_minor)}.</li>
                      <li>Your booking is reserved only after the business confirms it.</li>
                    </ol>
                  </div>
                  <p className="mt-3 text-[11.5px] leading-5 text-slate-500">
                    This page is now read-only. Acceptance alone does not reserve the event date under this business&apos;s
                    one-event-per-date policy.
                  </p>
                </CardContent>
              </Card>
            ) : null}

            {status === "EXPIRED" || status === "CANCELLED" ? (
              <Card className="gap-0 rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
                <CardContent className="p-5">
                  <span
                    className={cn(
                      "flex size-10 items-center justify-center rounded-full",
                      status === "EXPIRED" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"
                    )}
                  >
                    {status === "EXPIRED" ? <Clock3 className="size-5" /> : <XCircle className="size-5" />}
                  </span>
                  <h2 className="mt-3 text-lg font-semibold tracking-[-0.025em] text-slate-950">
                    {status === "EXPIRED" ? "No longer accepting responses" : "This quotation is closed"}
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-5 text-slate-600">
                    {status === "EXPIRED"
                      ? "Please ask the business for a new quotation if you would still like to proceed."
                      : "The business has cancelled this quotation. Contact them if you need an updated quote."}
                  </p>
                </CardContent>
              </Card>
            ) : null}

            <Card className="gap-0 rounded-3xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
              <CardContent className="space-y-2.5 p-5 text-[13px]">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Grand total</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{formatINR(snapshot.grand_total_minor)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Required advance</span>
                  <span className="font-medium text-slate-800 tabular-nums">{formatINR(snapshot.required_advance_minor)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Valid until</span>
                  <span className="font-medium text-slate-800">{formatDate(expiry_date, "long")}</span>
                </div>
                {snapshot.client_contact ? (
                  <div className="flex justify-between gap-3 border-t border-slate-100 pt-2.5">
                    <span className="text-slate-500">Prepared for</span>
                    <span className="text-right font-medium text-slate-800">{snapshot.client_name}</span>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </aside>
        </div>

        <footer className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-5 text-[11.5px] text-slate-400 sm:flex-row">
          <span>
            © {new Date().getFullYear()} {snapshot.business_name}. All prices in Indian Rupees (INR).
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BrandMark className="size-5 rounded-md" />
            Quotation managed with QuoteFlow
          </span>
        </footer>
      </main>
    </div>
  );
}
