export type NoticeInfo = { tone: "success" | "info" | "warning"; message: string };

export const NOTICE_MESSAGES: Record<string, NoticeInfo> = {
  created: { tone: "success", message: "Draft saved. Review the details, then publish when ready." },
  saved: { tone: "success", message: "Draft saved. Totals were recalculated on the server." },
  published: {
    tone: "success",
    message: "Quotation published. Share the customer link below — the published version is now locked.",
  },
  revoked: {
    tone: "info",
    message: "Published link revoked and quotation returned to draft. Publishing again will create a new link.",
  },
  quotation_cancelled: {
    tone: "info",
    message: "Quotation cancelled. It can no longer be accepted or booked. Any existing booking was cancelled too, and payment records are preserved.",
  },
  booking_confirmed: {
    tone: "success",
    message: "Booking confirmed. This event date is now reserved for this business.",
  },
  booking_already_confirmed: { tone: "info", message: "This booking was already confirmed." },
  booking_cancelled: {
    tone: "info",
    message: "Booking cancelled. The event date is available again. The quotation remains accepted and payment records are preserved.",
  },
};

export const ACTION_ERROR_MESSAGES: Record<string, string> = {
  date_conflict:
    "This date already has another confirmed booking. Under the one-event-per-date rule, it cannot be booked twice. Cancel the other confirmed booking first or keep this quotation unconfirmed.",
  DATE_CONFLICT: "Another confirmed booking already exists on this event date.",
  QUOTATION_NOT_ACCEPTED: "Only accepted quotations can be confirmed as bookings.",
  QUOTATION_LOCKED: "This quotation is locked. Revoke the published link to make changes.",
  ONLY_DRAFTS_CAN_BE_PUBLISHED: "Only draft quotations can be published.",
  ONLY_PUBLISHED_QUOTATIONS_CAN_BE_REVOKED: "Only published quotations can be returned to draft.",
  QUOTATION_HAS_NO_ITEMS: "Add at least one service item before publishing.",
  QUOTATION_CANNOT_BE_CANCELLED: "This quotation can no longer be cancelled.",
  EVENT_DATE_PASSED: "This event date has already passed. The quotation cannot be published or confirmed as an upcoming booking.",
  QUOTATION_EXPIRED_CANNOT_PUBLISH: "This draft's expiry date has passed. Update the expiry date to today or later before publishing.",
  INVALID_EVENT_DATE: "The event date cannot be in the past.",
  INVALID_EXPIRY_DATE: "The expiry date cannot be in the past.",
  ACCEPTED_QUOTATION_READ_ONLY: "Accepted quotations are read-only.",
  QUOTATION_READ_ONLY: "This quotation is read-only.",
  QUOTATION_SNAPSHOT_IMMUTABLE: "The published snapshot is protected and cannot be changed.",
  NOT_FOUND: "We could not find that record.",
  REQUEST_FAILED: "Something went wrong. Please try again.",
};

export type ParsedNotice =
  | { notice: NoticeInfo | null; error: string | null }
  | { notice: null; error: string | null };

export function parseNoticeParams(params: Record<string, string | string[] | undefined>): {
  notice: NoticeInfo | null;
  error: string | null;
} {
  const noticeKey = typeof params.notice === "string" ? params.notice : null;
  const errorKey = typeof params.error === "string" ? params.error : null;
  return {
    notice: noticeKey ? (NOTICE_MESSAGES[noticeKey] ?? null) : null,
    error: errorKey
      ? (ACTION_ERROR_MESSAGES[errorKey] ??
        (() => {
          try {
            return decodeURIComponent(errorKey);
          } catch {
            return "Something went wrong. Please try again.";
          }
        })())
      : null,
  };
}
