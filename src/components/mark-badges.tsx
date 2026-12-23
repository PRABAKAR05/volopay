import { Ban, CalendarCheck2, CalendarX2, CheckCircle2, Clock3, FilePenLine, Send, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BookingStatus, QuotationStatus } from "@/lib/types";

const QUOTE_STYLES: Record<QuotationStatus, { label: string; className: string; icon: typeof FilePenLine }> = {
  DRAFT: {
    label: "Draft",
    className: "border-border bg-muted text-foreground",
    icon: FilePenLine,
  },
  PUBLISHED: {
    label: "Awaiting customer",
    className: "border-[var(--color-gold)]/30 bg-[var(--color-gold-wash)] text-[var(--color-gold)]",
    icon: Send,
  },
  ACCEPTED: {
    label: "Accepted",
    className: "border-primary/25 bg-accent text-primary",
    icon: CheckCircle2,
  },
  EXPIRED: {
    label: "Expired",
    className: "border-border bg-card text-muted-foreground",
    icon: Clock3,
  },
  CANCELLED: {
    label: "Cancelled",
    className: "border-destructive/25 bg-[var(--color-red-wash)] text-destructive",
    icon: Ban,
  },
};

export function QuoteStatusBadge({ status, className }: { status: QuotationStatus; className?: string }) {
  const config = QUOTE_STYLES[status];
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold", config.className, className)}>
      <Icon className="size-3!" />
      {config.label}
    </Badge>
  );
}

const BOOKING_STYLES: Record<BookingStatus, { label: string; className: string; icon: typeof CalendarCheck2 }> = {
  CONFIRMED: {
    label: "Booking confirmed",
    className: "border-primary/25 bg-accent text-primary",
    icon: CalendarCheck2,
  },
  CANCELLED: {
    label: "Booking cancelled",
    className: "border-destructive/25 bg-[var(--color-red-wash)] text-destructive",
    icon: CalendarX2,
  },
};

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const config = BOOKING_STYLES[status];
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 rounded-[var(--radius-control)] px-2.5 text-[11.5px] font-semibold", config.className, className)}>
      <Icon className="size-3!" />
      {config.label}
    </Badge>
  );
}

export function SourceBadge({ source, className }: { source: "manual" | "claude_mcp"; className?: string }) {
  if (source === "claude_mcp") {
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-primary/25 bg-accent px-2.5 py-1 text-[11px] font-semibold text-primary", className)}>
        <span className="font-mono text-[10px]" aria-hidden="true">MCP</span>
        Created via MCP
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground", className)}>
      <UserRound className="size-3" />
      Manual entry
    </span>
  );
}
