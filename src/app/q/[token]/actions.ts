"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { acceptPublicQuotation } from "@/lib/quotes";
import { consumeRateLimit, getClientIp } from "@/lib/security";
import { acceptQuoteSchema } from "@/lib/validation";

export type AcceptActionState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
} | null;

const TOKEN_RE = /^[0-9a-f]{64}$/;

function firstErrors(issues: Array<{ path: PropertyKey[]; message: string }>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    out[key] = [...(out[key] ?? []), issue.message];
  }
  return out;
}

export async function acceptQuoteAction(_prev: AcceptActionState, formData: FormData): Promise<AcceptActionState> {
  const token = String(formData.get("token") ?? "");
  if (!TOKEN_RE.test(token)) {
    return { ok: false, error: "This quotation link is invalid." };
  }

  // Honeypot: real customers never see or fill this field.
  if (String(formData.get("company_website") ?? "").trim() !== "") {
    return { ok: false, error: "Could not accept this quotation. Please try again." };
  }

  const parsed = acceptQuoteSchema.safeParse({
    customerName: formData.get("customerName"),
    confirmed: formData.get("confirmed"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: firstErrors(parsed.error.issues),
    };
  }

  try {
    const ip = getClientIp(await headers());
    const ipLimit = await consumeRateLimit("public-accept-ip", ip, 12, 600);
    if (!ipLimit.allowed) {
      return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
    }
    const tokenLimit = await consumeRateLimit("public-accept-token", token, 30, 3600);
    if (!tokenLimit.allowed) {
      return { ok: false, error: "Too many attempts for this quotation. Please try again later." };
    }
  } catch {
    return { ok: false, error: "Acceptance is temporarily unavailable. Please try again in a moment." };
  }

  try {
    const result = await acceptPublicQuotation(token, parsed.data.customerName);
    if (!result.ok) {
      return { ok: false, error: result.message };
    }
    revalidatePath(`/q/${token}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not accept the quotation right now. Please try again." };
  }
}
