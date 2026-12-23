export const INDIA_TIMEZONE = "Asia/Kolkata";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseDateParts(date: string): { year: number; month: number; day: number } | null {
  const match = DATE_RE.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Validate the calendar date using UTC arithmetic.
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateString(value: string): boolean {
  return parseDateParts(value) !== null;
}

/** Current calendar date in Asia/Kolkata as YYYY-MM-DD, independent of server timezone. */
export function indiaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: INDIA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Adds calendar days to a YYYY-MM-DD date without relying on local timezone. */
export function addDays(date: string, days: number): string {
  const parts = parseDateParts(date);
  if (!parts) throw new Error("Invalid date");
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function defaultExpiryDate(now: Date = new Date(), validityDays = 15): string {
  return addDays(indiaToday(now), validityDays);
}

export function compareDateStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Formats a calendar DATE (not a timestamp) for display. Never shifts it across timezones. */
export function formatDate(date: string, style: "short" | "long" | "weekday" = "short"): string {
  const parts = parseDateParts(date);
  if (!parts) return date;
  if (style === "short") return `${String(parts.day).padStart(2, "0")} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
  if (style === "long") return `${parts.day} ${MONTHS_LONG[parts.month - 1]} ${parts.year}`;

  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(d);
  return `${weekday}, ${parts.day} ${MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
}

/** Formats a TIMESTAMPTZ in Asia/Kolkata, e.g. "23 Dec 2026, 4:05 pm". */
export function formatDateTimeIndia(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: INDIA_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const hour = get("hour") === "0" ? "12" : get("hour");
  const period = get("dayPeriod").toLowerCase().replace(/\s/g, " ");
  return `${get("day")} ${get("month")} ${get("year")}, ${hour}:${get("minute")} ${period}`;
}

export function formatTimeIndia(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: INDIA_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    // `hour12` resolves to `h11` on some Node/ICU combinations, rendering
    // midnight as 0:00. QuoteFlow's customer-facing format uses 12:00 am.
    hourCycle: "h12",
  })
    .format(date)
    .toLowerCase();
}

export function daysBetween(from: string, to: string): number {
  const a = parseDateParts(from);
  const b = parseDateParts(to);
  if (!a || !b) return 0;
  const ms = Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day);
  return Math.round(ms / 86_400_000);
}
