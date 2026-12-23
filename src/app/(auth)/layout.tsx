import Link from "next/link";
import { BrandMark } from "@/components/brand";
import { CheckCircle2 } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <aside className="hidden bg-foreground lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        <div className="flex items-center gap-2.5">
          <BrandMark className="ring-1 ring-white/20" />
          <div className="flex flex-col leading-none">
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-white">QuoteFlow</span>
            <span className="mt-1 text-[11px] font-medium text-white/60">
              Event quotations
            </span>
          </div>
        </div>

        <div className="max-w-[500px]">
          <p className="mb-4 text-sm font-medium text-white/65">Event-business operations, kept exact.</p>
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.045em] text-white xl:text-[48px]">
            From quotation to confirmed event booking.
          </h1>
          <p className="mt-5 max-w-[440px] text-[15px] leading-7 text-slate-300/90">
            Your assistant drafts professional quotes through MCP. QuoteFlow stores them, calculates every rupee,
            collects customer acceptance, protects your event dates and tracks advance payments.
          </p>

          <div className="mt-9 border-y border-white/15 py-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-medium text-white/60">Sample quotation</p>
                <p className="mt-1 text-sm font-medium text-white">Arun&apos;s Wedding, 14 Feb 2027</p>
              </div>
              <span className="text-xs font-medium text-amber-200">Draft</span>
            </div>
            <div className="space-y-2.5 pt-3.5 text-[13px]">
              <div className="flex justify-between text-slate-300">
                <span>Stage, entrance, lighting &amp; flowers</span>
                <span className="tabular-nums text-slate-200">₹60,000.00</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Discount (10%)</span>
                <span className="tabular-nums">−₹6,000.00</span>
              </div>
              <div className="flex justify-between text-slate-300">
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

        <p className="text-xs text-white/50">
          Built for event decorators, caterers and small event service businesses in India.
        </p>
      </aside>

      <main className="flex min-h-dvh flex-col bg-card">
        <div className="flex items-center justify-between px-5 py-5 lg:hidden">
          <Link href="/login" className="inline-flex items-center gap-2.5">
            <BrandMark />
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-foreground">QuoteFlow</span>
          </Link>
          <span className="text-xs font-medium text-muted-foreground">
            Event quotations
          </span>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-10 pt-2 sm:px-8 lg:px-12 lg:py-12">
          <div className="w-full max-w-[420px]">{children}</div>
        </div>
        <div className="hidden px-8 pb-6 text-center text-xs text-muted-foreground lg:block">
          Secure authentication by Supabase. Business timezone: Asia/Kolkata
        </div>
      </main>
    </div>
  );
}
