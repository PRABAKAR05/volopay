import { z } from "zod";
import { addDays, indiaToday, isValidDateString } from "@/lib/dates";
import {
  MAX_ITEMS,
  MoneyError,
  parsePercentToBasisPoints,
  parseQuantityToHundredths,
  parseRupeesToPaise,
} from "@/lib/money";

export const DEFAULT_VALIDITY_DAYS = 15;
export const DEFAULT_TAX_RATE = "0";
export const DEFAULT_DISCOUNT_PERCENTAGE = "0";
export const DEFAULT_ADVANCE_PERCENTAGE = "0";
export const DEFAULT_PAYMENT_TERMS = "Payment due as agreed.";

const decimalString = z
  .string({ error: "Enter a value." })
  .trim()
  .min(1, "Enter a value.")
  .regex(/^\d+(\.\d{1,2})?$/, "Use a non-negative number with up to 2 decimal places.");

export const quoteItemFormSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Describe the service.")
    .max(300, "Keep each description under 300 characters."),
  quantity: decimalString,
  unitPrice: decimalString,
});

export type QuoteItemFormValues = z.infer<typeof quoteItemFormSchema>;

export const paymentTermsField = z
  .string()
  .trim()
  .min(1, "Add payment terms.")
  .max(2000, "Keep payment terms under 2,000 characters.");

export const optionalShortText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${label} under ${max} characters.`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

export function makeQuoteFormSchema(today: string = indiaToday()) {
  return z
    .object({
      clientName: z.string().trim().min(1, "Enter the client's name.").max(120, "Keep the client name under 120 characters."),
      clientContact: optionalShortText(160, "contact details"),
      eventName: z.string().trim().min(1, "Enter the event name.").max(160, "Keep the event name under 160 characters."),
      eventDate: z.string().trim().refine(isValidDateString, "Choose a valid event date."),
      eventVenue: z.string().trim().min(1, "Enter the event venue.").max(240, "Keep the venue under 240 characters."),
      items: z
        .array(quoteItemFormSchema)
        .min(1, "Add at least one service item.")
        .max(MAX_ITEMS, `A quotation can have at most ${MAX_ITEMS} items.`),
      discountPercentage: decimalString,
      taxRate: decimalString,
      advancePercentage: decimalString,
      paymentTerms: paymentTermsField,
      notes: optionalShortText(2000, "notes"),
      expiryDate: z.string().trim().refine(isValidDateString, "Choose a valid expiry date."),
    })
    .superRefine((data, ctx) => {
      if (isValidDateString(data.eventDate) && data.eventDate < today) {
        ctx.addIssue({ code: "custom", path: ["eventDate"], message: "Event date cannot be in the past." });
      }
      if (isValidDateString(data.expiryDate) && data.expiryDate < today) {
        ctx.addIssue({ code: "custom", path: ["expiryDate"], message: "Expiry date cannot be in the past." });
      }
      data.items.forEach((item, index) => {
        try {
          parseQuantityToHundredths(item.quantity === "" ? "0" : item.quantity, "Quantity");
        } catch (error) {
          ctx.addIssue({
            code: "custom",
            path: ["items", index, "quantity"],
            message: error instanceof MoneyError ? error.message : "Enter a quantity greater than zero.",
          });
        }
        try {
          parseRupeesToPaise(item.unitPrice === "" ? "0" : item.unitPrice, "Unit price");
        } catch (error) {
          ctx.addIssue({
            code: "custom",
            path: ["items", index, "unitPrice"],
            message: error instanceof MoneyError ? error.message : "Enter a valid unit price.",
          });
        }
      });
      for (const [key, label] of [
        ["discountPercentage", "Discount"],
        ["taxRate", "Tax rate"],
        ["advancePercentage", "Advance percentage"],
      ] as const) {
        try {
          parsePercentToBasisPoints(data[key] === "" ? "-1" : data[key], label);
        } catch (error) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: error instanceof MoneyError ? error.message : `${label} must be between 0 and 100.`,
          });
        }
      }
    });
}

export type QuoteFormValues = z.infer<ReturnType<typeof makeQuoteFormSchema>>;

export const paymentFormSchema = z.object({
  amount: z
    .string()
    .trim()
    .min(1, "Enter the amount received.")
    .regex(/^\d+(\.\d{1,2})?$/, "Use a non-negative amount with up to 2 decimal places."),
  paymentDate: z.string().trim().refine(isValidDateString, "Choose a valid payment date."),
  paymentMethod: z.enum(["UPI", "BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"]),
  referenceNote: optionalShortText(300, "the reference note"),
});

export const acceptQuoteSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Keep your name under 120 characters."),
  confirmed: z.literal("on", { error: "Please confirm that you accept this quotation." }),
});

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const signUpSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(120, "Keep your name under 120 characters."),
    businessName: z.string().trim().min(2, "Enter your business name.").max(120, "Keep it under 120 characters."),
    email: z.string().trim().toLowerCase().email("Enter a valid email address."),
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(72, "Password must be 72 characters or fewer.")
      .regex(/[A-Za-z]/, "Include at least one letter.")
      .regex(/\d/, "Include at least one number."),
  })
  .strict();

// ---------------------------------------------------------------------------
// MCP input schemas (Claude)
// ---------------------------------------------------------------------------

export const mcpCheckAvailabilityShape = {
  event_date: z
    .string()
    .trim()
    .refine(isValidDateString, "event_date must be a real calendar date in YYYY-MM-DD format."),
};

export const mcpCreateQuoteShape = {
  client_name: z.string().trim().min(1, "client_name is required.").max(120, "client_name is too long."),
  client_contact: z.string().trim().max(160, "client_contact is too long.").optional(),
  event_name: z.string().trim().min(1, "event_name is required.").max(160, "event_name is too long."),
  event_date: z
    .string()
    .trim()
    .refine(isValidDateString, "event_date must be a real calendar date in YYYY-MM-DD format."),
  event_venue: z.string().trim().min(1, "event_venue is required.").max(240, "event_venue is too long."),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "Each item needs a description.").max(300, "Item description is too long."),
        quantity: z.number().positive("Quantity must be greater than zero.").max(1_000_000, "Quantity is too large."),
        unit_price: z
          .number()
          .nonnegative("Unit price cannot be negative.")
          .max(100_000_000, "Unit price is too large."),
      })
    )
    .min(1, "At least one item is required.")
    .max(MAX_ITEMS, `At most ${MAX_ITEMS} items are allowed.`),
  discount_percentage: z.number().min(0, "Discount cannot be negative.").max(100, "Discount cannot exceed 100%.").optional().default(0),
  tax_rate: z.number().min(0, "Tax rate cannot be negative.").max(100, "Tax rate cannot exceed 100%.").optional().default(0),
  advance_percentage: z.number().min(0, "Advance percentage cannot be negative.").max(100, "Advance percentage cannot exceed 100%.").optional().default(0),
  validity_days: z.number().int("validity_days must be a whole number.").min(1, "validity_days must be at least 1.").max(365, "validity_days cannot exceed 365.").optional().default(DEFAULT_VALIDITY_DAYS),
  payment_terms: z.string().trim().max(2000, "payment_terms is too long.").optional(),
  notes: z.string().trim().max(2000, "notes is too long.").optional(),
};

export const mcpGetQuoteStatusShape = {
  quote_id: z.string().trim().min(1, "quote_id is required.").max(64, "quote_id is too long."),
};

export function defaultExpiryFromToday(today: string = indiaToday()): string {
  return addDays(today, DEFAULT_VALIDITY_DAYS);
}
