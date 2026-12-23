"use server";

import { redirect } from "next/navigation";
import { ensureProfileForUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { consumeRateLimit, getClientIp } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signInSchema, signUpSchema } from "@/lib/validation";
import { headers } from "next/headers";

export type AuthActionState = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
} | null;

function safeNextPath(raw: FormDataEntryValue | null): string {
  if (typeof raw !== "string") return "/dashboard";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  if (raw.startsWith("/login") || raw.startsWith("/signup")) return "/dashboard";
  return raw;
}

function firstErrors(issues: Array<{ path: PropertyKey[]; message: string }>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form";
    out[key] = [...(out[key] ?? []), issue.message];
  }
  return out;
}

export async function signInAction(_prev: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: firstErrors(parsed.error.issues) };
  }

  try {
    const ip = getClientIp(await headers());
    const limit = await consumeRateLimit("auth-signin-ip", ip, 30, 300);
    if (!limit.allowed) {
      return { error: "Too many sign-in attempts. Please wait a few minutes and try again." };
    }
  } catch {
    // Do not block sign-in if the auxiliary rate limiter is unavailable.
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: "Incorrect email or password. Please try again." };
  }

  try {
    await ensureProfileForUser(data.user);
  } catch {
    // The database trigger normally creates the profile. The authenticated layout retries.
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signUpAction(_prev: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    fullName: formData.get("fullName"),
    businessName: formData.get("businessName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: firstErrors(parsed.error.issues) };
  }

  try {
    const ip = getClientIp(await headers());
    const limit = await consumeRateLimit("auth-signup-ip", ip, 10, 3600);
    if (!limit.allowed) {
      return { error: "Too many sign-up attempts. Please try again later." };
    }
  } catch {
    // Continue; Supabase Auth also rate-limits sign-ups.
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
        business_name: parsed.data.businessName,
      },
      emailRedirectTo: `${getAppUrl()}/auth/callback?next=/dashboard`,
    },
  });

  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("already") || message.includes("registered") || message.includes("exists")) {
      return { error: "An account with this email already exists. Sign in instead." };
    }
    if (message.includes("rate") || message.includes("limit")) {
      return { error: "Too many attempts right now. Please try again in a few minutes." };
    }
    return { error: "Could not create your account. Check your details and try again." };
  }

  if (data.user) {
    try {
      await ensureProfileForUser(data.user);
    } catch {
      // Profile creation is retried automatically at first authenticated load.
    }
  }

  if (data.session) {
    redirect("/dashboard");
  }

  return {
    message: "Account created. Check your email for a confirmation link, then sign in.",
  };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
