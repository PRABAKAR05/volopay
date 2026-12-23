import { NextResponse } from "next/server";
import { ensureProfileForUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const appUrl = getAppUrl();

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth", appUrl));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(new URL("/login?error=auth", appUrl));
  }

  try {
    await ensureProfileForUser(data.user);
  } catch {
    // Authenticated layout retries profile onboarding.
  }

  return NextResponse.redirect(new URL(next, appUrl));
}
