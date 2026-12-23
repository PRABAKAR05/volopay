import Link from "next/link";
import { BrandMark } from "@/components/brand";
import { CheckCircle2, Sparkles } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <aside className="relative hidden overflow-hidden bg-[#0a1830] lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        <div className="app-grid-bg absolute inset-0 opacity-40" aria-hidden="true" />
        <div
          className="absolute -right-28 top-24 size-[420px] rounded-full bg-blue-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 -left-16 size-[380px] rounded-full bg-emerald-400/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex items-center gap-2.5">
          <BrandMark className="ring-1 ring-white/20" />
          <div className="flex flex-col leading-none">
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-white">QuoteFlow</span>
            <span className="mt-1 text-[10.5px] font-medium uppercase tracking-[0.16em] text-blue-200/70">
              Event quotations
            </span>
          </div>
          <span className="ml-2 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-blue-100/70">
            Claude-connected
          </span>
        </div>

        <div className="relative max-w-[500px]">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-blue-100">
            <Sparkles className="size-3.5 text-blue-300" />
            Claude does the thinking. QuoteFlow runs the business.
          </p>
          <h1 className="text-balance text-[40px] font-semibold leading-[1.08] tracking-[-0.045em] text-white xl:text-[48px]">
            From quotation to confirmed event booking.
          </h1>
          <p className="mt-5 max-w-[440px] text-[15px] leading-7 text-slate-300/90">
            Your assistant drafts professional quotes through MCP. QuoteFlow stores them, calculates every rupee,
            collects customer acceptance, protects your event dates and tracks advance payments.
          </p>

          <div className="mt-9 rounded-2xl border border-white/10 bg-white/[0.06] p-4 shadow-2xl shadow-black/20 backdrop-blur-sm">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-200/65">Sample quotation</p>
                <p className="mt-1 text-sm font-medium text-white">Arun&apos;s Wedding · 14 Feb 2027</p>
              </div>
              <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2.5 py-1 text-[10px] font-semibold text-amber-200">
                Draft
              </span>
            </div>
            <div className="space-y-2.5 pt-3.5 text-[13px]">
              <div className="flex justify-between text-slate-300">
                <span>Stage, entrance, lighting &amp; flowers</span>
                <span className="tabular-nums text-slate-200">₹60,000.00</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Discount (10%)</span>
                <span className="tabular-nums">−₹6,000.00</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Tax (18%)</span>
                <span className="tabular-nums">₹9,720.00</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-3 text-white">
                <span className="font-medium">Grand total</span>
                <span className="text-base font-semibold tabular-nums">₹63,720.00</span>
              </div>
            </div>
          </div>

          <ul className="mt-7 grid gap-2.5 text-[13px] text-slate-300">
            {[
              "Server-calculated pricing. Claude never supplies the totals.",
              "Customer acceptance through a secure public link.",
              "One confirmed event per date, enforced by PostgreSQL.",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-300" />
                {line}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-400/80">
          Built for event decorators, caterers and small event service businesses in India.
        </p>
      </aside>

      <main className="flex min-h-dvh flex-col bg-white">
        <div className="flex items-center justify-between px-5 py-5 lg:hidden">
          <Link href="/login" className="inline-flex items-center gap-2.5">
            <BrandMark />
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-slate-950">QuoteFlow</span>
          </Link>
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-blue-700">
            Event quotations
          </span>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-10 pt-2 sm:px-8 lg:px-12 lg:py-12">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
        <div className="hidden px-8 pb-6 text-center text-xs text-slate-400 lg:block">
          Secure authentication by Supabase · Business timezone: Asia/Kolkata
        </div>
      </main>
    </div>
  );
}
