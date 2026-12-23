import { CalendarDays, MapPin, ReceiptIndianRupee, UserRound } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { computeLineTotalFromMinor, formatINR, formatQuantity } from "@/lib/money";

export type QuoteDocumentData = {
  quote_number: string;
  client_name: string;
  client_contact: string | null;
  event_name: string;
  event_date: string;
  event_venue: string;
  items: Array<{ description: string; quantity: number | string; unit_price_minor: number }>;
  discount_percentage: number | string;
  tax_rate: number | string;
  advance_percentage: number | string;
  subtotal_minor: number;
  discount_amount_minor: number;
  taxable_amount_minor: number;
  tax_amount_minor: number;
  grand_total_minor: number;
  required_advance_minor: number;
  payment_terms: string;
  notes: string | null;
  expiry_date: string;
};

export function QuoteDocument({ data }: { data: QuoteDocumentData }) {
  return (
    <Card className="gap-0 overflow-hidden rounded-lg border-border bg-card py-0 shadow-none">
      <CardContent className="p-0">
        <div className="grid gap-5 border-b border-border bg-muted/40 px-5 py-5 sm:grid-cols-2 sm:px-6">
          <div>
            <p className="text-[12px] font-medium text-muted-foreground">Prepared for</p>
            <p className="mt-2 text-[17px] font-semibold tracking-[-0.02em] text-foreground">{data.client_name}</p>
            {data.client_contact ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
                <UserRound className="size-3.5 text-slate-400" />
                {data.client_contact}
              </p>
            ) : null}
          </div>
          <div className="sm:text-right">
            <p className="text-[12px] font-medium text-muted-foreground">Event</p>
            <p className="mt-2 text-[17px] font-semibold tracking-[-0.02em] text-foreground">{data.event_name}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 sm:justify-end">
              <CalendarDays className="size-3.5 text-slate-400" />
              {formatDate(data.event_date, "long")}
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-slate-600 sm:justify-end">
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              <span>{data.event_venue}</span>
            </p>
          </div>
        </div>

        <div className="px-5 py-5 sm:px-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-slate-900">Services &amp; pricing</h2>
            <span className="text-[11px] font-medium text-muted-foreground">INR</span>
          </div>

          <div className="mt-3 overflow-hidden rounded-md border border-border">
            <div className="hidden grid-cols-[minmax(0,1fr)_90px_130px_140px] gap-3 border-b border-border bg-muted/60 px-4 py-2.5 text-[11px] font-medium text-muted-foreground sm:grid">
              <span>Service</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit price</span>
              <span className="text-right">Amount</span>
            </div>
            <div className="divide-y divide-border">
              {data.items.map((item, index) => {
                const lineTotal = computeLineTotalFromMinor(item.quantity, item.unit_price_minor);
                return (
                  <div
                    key={`${item.description}-${index}`}
                    className="grid gap-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_90px_130px_140px] sm:items-center sm:gap-3"
                  >
                    <p className="text-sm font-medium leading-5 text-slate-800">{item.description}</p>
                    <div className="flex items-center justify-between text-xs text-slate-500 sm:contents">
                      <span className="tabular-nums sm:text-right">
                        <span className="sm:hidden">Qty </span>
                        {formatQuantity(item.quantity)}
                      </span>
                      <span className="tabular-nums sm:text-right">× {formatINR(item.unit_price_minor)}</span>
                      <span className="text-sm font-semibold text-slate-900 tabular-nums sm:text-right">
                        {lineTotal !== null ? formatINR(lineTotal) : "—"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex justify-end">
            <div className="w-full max-w-[340px] border-y border-border bg-muted/45 p-4">
              <dl className="space-y-2 text-[13px]">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">{formatINR(data.subtotal_minor)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-600">
                    Discount <span className="text-slate-400">({formatQuantity(data.discount_percentage)}%)</span>
                  </dt>
                  <dd className="font-medium text-slate-900 tabular-nums">− {formatINR(data.discount_amount_minor)}</dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-dashed border-slate-200 pt-2">
                  <dt className="text-slate-600">Taxable amount</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">{formatINR(data.taxable_amount_minor)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-600">
                    Tax <span className="text-slate-400">({formatQuantity(data.tax_rate)}%)</span>
                  </dt>
                  <dd className="font-medium text-slate-900 tabular-nums">{formatINR(data.tax_amount_minor)}</dd>
                </div>
              </dl>
              <div className="mt-3 flex items-center justify-between gap-3 bg-[var(--color-ink)] px-3.5 py-3 text-primary-foreground">
                <span className="text-[12.5px] font-medium text-primary-foreground/70">Grand total</span>
                <span className="text-[19px] font-semibold tracking-[-0.025em] tabular-nums">
                  {formatINR(data.grand_total_minor)}
                </span>
              </div>
              <div className="mt-3 flex items-start justify-between gap-3 px-1">
                <div>
                  <p className="text-xs font-medium text-slate-700">Required advance</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{formatQuantity(data.advance_percentage)}% of total</p>
                </div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-primary tabular-nums">
                  <ReceiptIndianRupee className="size-3.5" />
                  {formatINR(data.required_advance_minor)}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid gap-5 border-t border-border px-5 py-5 sm:grid-cols-2 sm:px-6">
          <div>
            <p className="text-[12px] font-medium text-muted-foreground">Payment terms</p>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{data.payment_terms}</p>
          </div>
          <div>
            <p className="text-[12px] font-medium text-muted-foreground">Notes</p>
            {data.notes ? (
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">{data.notes}</p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">No additional notes.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              Valid until <span className="font-medium text-slate-700">{formatDate(data.expiry_date, "long")}</span>
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
