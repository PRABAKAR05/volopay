export const QUOTATION_STATUSES = ["DRAFT", "PUBLISHED", "ACCEPTED", "EXPIRED", "CANCELLED"] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const BOOKING_STATUSES = ["CONFIRMED", "CANCELLED"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_METHODS = ["UPI", "BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  CASH: "Cash",
  CARD: "Card",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

export type QuoteSource = "manual" | "claude_mcp";

export type ProfileRow = {
  id: string;
  business_name: string;
  full_name: string;
  email: string;
  mcp_token_last4: string | null;
  mcp_token_created_at: string | null;
  mcp_last_used_at: string | null;
  mcp_last_tool: string | null;
  created_at: string;
  updated_at: string;
};

export type QuotationRow = {
  id: string;
  owner_id: string;
  quote_number: string;
  client_name: string;
  client_contact: string | null;
  event_name: string;
  event_date: string;
  event_venue: string;
  status: QuotationStatus;
  discount_percentage: number;
  tax_rate: number;
  advance_percentage: number;
  subtotal_minor: number;
  discount_amount_minor: number;
  taxable_amount_minor: number;
  tax_amount_minor: number;
  grand_total_minor: number;
  required_advance_minor: number;
  currency: "INR";
  payment_terms: string;
  notes: string | null;
  expiry_date: string;
  public_token: string | null;
  published_snapshot: PublicQuotationSnapshot | null;
  published_at: string | null;
  source: QuoteSource;
  accepted_at: string | null;
  accepted_by_name: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type QuotationItemRow = {
  id: string;
  quotation_id: string;
  description: string;
  quantity: number;
  unit_price_minor: number;
  sort_order: number;
  created_at: string;
};

export type BookingRow = {
  id: string;
  owner_id: string;
  quotation_id: string;
  event_date: string;
  event_name: string;
  status: BookingStatus;
  confirmed_at: string;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentRow = {
  id: string;
  owner_id: string;
  quotation_id: string;
  amount_minor: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_note: string | null;
  created_at: string;
};

export type PublicSnapshotItem = {
  description: string;
  quantity: number;
  unit_price_minor: number;
};

export type PublicQuotationSnapshot = {
  quote_number: string;
  business_name: string;
  client_name: string;
  client_contact: string | null;
  event_name: string;
  event_date: string;
  event_venue: string;
  currency: "INR";
  items: PublicSnapshotItem[];
  discount_percentage: number;
  tax_rate: number;
  advance_percentage: number;
  subtotal_minor: number;
  discount_amount_minor: number;
  taxable_amount_minor: number;
  tax_amount_minor: number;
  grand_total_minor: number;
  required_advance_minor: number;
  payment_terms: string;
  notes: string | null;
  expiry_date: string;
};

export type PublicQuotationResult =
  | { found: false }
  | {
      found: true;
      status: QuotationStatus;
      snapshot: PublicQuotationSnapshot;
      accepted_at: string | null;
      accepted_by_name: string | null;
      expiry_date: string;
    };

export type QuotationWithRelations = QuotationRow & {
  quotation_items: QuotationItemRow[];
  // PostgREST returns a single object for the one-to-one bookings(quotation_id) relationship;
  // tolerate an array as well so the page is robust to relationship/cardinality hints.
  bookings: BookingRow | BookingRow[] | null;
  payments: PaymentRow[];
};

export type DashboardStats = {
  totalQuotes: number;
  pendingQuotes: number;
  confirmedBookings: number;
  advancePaymentsMinor: number;
  outstandingConfirmedMinor: number;
  activeOutstandingMinor: number;
};

export type QuotePaymentSummary = {
  paidMinor: number;
  outstandingMinor: number;
  isOverdue: boolean;
};

export function summarizePayments(quote: Pick<QuotationRow, "grand_total_minor">, payments: Pick<PaymentRow, "amount_minor">[]): QuotePaymentSummary {
  const paid = payments.reduce((sum, payment) => sum + payment.amount_minor, 0);
  return {
    paidMinor: paid,
    outstandingMinor: Math.max(0, quote.grand_total_minor - paid),
    isOverdue: false,
  };
}
