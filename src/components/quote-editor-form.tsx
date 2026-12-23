"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Info, Loader2, Plus, ReceiptIndianRupee, Save, Send, Trash2 } from "lucide-react";
import { createQuoteAction, updateQuoteAction, type QuoteEditorState } from "@/app/(app)/quotes/actions";
import { FieldError, FormAlert } from "@/components/form-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatINR, formatQuantity, safeComputeQuoteTotals } from "@/lib/money";
import { cn } from "@/lib/utils";

export type EditorItemValues = {
  description: string;
  quantity: string;
  unitPrice: string;
};

export type QuoteEditorInitialValues = {
  clientName: string;
  clientContact: string;
  eventName: string;
  eventDate: string;
  eventVenue: string;
  items: EditorItemValues[];
  discountPercentage: string;
  taxRate: string;
  advancePercentage: string;
  paymentTerms: string;
  notes: string;
  expiryDate: string;
};

type LocalItem = EditorItemValues & { key: string };

const inputClass =
  "h-10 rounded-xl border-slate-300 bg-white px-3.5 text-[14.5px] shadow-xs placeholder:text-slate-400 focus-visible:border-blue-500";

let itemKeyCounter = 0;
function nextItemKey(): string {
  itemKeyCounter += 1;
  return `item-${itemKeyCounter}`;
}

function percentBp(value: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, frac = ""] = value.split(".");
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(bp) ? bp : null;
}

