"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { acceptQuoteAction, type AcceptActionState } from "@/app/q/[token]/actions";
import { FieldError, FormAlert, SubmitButton } from "@/components/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AcceptQuoteForm({ token, grandTotalLabel }: { token: string; grandTotalLabel: string }) {
  const router = useRouter();
  const [state, formAction] = useActionState<AcceptActionState, FormData>(acceptQuoteAction, null);
  const errors = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);

  if (state?.ok) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5" data-testid="accept-success">
        <span className="flex size-10 items-center justify-center rounded-full bg-emerald-600 text-white">
          <CheckCircle2 className="size-5" />
        </span>
        <h3 className="mt-3 text-lg font-semibold tracking-[-0.02em] text-emerald-950">Quotation accepted</h3>
        <p className="mt-1.5 text-sm leading-6 text-emerald-800">
          Your acceptance has been recorded. The business will confirm the event booking and contact you about the
          advance payment.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate data-testid="accept-form">
      <input type="hidden" name="token" value={token} />
      <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="company_website">Company website</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state?.error ? <FormAlert tone="error">{state.error}</FormAlert> : null}

      <div>
        <Label htmlFor="customerName" className="mb-1.5 text-[13px] font-medium text-slate-800">
          Your full name <span className="text-rose-500">*</span>
        </Label>
        <Input
          id="customerName"
          name="customerName"
          placeholder="Enter your full name"
          autoComplete="name"
          maxLength={120}
          required
          aria-invalid={Boolean(errors.customerName)}
          className="h-11 rounded-xl border-slate-300 bg-white px-3.5 text-[15px] shadow-xs"
        />
        <FieldError message={errors.customerName?.[0]} />
      </div>

      <label
        htmlFor="confirmed"
        className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-[13px] leading-5 text-slate-700 transition-colors hover:bg-slate-50"
      >
        <input
          id="confirmed"
          name="confirmed"
          type="checkbox"
          value="on"
          required
          aria-invalid={Boolean(errors.confirmed)}
          className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-blue-600"
        />
        <span>
          I have reviewed this quotation and accept the services, the grand total of{" "}
          <span className="font-semibold text-slate-900">{grandTotalLabel}</span> and the payment terms.
        </span>
      </label>
      <FieldError message={errors.confirmed?.[0]} />

      <SubmitButton
        pendingLabel="Recording acceptance…"
        className="h-12 w-full rounded-xl text-[15px] shadow-[0_10px_24px_-10px_rgba(37,99,235,0.95)]"
        data-testid="accept-quote-button"
      >
        Accept quotation
      </SubmitButton>

      <p className="flex items-start gap-2 text-[11.5px] leading-5 text-slate-500">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
        <span>
          Accepting records your name, the exact quotation version and the acceptance time. It is recorded customer
          consent, not a legally certified digital signature.
        </span>
      </p>
    </form>
  );
}
