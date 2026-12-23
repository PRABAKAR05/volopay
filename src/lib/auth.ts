import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ProfileRow } from "@/lib/types";

export const SAFE_PROFILE_COLUMNS =
  "id, business_name, full_name, email, mcp_token_last4, mcp_token_created_at, mcp_last_used_at, mcp_last_tool, created_at, updated_at";

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

/** Ensures a profile exists for an authenticated user. Idempotent; safe to call repeatedly. */
export async function ensureProfileForUser(user: User): Promise<void> {
  const admin = createAdminClient();
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    (typeof metadata.full_name === "string" && metadata.full_name.trim()) ||
    (typeof metadata.name === "string" && metadata.name.trim()) ||
    user.email?.split("@")[0] ||
    "Business owner";
  const businessName =
    (typeof metadata.business_name === "string" && metadata.business_name.trim()) || "My Business";

  const { error } = await admin.from("profiles").upsert(
    {
      id: user.id,
      full_name: String(fullName).slice(0, 120),
      business_name: String(businessName).slice(0, 120),
      email: user.email ?? `${user.id}@users.local`,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (error) {
    throw new Error(`Could not ensure profile: ${error.message}`);
  }
}

export const getCurrentProfile = cache(async (): Promise<ProfileRow | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select(SAFE_PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  if (data) return data as ProfileRow;

  // First authenticated onboarding fallback if the auth trigger did not run.
  await ensureProfileForUser(user);
  const retry = await admin.from("profiles").select(SAFE_PROFILE_COLUMNS).eq("id", user.id).maybeSingle();
  if (retry.error) throw new Error(`Could not load profile: ${retry.error.message}`);
  return (retry.data as ProfileRow | null) ?? null;
});

/** Page-level guard. Redirects unauthenticated visitors to /login. */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireProfile(): Promise<{ user: User; profile: ProfileRow }> {
  const user = await requireUser();
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  return { user, profile };
}
