import Link from "next/link";
import { FileCheck2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-primary text-primary-foreground shadow-[var(--shadow-raised)]",
        className
      )}
      aria-hidden="true"
    >
      <FileCheck2 className="size-[19px]" strokeWidth={2.2} />
    </span>
  );
}

export function Brand({
  href = "/dashboard",
  subtitle = "Event quotations",
  className,
  compact = false,
  inverted = false,
}: {
  href?: string;
  subtitle?: string | null;
  className?: string;
  compact?: boolean;
  inverted?: boolean;
}) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5 rounded-[var(--radius-control)] outline-none", className)}>
      <BrandMark />
      <span className="flex flex-col leading-none">
        <span className={cn("text-[17px] font-semibold tracking-[-0.025em]", inverted ? "text-primary-foreground" : "text-foreground")}>QuoteFlow</span>
        {!compact && subtitle ? (
          <span className={cn("mt-1 text-[11px] font-medium", inverted ? "text-primary-foreground/65" : "text-muted-foreground")}>{subtitle}</span>
        ) : null}
      </span>
    </Link>
  );
}
