import Link from "next/link";
import { FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-blue-600 text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.75)]",
        className
      )}
      aria-hidden="true"
    >
      <FileCheck2 className="size-[19px]" strokeWidth={2.2} />
      <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
    </span>
  );
}

export function Brand({
  href = "/dashboard",
  subtitle = "Event quotations",
  className,
  compact = false,
}: {
  href?: string;
  subtitle?: string | null;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50", className)}>
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-semibold tracking-[-0.025em] text-slate-950">QuoteFlow</span>
        {!compact && subtitle ? (
          <span className="mt-1 text-[10.5px] font-medium uppercase tracking-[0.14em] text-slate-500">{subtitle}</span>
        ) : null}
      </span>
    </Link>
  );
}
