import { describe, expect, it } from "vitest";
import {
  DEFAULT_ADVANCE_PERCENTAGE,
  DEFAULT_DISCOUNT_PERCENTAGE,
  DEFAULT_PAYMENT_TERMS,
  DEFAULT_TAX_RATE,
  DEFAULT_VALIDITY_DAYS,
  acceptQuoteSchema,
  defaultExpiryFromToday,
  makeQuoteFormSchema,
  mcpCreateQuoteShape,
  paymentFormSchema,
  signUpSchema,
} from "@/lib/validation";
import { z } from "zod";

describe("quotation form validation", () => {
  const today = "2026-12-23";
  const valid = {
    clientName: "Arun Kumar",
    clientContact: "+91 98765 43210",
    eventName: "Arun's Wedding",
    eventDate: "2027-02-14",
    eventVenue: "Leela Palace, Chennai",
    items: [
      { description: "Stage decoration", quantity: "1", unitPrice: "35000" },
      { description: "Entrance decoration", quantity: "1", unitPrice: "25000" },
    ],
    discountPercentage: "10",
    taxRate: "18",
    advancePercentage: "50",
    paymentTerms: "50% advance to confirm. Balance before event.",
    notes: "Includes setup.",
    expiryDate: "2027-01-07",
  };

  it("accepts a valid manual quotation", () => {
    const result = makeQuoteFormSchema(today).safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("defaults are 0% discount/tax/advance, 15-day validity and no assumed GST", () => {
    expect(DEFAULT_DISCOUNT_PERCENTAGE).toBe("0");
    expect(DEFAULT_TAX_RATE).toBe("0");
    expect(DEFAULT_ADVANCE_PERCENTAGE).toBe("0");
    expect(DEFAULT_VALIDITY_DAYS).toBe(15);
    expect(DEFAULT_PAYMENT_TERMS.length).toBeGreaterThan(0);
    expect(defaultExpiryFromToday(today)).toBe("2027-01-07");
  });

  it("rejects past event/expiry dates and missing items", () => {
    const schema = makeQuoteFormSchema(today);
    expect(schema.safeParse({ ...valid, eventDate: "2026-12-22" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, expiryDate: "2026-12-22" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, items: [] }).success).toBe(false);
    // Expiry today and event today are allowed by the schema.
    expect(schema.safeParse({ ...valid, eventDate: today, expiryDate: today }).success).toBe(true);
  });

  it("rejects invalid monetary and percentage input", () => {
    const schema = makeQuoteFormSchema(today);
    expect(schema.safeParse({ ...valid, taxRate: "101" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, discountPercentage: "-1" }).success).toBe(false);
    expect(schema.safeParse({ ...valid, advancePercentage: "12.345" }).success).toBe(false);
    expect(
      schema.safeParse({ ...valid, items: [{ description: "Bad", quantity: "0", unitPrice: "100" }] }).success
    ).toBe(false);
    expect(
      schema.safeParse({ ...valid, items: [{ description: "Bad", quantity: "1", unitPrice: "-5" }] }).success
    ).toBe(false);
  });
});

describe("payment and acceptance validation", () => {
  it("validates payment fields", () => {
    const ok = paymentFormSchema.safeParse({
      amount: "20000",
      paymentDate: "2026-12-23",
      paymentMethod: "UPI",
      referenceNote: "UPI ref 123",
    });
    expect(ok.success).toBe(true);
    expect(paymentFormSchema.safeParse({ ...ok, amount: "0" }).success).toBe(false);
    expect(paymentFormSchema.safeParse({ ...ok, amount: "-10" }).success).toBe(false);
    expect(paymentFormSchema.safeParse({ ...ok, paymentMethod: "CRYPTO" }).success).toBe(false);
    expect(paymentFormSchema.safeParse({ ...ok, paymentDate: "2026-02-30" }).success).toBe(false);
  });

  it("requires customer name and explicit acceptance confirmation", () => {
    expect(acceptQuoteSchema.safeParse({ customerName: "Arun Kumar", confirmed: "on" }).success).toBe(true);
    expect(acceptQuoteSchema.safeParse({ customerName: "A", confirmed: "on" }).success).toBe(false);
    expect(acceptQuoteSchema.safeParse({ customerName: "Arun Kumar", confirmed: "" }).success).toBe(false);
    expect(acceptQuoteSchema.safeParse({ customerName: "Arun Kumar" }).success).toBe(false);
  });
});

describe("sign-up validation", () => {
  it("requires full name, business name, valid email and a reasonable password", () => {
    const valid = { fullName: "Arun Kumar", businessName: "Bloom Events", email: "OWNER@Example.com", password: "secret123" };
    const parsed = signUpSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("owner@example.com");
    expect(signUpSchema.safeParse({ ...valid, fullName: "A" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, businessName: "" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, email: "not-an-email" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, password: "short1" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, password: "onlyletters" }).success).toBe(false);
    expect(signUpSchema.safeParse({ ...valid, password: "12345678" }).success).toBe(false);
  });
});

describe("MCP create_quote schema defaults", () => {
  it("applies contract defaults when optional pricing fields are omitted", () => {
    const schema = z.object(mcpCreateQuoteShape);
    const parsed = schema.parse({
      client_name: "Arun Kumar",
      event_name: "Arun's Wedding",
      event_date: "2027-02-14",
      event_venue: "Leela Palace, Chennai",
      items: [{ description: "Stage decoration", quantity: 1, unit_price: 60000 }],
    });
    expect(parsed.discount_percentage).toBe(0);
    expect(parsed.tax_rate).toBe(0);
    expect(parsed.advance_percentage).toBe(0);
    expect(parsed.validity_days).toBe(15);
    expect(parsed.payment_terms).toBeUndefined();
    expect(schema.safeParse({ ...parsed, items: [] }).success).toBe(false);
    expect(schema.safeParse({ ...parsed, discount_percentage: 101 }).success).toBe(false);
    expect(schema.safeParse({ ...parsed, validity_days: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...parsed, items: [{ description: "x", quantity: 0, unit_price: 10 }] }).success).toBe(
      false
    );
  });
});