function EditorSubmitButton({
  intent,
  pendingIntent,
  pendingLabel,
  children,
  onClickIntent,
  ...props
}: ComponentProps<typeof Button> & {
  intent: "save" | "publish";
  pendingIntent: "save" | "publish" | null;
  pendingLabel: string;
  children: React.ReactNode;
  onClickIntent: (intent: "save" | "publish") => void;
}) {
  const { pending } = useFormStatus();
  const isThis = pending && pendingIntent === intent;
  return (
    <Button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      onClick={() => onClickIntent(intent)}
      {...props}
    >
      {isThis ? (
        <>
          <Loader2 className="size-4 animate-spin" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function QuoteEditorForm({
  mode,
  quotationId,
  initialValues,
  today,
}: {
  mode: "create" | "edit";
  quotationId?: string;
  initialValues: QuoteEditorInitialValues;
  today: string;
}) {
  const action = mode === "edit" ? updateQuoteAction : createQuoteAction;
  const [state, formAction] = useActionState<QuoteEditorState, FormData>(action, null);
  const [pendingIntent, setPendingIntent] = useState<"save" | "publish" | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [clientName, setClientName] = useState(initialValues.clientName);
  const [clientContact, setClientContact] = useState(initialValues.clientContact);
  const [eventName, setEventName] = useState(initialValues.eventName);
  const [eventDate, setEventDate] = useState(initialValues.eventDate);
  const [eventVenue, setEventVenue] = useState(initialValues.eventVenue);
  const [items, setItems] = useState<LocalItem[]>(
    (initialValues.items.length > 0 ? initialValues.items : [{ description: "", quantity: "1", unitPrice: "" }]).map(
      (item) => ({ ...item, key: nextItemKey() })
    )
  );
  const [discountPercentage, setDiscountPercentage] = useState(initialValues.discountPercentage);
  const [taxRate, setTaxRate] = useState(initialValues.taxRate);
  const [advancePercentage, setAdvancePercentage] = useState(initialValues.advancePercentage);
  const [paymentTerms, setPaymentTerms] = useState(initialValues.paymentTerms);
  const [notes, setNotes] = useState(initialValues.notes);
  const [expiryDate, setExpiryDate] = useState(initialValues.expiryDate);

  useEffect(() => {
    if (state !== null) setPendingIntent(null);
  }, [state]);

  // Clear a stale server error message when the owner edits any item.
  const [dismissedState, setDismissedState] = useState<QuoteEditorState>(null);
  const visibleError = state?.error && state !== dismissedState ? state.error : undefined;
  const fieldErrors = state?.fieldErrors ?? {};
  const fieldError = (key: string) => fieldErrors[key]?.[0];

  const updateItem = (key: string, patch: Partial<EditorItemValues>) => {
    setDismissedState(state);
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const addItem = () => {
    setDismissedState(state);
    setItems((current) => [
      ...current,
      { key: nextItemKey(), description: "", quantity: "1", unitPrice: "" },
    ]);
  };

  const removeItem = (key: string) => {
    setDismissedState(state);
    setItems((current) => (current.length <= 1 ? current : current.filter((item) => item.key !== key)));
  };

  const totals = safeComputeQuoteTotals({
    items: items.map((item) => ({
      description: item.description || "Item",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
    discountPercentage,
    taxRate,
    advancePercentage,
  });

  const itemsJson = JSON.stringify(
    items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }))
  );

  const draftLabel = mode === "edit" ? (visibleError ? "Unsaved changes" : "Edit draft") : "New quotation";
  // draftLabel is used by the page; keep the variable referenced to avoid accidental removal.
  void draftLabel;

  return (
    <form ref={formRef} action={formAction} className="space-y-5" noValidate>
      {mode === "edit" && quotationId ? <input type="hidden" name="quotationId" value={quotationId} /> : null}
      <input type="hidden" name="items" value={itemsJson} />

      {visibleError ? (
        <FormAlert tone="error" className="lg:col-span-2">
          {visibleError}
        </FormAlert>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_356px]">
        <div className="space-y-5">
          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardHeader className="border-b border-slate-100 px-5 py-4">
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                Event &amp; customer
              </CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">Who the quote is for and where the event takes place.</p>
            </CardHeader>
            <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="clientName" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Client name <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="clientName"
                  name="clientName"
                  value={clientName}
                  onChange={(event) => {
                    setDismissedState(state);
                    setClientName(event.target.value);
                  }}
                  placeholder="Arun Kumar"
                  autoComplete="off"
                  maxLength={120}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("clientName"))}
                />
                <FieldError message={fieldError("clientName")} />
              </div>

              <div>
                <Label htmlFor="clientContact" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Client phone or email
                </Label>
                <Input
                  id="clientContact"
                  name="clientContact"
                  value={clientContact}
                  onChange={(event) => setClientContact(event.target.value)}
                  placeholder="+91 98765 43210 or arun@email.com"
                  autoComplete="off"
                  maxLength={160}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("clientContact"))}
                />
                <FieldError message={fieldError("clientContact")} />
              </div>

              <div>
                <Label htmlFor="eventName" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Event name <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="eventName"
                  name="eventName"
                  value={eventName}
                  onChange={(event) => setEventName(event.target.value)}
                  placeholder="Arun's Wedding"
                  autoComplete="off"
                  maxLength={160}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("eventName"))}
                />
                <FieldError message={fieldError("eventName")} />
              </div>

              <div>
                <Label htmlFor="eventDate" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Event date <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="eventDate"
                  name="eventDate"
                  type="date"
                  min={today}
                  value={eventDate}
                  onChange={(event) => setEventDate(event.target.value)}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("eventDate"))}
                />
                <FieldError message={fieldError("eventDate")} />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="eventVenue" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Event venue <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="eventVenue"
                  name="eventVenue"
                  value={eventVenue}
                  onChange={(event) => setEventVenue(event.target.value)}
                  placeholder="Leela Palace, MRC Nagar, Chennai"
                  autoComplete="off"
                  maxLength={240}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("eventVenue"))}
                />
                <FieldError message={fieldError("eventVenue")} />
              </div>
            </CardContent>
          </Card>

          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  Services &amp; pricing
                </CardTitle>
                <p className="mt-0.5 text-xs text-slate-500">Add each service with a quantity and unit price in rupees.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addItem}
                disabled={items.length >= 50}
                className="shrink-0 rounded-lg bg-white"
              >
                <Plus className="size-4" />
                Add service
              </Button>
            </CardHeader>
            <div className="p-3.5 sm:p-5">
              <div className="hidden grid-cols-[minmax(0,1fr)_96px_136px_120px_36px] gap-2.5 px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 md:grid">
                <span>Service description</span>
                <span>Qty</span>
                <span>Unit price (₹)</span>
                <span className="text-right">Amount</span>
                <span />
              </div>

              <div className="space-y-2.5">
                {items.map((item, index) => {
                  const line = safeComputeQuoteTotals({
                    items: [
                      {
                        description: item.description || "Item",
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                      },
                    ],
                    discountPercentage: "0",
                    taxRate: "0",
                    advancePercentage: "0",
                  });
                  const lineTotal = line?.subtotalMinor;
                  const itemDescriptionError = fieldError(`items.${index}.description`);
                  const itemQuantityError = fieldError(`items.${index}.quantity`);
                  const itemPriceError = fieldError(`items.${index}.unitPrice`);

                  return (
                    <div
                      key={item.key}
                      className={cn(
                        "grid gap-3 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 md:grid-cols-[minmax(0,1fr)_96px_136px_120px_36px] md:items-start md:gap-2.5 md:p-2.5"
                      )}
                    >
                      <div>
                        <Label htmlFor={`item-desc-${item.key}`} className="mb-1.5 text-xs font-medium text-slate-600 md:sr-only">
                          Service description <span className="text-rose-500">*</span>
                        </Label>
                        <Input
                          id={`item-desc-${item.key}`}
                          value={item.description}
                          onChange={(event) => updateItem(item.key, { description: event.target.value })}
                          placeholder={index === 0 ? "Stage decoration" : "Entrance decoration"}
                          maxLength={300}
                          className="h-10 rounded-lg border-slate-300 bg-white text-sm shadow-xs"
                          aria-invalid={Boolean(itemDescriptionError)}
                        />
                        <FieldError message={itemDescriptionError} />
                      </div>

                      <div>
                        <Label htmlFor={`item-qty-${item.key}`} className="mb-1.5 text-xs font-medium text-slate-600 md:sr-only">
                          Quantity <span className="text-rose-500">*</span>
                        </Label>
                        <Input
                          id={`item-qty-${item.key}`}
                          value={item.quantity}
                          onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                          inputMode="decimal"
                          placeholder="1"
                          className="h-10 rounded-lg border-slate-300 bg-white text-sm shadow-xs tabular-nums"
                          aria-invalid={Boolean(itemQuantityError)}
                        />
                        <FieldError message={itemQuantityError} />
                      </div>

                      <div>
                        <Label htmlFor={`item-price-${item.key}`} className="mb-1.5 text-xs font-medium text-slate-600 md:sr-only">
                          Unit price (₹) <span className="text-rose-500">*</span>
                        </Label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">₹</span>
                          <Input
                            id={`item-price-${item.key}`}
                            value={item.unitPrice}
                            onChange={(event) => updateItem(item.key, { unitPrice: event.target.value })}
                            inputMode="decimal"
                            placeholder="35000"
                            className="h-10 rounded-lg border-slate-300 bg-white pl-7 text-sm shadow-xs tabular-nums"
                            aria-invalid={Boolean(itemPriceError)}
                          />
                        </div>
                        <FieldError message={itemPriceError} />
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5 md:justify-end md:border-0 md:pt-2.5">
                        <span className="text-xs text-slate-500 md:hidden">Amount</span>
                        <span className="text-sm font-semibold text-slate-900 tabular-nums">
                          {typeof lineTotal === "number" ? formatINR(lineTotal) : "—"}
                        </span>
                      </div>

                      <div className="flex justify-end md:justify-center md:pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeItem(item.key)}
                          disabled={items.length <= 1}
                          aria-label={`Remove item ${index + 1}`}
                          title={items.length <= 1 ? "At least one service is required" : "Remove service"}
                          className="size-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <FieldError message={fieldError("items")} />
            </div>
          </Card>

          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardHeader className="border-b border-slate-100 px-5 py-4">
              <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                Discount, tax &amp; payment terms
              </CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">
                One flat tax rate applies to the whole quotation. Tax defaults to 0% — add it only if it applies.
              </p>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="discountPercentage" className="mb-1.5 text-[13px] font-medium text-slate-800">
                    Discount
                  </Label>
                  <div className="relative">
                    <Input
                      id="discountPercentage"
                      name="discountPercentage"
                      value={discountPercentage}
                      onChange={(event) => setDiscountPercentage(event.target.value)}
                      inputMode="decimal"
                      placeholder="0"
                      className={`${inputClass} pr-8 tabular-nums`}
                      aria-invalid={Boolean(fieldError("discountPercentage"))}
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
                  </div>
                  <FieldError message={fieldError("discountPercentage")} />
                </div>

                <div>
                  <Label htmlFor="taxRate" className="mb-1.5 text-[13px] font-medium text-slate-800">
                    Tax rate
                  </Label>
                  <div className="relative">
                    <Input
                      id="taxRate"
                      name="taxRate"
                      value={taxRate}
                      onChange={(event) => setTaxRate(event.target.value)}
                      inputMode="decimal"
                      placeholder="0"
                      className={`${inputClass} pr-8 tabular-nums`}
                      aria-invalid={Boolean(fieldError("taxRate"))}
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
                  </div>
                  <FieldError message={fieldError("taxRate")} />
                </div>

                <div>
                  <Label htmlFor="advancePercentage" className="mb-1.5 text-[13px] font-medium text-slate-800">
                    Required advance
                  </Label>
                  <div className="relative">
                    <Input
                      id="advancePercentage"
                      name="advancePercentage"
                      value={advancePercentage}
                      onChange={(event) => setAdvancePercentage(event.target.value)}
                      inputMode="decimal"
                      placeholder="0"
                      className={`${inputClass} pr-8 tabular-nums`}
                      aria-invalid={Boolean(fieldError("advancePercentage"))}
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
                  </div>
                  <FieldError message={fieldError("advancePercentage")} />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="paymentTerms" className="mb-1.5 text-[13px] font-medium text-slate-800">
                    Payment terms <span className="text-rose-500">*</span>
                  </Label>
                  <Textarea
                    id="paymentTerms"
                    name="paymentTerms"
                    value={paymentTerms}
                    onChange={(event) => setPaymentTerms(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder="50% advance to confirm the booking. Balance before the event."
                    className="min-h-[104px] rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-6 shadow-xs"
                    aria-invalid={Boolean(fieldError("paymentTerms"))}
                  />
                  <FieldError message={fieldError("paymentTerms")} />
                </div>

                <div>
                  <Label htmlFor="notes" className="mb-1.5 text-[13px] font-medium text-slate-800">
                    Notes for the customer
                  </Label>
                  <Textarea
                    id="notes"
                    name="notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder="Includes setup and teardown. Final design subject to venue rules."
                    className="min-h-[104px] rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-6 shadow-xs"
                    aria-invalid={Boolean(fieldError("notes"))}
                  />
                  <FieldError message={fieldError("notes")} />
                </div>
              </div>

              <div className="max-w-[220px]">
                <Label htmlFor="expiryDate" className="mb-1.5 text-[13px] font-medium text-slate-800">
                  Quotation expiry date <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="expiryDate"
                  name="expiryDate"
                  type="date"
                  min={today}
                  value={expiryDate}
                  onChange={(event) => setExpiryDate(event.target.value)}
                  className={inputClass}
                  aria-invalid={Boolean(fieldError("expiryDate"))}
                />
                <FieldError message={fieldError("expiryDate")} />
                <p className="mt-1.5 text-xs leading-5 text-slate-500">
                  Customers can accept through the end of this date (India time). Default is 15 days.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-24">
          <Card className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_14px_36px_-28px_rgba(15,27,51,0.35)]">
            <CardHeader className="border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white px-5 py-4">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <ReceiptIndianRupee className="size-4" />
                </span>
                <CardTitle className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                  Financial summary
                </CardTitle>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Live preview in INR. QuoteFlow recalculates on save.</p>
            </CardHeader>
            <CardContent className="p-5">
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Subtotal</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {totals ? formatINR(totals.subtotalMinor) : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    Discount
                    {percentBp(discountPercentage) !== null ? (
                      <span className="ml-1 text-xs text-slate-400">({formatQuantity(discountPercentage || "0")}%)</span>
                    ) : null}
                  </dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {totals ? `− ${formatINR(totals.discountAmountMinor)}` : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-dashed border-slate-200 pt-2.5">
                  <dt className="text-slate-600">Taxable amount</dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {totals ? formatINR(totals.taxableAmountMinor) : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    Tax
                    {percentBp(taxRate) !== null ? (
                      <span className="ml-1 text-xs text-slate-400">({formatQuantity(taxRate || "0")}%)</span>
                    ) : null}
                  </dt>
                  <dd className="font-medium text-slate-900 tabular-nums">
                    {totals ? formatINR(totals.taxAmountMinor) : "—"}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl bg-slate-950 px-4 py-3.5 text-white">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-slate-400">Grand total</p>
                <p className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
                  {totals ? formatINR(totals.grandTotalMinor) : "—"}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-3">
                <div>
                  <p className="text-xs font-medium text-blue-900">Required advance</p>
                  {percentBp(advancePercentage) !== null ? (
                    <p className="mt-0.5 text-[11px] text-blue-700/80">{formatQuantity(advancePercentage || "0")}% of grand total</p>
                  ) : null}
                </div>
                <p className="text-base font-semibold text-blue-950 tabular-nums">
                  {totals ? formatINR(totals.requiredAdvanceMinor) : "—"}
                </p>
              </div>

              {!totals ? (
                <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-amber-700">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  Enter a valid description, quantity and unit price for every service to see totals.
                </p>
              ) : null}

              <div className="mt-5 space-y-2.5">
                <EditorSubmitButton
                  intent={mode === "edit" ? "publish" : "save"}
                  pendingIntent={pendingIntent}
                  pendingLabel={mode === "edit" ? "Publishing…" : "Saving…"}
                  onClickIntent={setPendingIntent}
                  className="h-11 w-full rounded-xl text-[14.5px] shadow-[0_8px_20px_-9px_rgba(37,99,235,0.9)]"
                >
                  {mode === "edit" ? (
                    <>
                      <Send className="size-4" />
                      Save &amp; publish
                    </>
                  ) : (
                    <>
                      <Save className="size-4" />
                      Save draft
                    </>
                  )}
                </EditorSubmitButton>

                <EditorSubmitButton
                  intent={mode === "edit" ? "save" : "publish"}
                  pendingIntent={pendingIntent}
                  pendingLabel={mode === "edit" ? "Saving…" : "Publishing…"}
                  onClickIntent={setPendingIntent}
                  variant="outline"
                  className="h-10 w-full rounded-xl bg-white"
                >
                  {mode === "edit" ? (
                    <>
                      <Save className="size-4" />
                      Save draft only
                    </>
                  ) : (
                    <>
                      <Send className="size-4" />
                      Save &amp; publish
                    </>
                  )}
                </EditorSubmitButton>
              </div>

              <p className="mt-3.5 text-center text-[11.5px] leading-5 text-slate-500">
                {mode === "edit"
                  ? "Publishing locks the content and creates a public customer link."
                  : "Publishing creates a secure customer link. You can still edit while it is a draft."}
              </p>
            </CardContent>
          </Card>
        </aside>
      </div>
    </form>
  );
}
