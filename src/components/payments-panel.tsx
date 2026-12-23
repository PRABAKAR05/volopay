"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, IndianRupee, Receipt, ShieldCheck } from "lucide-react";
import { recordPaymentAction, type PaymentActionState } from "@/app/(app)/quotes/actions";
import { FieldError, FormAlert, SubmitButton } from "@/components/form-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, formatDateTimeIndia } from "@/lib/dates";
import { MoneyError, formatINR, minorToRupeesInput, parseRupeesToPaise } from "@/lib/money";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethod, type PaymentRow, type QuotationRow } from "@/lib/types";
import { cn } from "@/lib/utils";

function PaymentForm({
  quotationId,
  outstandingMinor,
  today,
}: {
  quotationId: string;
  outstandingMinor: number;
  today: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState<PaymentActionState, FormData>(recordPaymentAction, null);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [referenceNote, setReferenceNote] = useState("");

  useEffect(() => {
    if (state?.ok) {
      setAmount("");
      setReferenceNote("");
      router.refresh();
    }
  }, [state, router]);

  let parsedMinor: number | null = null;
  if (/^\d+(\.\d{1,2})?$/.test(amount.trim())) {
    try {
      parsedMinor = parseRupeesToPaise(amount, "Amount");
    } catch (error) {
      if (!(error instanceof MoneyError)) parsedMinor = null;
    }
  }
  const exceedsOutstanding = parsedMinor !== null && parsedMinor > outstandingMinor;
  const fieldErrors = state?.fieldErrors ?? {};
  const amountError = fieldErrors.amount?.[0] ?? (exceedsOutstanding ? "Amount exceeds the outstanding balance." : undefined);

  return (
    <div className="mt-5 border-t border-slate-100 pt-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Record a payment received</h3>
        <button
          type="button"
          onClick={() => setAmount(minorToRupeesInput(outstandingMinor))}
          className="text-xs font-semibold text-blue-700 underline-offset-4 hover:underline"
        >
          Use full balance
        </button>
      </div>

      {state?.ok ? (
        <FormAlert tone="success" className="mb-3">
          {state.message ?? "Payment recorded."} The balance has been updated.
        </FormAlert>
      ) : null}
      {state?.error ? (
        <FormAlert tone="error" className="mb-3">
          {state.error}
        </FormAlert>
      ) : null}

      <form action={formAction} className="space-y-3.5" noValidate data-testid="payment-form">
        <input type="hidden" name="quotationId" value={quotationId} />

        <div>
          <Label htmlFor="payment-amount" className="mb-1.5 text-[13px] font-medium text-slate-800">
            Amount received (₹)
          </Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">₹</span>
            <Input
              id="payment-amount"
              name="amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
              placeholder="20000"
              autoComplete="off"
              required
              aria-invalid={Boolean(amountError)}
              className="h-10 rounded-xl border-slate-300 bg-white pl-7 text-[14.5px] shadow-xs tabular-nums"
            />
          </div>
          <div className="mt-1.5 flex items-start justify-between gap-2">
            <FieldError message={amountError} />
            {!amountError ? (
              <p className="ml-auto text-[11px] text-slate-500">Outstanding {formatINR(outstandingMinor)}</p>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="payment-date" className="mb-1.5 text-[13px] font-medium text-slate-800">
              Payment date
            </Label>
            <Input
              id="payment-date"
              name="paymentDate"
              type="date"
              max={today}
              value={paymentDate}
              onChange={(event) => setPaymentDate(event.target.value)}
              required
              aria-invalid={Boolean(fieldErrors.paymentDate)}
              className="h-10 rounded-xl border-slate-300 bg-white px-3 text-sm shadow-xs"
            />
            <FieldError message={fieldErrors.paymentDate?.[0]} />
          </div>

          <div>
            <Label htmlFor="payment-method" className="mb-1.5 text-[13px] font-medium text-slate-800">
              Payment method
            </Label>
            <select
              id="payment-method"
              name="paymentMethod"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 shadow-xs outline-none focus:border-blue-500 focus:ring-3 focus:ring-blue-500/20"
              aria-invalid={Boolean(fieldErrors.paymentMethod)}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
            <FieldError message={fieldErrors.paymentMethod?.[0]} />
          </div>
        </div>

        <div>
          <Label htmlFor="payment-reference" className="mb-1.5 text-[13px] font-medium text-slate-800">
            Reference note <span className="font-normal text-slate-400">(optional)</span>
          </Label>
          <Input
            id="payment-reference"
            name="referenceNote"
            value={referenceNote}
            onChange={(event) => setReferenceNote(event.target.value)}
            placeholder="UPI ref, cheque no. or note"
            maxLength={300}
            autoComplete="off"
            aria-invalid={Boolean(fieldErrors.referenceNote)}
            className="h-10 rounded-xl border-slate-300 bg-white text-sm shadow-xs"
          />
          <FieldError message={fieldErrors.referenceNote?.[0]} />
        </div>

        <SubmitButton
          pendingLabel="Recording…"
          disabled={exceedsOutstanding}
          className="h-10 w-full rounded-xl shadow-[0_8px_20px_-10px_rgba(37,99,235,0.9)]"
        >
          <IndianRupee className="size-4" />
          Record payment
        </SubmitButton>
      </form>

      <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-5 text-slate-500">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
        QuoteFlow records payments you enter manually. It does not process or verify bank transfers.
      </p>
    </div>
  );
}

export function PaymentsPanel({
  quote,
  payments,
  today,
}: {
  quote: Pick<QuotationRow, "id" | "status" | "grand_total_minor" | "required_advance_minor" | "advance_percentage">;
  payments: PaymentRow[];
  today: string;
}) {
  const sortedPayments = [...payments].sort(
    (a, b) => b.payment_date.localeCompare(a.payment_date) || b.created_at.localeCompare(a.created_at)
  );
  const paidMinor = sortedPayments.reduce((sum, payment) => sum + payment.amount_minor, 0);
  const outstandingMinor = Math.max(0, quote.grand_total_minor - paidMinor);
  const cancelled = quote.status === "CANCELLED";
  const isAccepted = quote.status === "ACCEPTED";
  const grand = quote.grand_total_minor;
  const paidPercent = grand > 0 ? Math.min(100, Math.round((paidMinor / grand) * 100)) : 0;
  const advanceShortfall = Math.max(0, quote.required_advance_minor - paidMinor);
  const advanceMet = paidMinor >= quote.required_advance_minor;

  return (
    <Card
      className={cn(
        "gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]",
        cancelled && "border-slate-300/80"
      )}
      data-testid="payments-panel"
    >
      <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">Payments &amp; balance</CardTitle>
          <p className="mt-0.5 text-xs text-slate-500">Based on manually recorded receipts</p>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-500">
          {cancelled ? "Retained" : "Manual"}
        </span>
      </CardHeader>

      <CardContent className="p-5">
        {cancelled ? (
          <div
            className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12.5px] leading-5 text-rose-800"
            data-testid="cancelled-payments-notice"
          >
            <p className="font-semibold">Cancelled quotation — not part of active outstanding balances.</p>
            <p className="mt-1">
              {paidMinor > 0
                ? `${formatINR(paidMinor)} in recorded payments is preserved in history. QuoteFlow does not process refunds or automatically mark retained payments as refunded.`
                : "No payments were recorded before cancellation."}
            </p>
          </div>
        ) : null}

        <dl className="space-y-2.5 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">Grand total</dt>
            <dd className="font-medium text-slate-900 tabular-nums">{formatINR(grand)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">{cancelled ? "Recorded payments (retained)" : "Recorded payments"}</dt>
            <dd className="font-medium text-slate-900 tabular-nums">{formatINR(paidMinor)}</dd>
          </div>
          <div
            className={cn(
              "flex items-center justify-between gap-3 rounded-xl px-3.5 py-3",
              cancelled ? "bg-slate-100" : "bg-slate-950 text-white"
            )}
          >
            <dt className={cn("text-xs font-medium", cancelled ? "text-slate-600" : "text-slate-300")}>
              {cancelled ? "Active outstanding" : "Outstanding balance"}
            </dt>
            <dd className={cn("text-[17px] font-semibold tracking-[-0.02em] tabular-nums", cancelled && "text-slate-500")}>
              {cancelled ? "Not applicable" : formatINR(outstandingMinor)}
            </dd>
          </div>
        </dl>

        {!cancelled ? (
          <>
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                <span className="font-medium text-slate-600">
                  {paidMinor > 0 ? `${paidPercent}% of total received` : "No payments received yet"}
                </span>
                <span
                  className={cn(
                    "font-semibold",
                    advanceMet ? "text-emerald-700" : "text-amber-700"
                  )}
                >
                  {quote.required_advance_minor === 0
                    ? "No advance required"
                    : advanceMet
                      ? "Required advance received"
                      : `${formatINR(advanceShortfall)} short of advance`}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={paidPercent} aria-label="Payments received toward grand total">
                <div
                  className={cn("h-full rounded-full transition-[width] duration-300", advanceMet ? "bg-emerald-500" : "bg-blue-600")}
                  style={{ width: `${paidPercent}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px] text-slate-500">
                <span>Required advance {formatINR(quote.required_advance_minor)}</span>
                <span>Actual received {formatINR(paidMinor)}</span>
              </div>
            </div>

            {isAccepted ? (
              outstandingMinor > 0 ? (
                <PaymentForm quotationId={quote.id} outstandingMinor={outstandingMinor} today={today} />
              ) : (
                <FormAlert tone="success" className="mt-4">
                  <span className="font-semibold">Fully paid.</span> No balance remains on this quotation.
                </FormAlert>
              )
            ) : (
              <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-600">
                Payments can be recorded once the customer accepts this quotation. Acceptance does not confirm the booking.
              </p>
            )}
          </>
        ) : null}

        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-slate-900">Payment history</h3>
            <span className="text-[11px] font-medium text-slate-500">
              {sortedPayments.length} payment{sortedPayments.length === 1 ? "" : "s"}
            </span>
          </div>
          {sortedPayments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 px-3.5 py-4 text-center text-xs text-slate-500">
              No payments recorded yet.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="payment-list">
              {sortedPayments.map((payment) => (
                <li key={payment.id} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={cn(
                          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full",
                          cancelled ? "bg-slate-200 text-slate-500" : "bg-emerald-100 text-emerald-700"
                        )}
                      >
                        {cancelled ? <Receipt className="size-3.5" /> : <CheckCircle2 className="size-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-slate-900 tabular-nums">{formatINR(payment.amount_minor)}</p>
                        <p className="mt-0.5 text-[11.5px] text-slate-500">
                          {formatDate(payment.payment_date)} · {PAYMENT_METHOD_LABELS[payment.payment_method] ?? payment.payment_method}
                        </p>
                        {payment.reference_note ? (
                          <p className="mt-0.5 break-words text-[11.5px] text-slate-600">{payment.reference_note}</p>
                        ) : null}
                        <p className="mt-1 text-[10.5px] text-slate-400">
                          Recorded {formatDateTimeIndia(payment.created_at)} IST
                        </p>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
