import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { QuoteEditorForm, type QuoteEditorInitialValues } from "@/components/quote-editor-form";
import { indiaToday } from "@/lib/dates";
import {
  DEFAULT_ADVANCE_PERCENTAGE,
  DEFAULT_DISCOUNT_PERCENTAGE,
  DEFAULT_PAYMENT_TERMS,
  DEFAULT_TAX_RATE,
  defaultExpiryFromToday,
} from "@/lib/validation";

export const metadata: Metadata = { title: "New quotation" };

export default function NewQuotePage() {
  const today = indiaToday();
  const initialValues: QuoteEditorInitialValues = {
    clientName: "",
    clientContact: "",
    eventName: "",
    eventDate: "",
    eventVenue: "",
    items: [{ description: "", quantity: "1", unitPrice: "" }],
    discountPercentage: DEFAULT_DISCOUNT_PERCENTAGE,
    taxRate: DEFAULT_TAX_RATE,
    advancePercentage: DEFAULT_ADVANCE_PERCENTAGE,
    paymentTerms: DEFAULT_PAYMENT_TERMS,
    notes: "",
    expiryDate: defaultExpiryFromToday(today),
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="size-3.5" />
          Back to dashboard
        </Link>
        <PageHeader
          eyebrow="Manual entry"
          title="Create a quotation"
          description="Add the event details and services. QuoteFlow calculates every total on the server. Save it as a draft, or publish it to get a secure customer link."
        />
      </div>
      <QuoteEditorForm mode="create" initialValues={initialValues} today={today} />
    </div>
  );
}
