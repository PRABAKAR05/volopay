"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { indiaToday } from "@/lib/dates";
import { MoneyError, parseRupeesToPaise } from "@/lib/money";
import {
  QuoteFlowError,
  cancelBooking,
  cancelQuote,
  confirmBooking,
  createQuoteDraft,
  formValuesToDraftInput,
  publishQuote,
  recordPayment,
  revokePublishedQuote,
  updateQuoteDraft,
} from "@/lib/quotes";
import type { PaymentMethod } from "@/lib/types";
import { makeQuoteFormSchema, paymentFormSchema } from "@/lib/validation";

export type QuoteEditorState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
} | null;

export type PaymentActionState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  message?: string;
} | null;

function firstErrors(issues: Array<{ path: PropertyKey[]; message: string }>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    out[key] = [...(out[key] ?? []), issue.message];
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeReturnPath(raw: FormDataEntryValue | null, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  if (raw === "/bookings" || raw === "/dashboard") return raw;
  if (/^\/quotes\/[0-9a-f-]{36}$/i.test(raw)) return raw;
  return fallback;
}

function redirectWithQuery(path: string, key: "notice" | "error", value: string): never {
  const separator = path.includes("?") ? "&" : "?";
  redirect(`${path}${separator}${key}=${encodeURIComponent(value)}`);
}

function parseItems(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string") return [];
  if (raw.length > 200_000) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function createQuoteAction(_prev: QuoteEditorState, formData: FormData): Promise<QuoteEditorState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/quotes/new");

  const intent = formData.get("intent") === "publish" ? "publish" : "save";
  const parsed = makeQuoteFormSchema(indiaToday()).safeParse({
    clientName: formData.get("clientName"),
    clientContact: formData.get("clientContact") ?? undefined,
    eventName: formData.get("eventName"),
    eventDate: formData.get("eventDate"),
    eventVenue: formData.get("eventVenue"),
    items: parseItems(formData.get("items")),
    discountPercentage: formData.get("discountPercentage"),
    taxRate: formData.get("taxRate"),
    advancePercentage: formData.get("advancePercentage"),
    paymentTerms: formData.get("paymentTerms"),
    notes: formData.get("notes") ?? undefined,
    expiryDate: formData.get("expiryDate"),
  });

  if (!parsed.success) {
    return {
      error: "Please fix the highlighted fields before saving.",
      fieldErrors: firstErrors(parsed.error.issues),
    };
  }

  let quoteId: string;
  try {
    const created = await createQuoteDraft(user.id, formValuesToDraftInput(parsed.data), "manual");
    quoteId = created.id;
    if (intent === "publish") {
      await publishQuote(user.id, quoteId);
    }
  } catch (error) {
    if (error instanceof QuoteFlowError || error instanceof MoneyError) {
      return { error: error.message };
    }
    return { error: "Could not save the quotation. Please try again." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  redirect(`/quotes/${quoteId}?${intent === "publish" ? "published=1" : "created=1"}`);
}

export async function updateQuoteAction(_prev: QuoteEditorState, formData: FormData): Promise<QuoteEditorState> {
  const user = await getCurrentUser();
  const quotationId = String(formData.get("quotationId") ?? "");
  if (!user) redirect("/login");
  if (!UUID_RE.test(quotationId)) return { error: "Quotation not found." };

  const intent = formData.get("intent") === "publish" ? "publish" : "save";
  const parsed = makeQuoteFormSchema(indiaToday()).safeParse({
    clientName: formData.get("clientName"),
    clientContact: formData.get("clientContact") ?? undefined,
    eventName: formData.get("eventName"),
    eventDate: formData.get("eventDate"),
    eventVenue: formData.get("eventVenue"),
    items: parseItems(formData.get("items")),
    discountPercentage: formData.get("discountPercentage"),
    taxRate: formData.get("taxRate"),
    advancePercentage: formData.get("advancePercentage"),
    paymentTerms: formData.get("paymentTerms"),
    notes: formData.get("notes") ?? undefined,
    expiryDate: formData.get("expiryDate"),
  });

  if (!parsed.success) {
    return {
      error: "Please fix the highlighted fields before saving.",
      fieldErrors: firstErrors(parsed.error.issues),
    };
  }

  try {
    await updateQuoteDraft(user.id, quotationId, formValuesToDraftInput(parsed.data));
    if (intent === "publish") {
      await publishQuote(user.id, quotationId);
    }
  } catch (error) {
    if (error instanceof QuoteFlowError || error instanceof MoneyError) {
      return { error: error.message };
    }
    return { error: "Could not save the quotation. Please try again." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  revalidatePath(`/quotes/${quotationId}`);
  redirect(`/quotes/${quotationId}?${intent === "publish" ? "published=1" : "saved=1"}`);
}

export async function revokeQuoteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const quotationId = String(formData.get("quotationId") ?? "");
  if (!UUID_RE.test(quotationId)) redirect("/dashboard");
  const returnTo = safeReturnPath(`/quotes/${quotationId}`, `/quotes/${quotationId}`);

  try {
    await revokePublishedQuote(user.id, quotationId);
  } catch (error) {
    redirectWithQuery(returnTo, "error", error instanceof QuoteFlowError ? error.code : "REQUEST_FAILED");
  }
  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  revalidatePath(returnTo);
  redirectWithQuery(returnTo, "notice", "revoked");
}

export async function cancelQuoteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const quotationId = String(formData.get("quotationId") ?? "");
  if (!UUID_RE.test(quotationId)) redirect("/dashboard");
  const returnTo = safeReturnPath(`/quotes/${quotationId}`, `/quotes/${quotationId}`);

  try {
    await cancelQuote(user.id, quotationId);
  } catch (error) {
    redirectWithQuery(returnTo, "error", error instanceof QuoteFlowError ? error.code : "REQUEST_FAILED");
  }
  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  revalidatePath("/quotes/new");
  revalidatePath(returnTo);
  redirectWithQuery(returnTo, "notice", "quotation_cancelled");
}

export async function confirmBookingAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const quotationId = String(formData.get("quotationId") ?? "");
  if (!UUID_RE.test(quotationId)) redirect("/dashboard");
  const fallback = `/quotes/${quotationId}`;
  const returnTo = safeReturnPath(formData.get("returnTo"), fallback);

  let outcome;
  try {
    outcome = await confirmBooking(user.id, quotationId);
  } catch (error) {
    redirectWithQuery(returnTo, "error", error instanceof QuoteFlowError ? error.code : "REQUEST_FAILED");
  }

  if (!outcome.ok) {
    redirectWithQuery(returnTo, "error", outcome.error);
  }

  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  revalidatePath(fallback);
  redirectWithQuery(returnTo, "notice", outcome.alreadyConfirmed ? "booking_already_confirmed" : "booking_confirmed");
}

export async function cancelBookingAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const bookingId = String(formData.get("bookingId") ?? "");
  if (!UUID_RE.test(bookingId)) redirect("/bookings");
  const returnTo = safeReturnPath(formData.get("returnTo"), "/bookings");

  let outcome;
  try {
    outcome = await cancelBooking(user.id, bookingId);
  } catch (error) {
    redirectWithQuery(returnTo, "error", error instanceof QuoteFlowError ? error.code : "REQUEST_FAILED");
  }

  if (!outcome.ok) {
    redirectWithQuery(returnTo, "error", outcome.error === "NOT_FOUND" ? "NOT_FOUND" : "REQUEST_FAILED");
  }

  revalidatePath("/dashboard");
  revalidatePath("/bookings");
  if (returnTo.startsWith("/quotes/")) revalidatePath(returnTo);
  redirectWithQuery(returnTo, "notice", "booking_cancelled");
}

export async function recordPaymentAction(_prev: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const quotationId = String(formData.get("quotationId") ?? "");
  if (!UUID_RE.test(quotationId)) return { ok: false, error: "Quotation not found." };

  const parsed = paymentFormSchema.safeParse({
    amount: formData.get("amount"),
    paymentDate: formData.get("paymentDate"),
    paymentMethod: formData.get("paymentMethod"),
    referenceNote: formData.get("referenceNote") ?? undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the highlighted fields.",
      fieldErrors: firstErrors(parsed.error.issues),
    };
  }

  if (parsed.data.paymentDate > indiaToday()) {
    return {
      ok: false,
      fieldErrors: { paymentDate: ["Payment date cannot be in the future."] },
    };
  }

  let amountMinor: number;
  try {
    amountMinor = parseRupeesToPaise(parsed.data.amount, "Amount");
  } catch (error) {
    return {
      ok: false,
      fieldErrors: { amount: [error instanceof MoneyError ? error.message : "Enter a valid amount."] },
    };
  }

  if (amountMinor <= 0) {
    return { ok: false, fieldErrors: { amount: ["Enter an amount greater than zero."] } };
  }

  try {
    const result = await recordPayment(user.id, quotationId, {
      amountMinor,
      paymentDate: parsed.data.paymentDate,
      paymentMethod: parsed.data.paymentMethod as PaymentMethod,
      referenceNote: parsed.data.referenceNote ?? null,
    });
    if (!result.ok) {
      return { ok: false, error: result.message };
    }
    revalidatePath("/dashboard");
    revalidatePath("/bookings");
    revalidatePath(`/quotes/${quotationId}`);
    return { ok: true, message: "Payment recorded." };
  } catch (error) {
    if (error instanceof QuoteFlowError) return { ok: false, error: error.message };
    return { ok: false, error: "Could not record the payment. Please try again." };
  }
}
