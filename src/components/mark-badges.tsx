import { Ban, CalendarCheck2, CalendarX2, CheckCircle2, Clock3, FilePenLine, Send, Sparkles, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BookingStatus, QuotationStatus } from "@/lib/types";

const QUOTE_STYLES: Record<QuotationStatus, { label: string; className: string; icon: typeof FilePenLine }> = {
  DRAFT: {
    label: "Draft",
    className: "border-slate-200 bg-slate-100 text-slate-700",
    icon: FilePenLine,
  },
  PUBLISHED: {
    label: "Awaiting customer",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    icon: Send,
  },
  ACCEPTED: {
    label: "Accepted",
    className: "border-sky-200 bg-sky-50 text-sky-800",
    icon: CheckCircle2,
  },
  EXPIRED: {
    label: "Expired",
    className: "border-slate-200 bg-white text-slate-500",
    icon: Clock3,
  },
  CANCELLED: {
    label: "Cancelled",
    className: "border-rose-200 bg-rose-50 text-rose-700",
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
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CalendarCheck2,
  },
  CANCELLED: {
    label: "Booking cancelled",
    className: "border-rose-200 bg-rose-50 text-rose-700",
    icon: CalendarX2,
  },
};

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const config = BOOKING_STYLES[status];
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold", config.className, className)}>
      <Icon className="size-3!" />
      {config.label}
    </Badge>
  );
}

export function SourceBadge({ source, className }: { source: "manual" | "claude_mcp"; className?: string }) {
  if (source === "claude_mcp") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700",
          className
        )}
      >
        <Sparkles className="size-3" />
        Created via MCP
      </span>
    );
  }
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600", className)}>
      <UserRound className="size-3" />
      Manual entry
    </span>
  );
}
