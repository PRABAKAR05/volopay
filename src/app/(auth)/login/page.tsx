import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const initialError =
    params.error === "auth" ? "That sign-in link was invalid or expired. Please sign in again." : undefined;

  return (
    <div>
      <div className="mb-8">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Welcome back</p>
        <h2 className="text-[28px] font-semibold tracking-[-0.035em] text-slate-950">Sign in to QuoteFlow</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Manage quotations, confirm bookings and track payments for your event business.
        </p>
      </div>
      <LoginForm next={next} initialError={initialError} />
    </div>
  );
}
