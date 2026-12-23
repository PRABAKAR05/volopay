import { describe, expect, it } from "vitest";
import {
  MoneyError,
  computeLineTotalFromMinor,
  computeQuoteTotals,
  formatINR,
  formatINRCompact,
  formatQuantity,
  minorToRupeesInput,
  parsePercentToBasisPoints,
  parseQuantityToHundredths,
  parseRupeesToPaise,
  safeComputeQuoteTotals,
} from "@/lib/money";

const exampleItems = [
  { description: "Stage decoration", quantity: "1", unitPrice: "35000" },
  { description: "Entrance decoration", quantity: "1", unitPrice: "25000" },
];

describe("money parsing", () => {
  it("parses rupee amounts to integer paise without floats", () => {
    expect(parseRupeesToPaise("35000", "Price")).toBe(3_500_000);
    expect(parseRupeesToPaise("0.10", "Price")).toBe(10);
    expect(parseRupeesToPaise("0.01", "Price")).toBe(1);
    expect(parseRupeesToPaise(" 1234.5 ", "Price")).toBe(123_450);
    expect(parseRupeesToPaise(19.99, "Price")).toBe(1_999);
  });

  it("rejects malformed, negative, over-precise and oversized amounts", () => {
    for (const bad of ["", "-1", "1.234", "1e3", "abc", "₹100", "1,000"]) {
      expect(() => parseRupeesToPaise(bad, "Price")).toThrow(MoneyError);
    }
    expect(() => parseRupeesToPaise("10000000001", "Price")).toThrow(MoneyError);
  });

  it("parses percentages and quantities to 2 decimal places", () => {
    expect(parsePercentToBasisPoints("18", "Tax")).toBe(1800);
    expect(parsePercentToBasisPoints("7.5", "Tax")).toBe(750);
    expect(parsePercentToBasisPoints("100", "Tax")).toBe(10_000);
    expect(parsePercentToBasisPoints("0", "Tax")).toBe(0);
    expect(parsePercentToBasisPoints(12.25, "Tax")).toBe(1225);
    expect(() => parsePercentToBasisPoints("100.01", "Tax")).toThrow(MoneyError);
    expect(parseQuantityToHundredths("2.5", "Qty")).toBe(250);
    expect(() => parseQuantityToHundredths("0", "Qty")).toThrow(MoneyError);
    expect(() => parseQuantityToHundredths("1000000.01", "Qty")).toThrow(MoneyError);
  });
});

describe("quotation totals", () => {
  it("matches the worked example: ₹60,000, 10% discount, 18% tax, 50% advance", () => {
    const totals = computeQuoteTotals({
      items: exampleItems,
      discountPercentage: "10",
      taxRate: "18",
      advancePercentage: "50",
    });
    expect(totals.subtotalMinor).toBe(6_000_000);
    expect(totals.discountAmountMinor).toBe(600_000);
    expect(totals.taxableAmountMinor).toBe(5_400_000);
    expect(totals.taxAmountMinor).toBe(972_000);
    expect(totals.grandTotalMinor).toBe(6_372_000);
    expect(totals.requiredAdvanceMinor).toBe(3_186_000);
    expect(formatINR(totals.grandTotalMinor)).toBe("₹63,720.00");
    expect(formatINR(totals.requiredAdvanceMinor)).toBe("₹31,860.00");
    expect(formatINR(totals.grandTotalMinor - 2_000_000)).toBe("₹43,720.00");
  });

  it("applies zero discount, tax and advance when defaults are used and never assumes GST", () => {
    const totals = computeQuoteTotals({
      items: [{ description: "Catering", quantity: "1", unitPrice: "10000" }],
      discountPercentage: "0",
      taxRate: "0",
      advancePercentage: "0",
    });
    expect(totals.discountPercentage).toBe("0.00");
    expect(totals.taxRate).toBe("0.00");
    expect(totals.advancePercentage).toBe("0.00");
    expect(totals.discountAmountMinor).toBe(0);
    expect(totals.taxAmountMinor).toBe(0);
    expect(totals.grandTotalMinor).toBe(1_000_000);
    expect(totals.requiredAdvanceMinor).toBe(0);
  });

  it("uses decimal-safe line totals and linear discount/tax rounding", () => {
    const totals = computeQuoteTotals({
      items: [
        { description: "Ribbon", quantity: "3.5", unitPrice: "33.33" },
        { description: "Hook", quantity: "0.5", unitPrice: "0.01" },
      ],
      discountPercentage: "12.5",
      taxRate: "18",
      advancePercentage: "33.33",
    });
    // 3.5 * 33.33 = 116.655 -> 116.66; 0.5 * 0.01 = 0.005 -> 0.01
    expect(totals.items[0].lineTotalMinor).toBe(11_666);
    expect(totals.items[1].lineTotalMinor).toBe(1);
    expect(totals.subtotalMinor).toBe(11_667);
    expect(totals.taxableAmountMinor).toBe(totals.subtotalMinor - totals.discountAmountMinor);
    expect(totals.grandTotalMinor).toBe(totals.taxableAmountMinor + totals.taxAmountMinor);
    expect(totals.requiredAdvanceMinor).toBeLessThanOrEqual(totals.grandTotalMinor);
  });

  it("implements the required calculation order and round-half-up", () => {
    const totals = computeQuoteTotals({
      items: [{ description: "Item", quantity: "1", unitPrice: "999.99" }],
      discountPercentage: "33.33",
      taxRate: "18",
      advancePercentage: "50",
    });
    // subtotal 99,999 paise. 33.33% = 33,329.6667 -> 33,330 paise.
    expect(totals.subtotalMinor).toBe(99_999);
    expect(totals.discountAmountMinor).toBe(33_330);
    expect(totals.taxableAmountMinor).toBe(66_669);
    // 66,669 * 18% = 12,000.42 -> 12,000
    expect(totals.taxAmountMinor).toBe(12_000);
    expect(totals.grandTotalMinor).toBe(78_669);
    // 50% of 78,669 = 39,334.5 -> 39,335 (half up)
    expect(totals.requiredAdvanceMinor).toBe(39_335);
  });

  it("supports 100% discount", () => {
    const totals = computeQuoteTotals({
      items: [{ description: "Complimentary", quantity: "1", unitPrice: "5000" }],
      discountPercentage: "100",
      taxRate: "18",
      advancePercentage: "50",
    });
    expect(totals.discountAmountMinor).toBe(totals.subtotalMinor);
    expect(totals.taxableAmountMinor).toBe(0);
    expect(totals.taxAmountMinor).toBe(0);
    expect(totals.grandTotalMinor).toBe(0);
    expect(totals.requiredAdvanceMinor).toBe(0);
  });

  it("rejects invalid items and percentages", () => {
    const base = { discountPercentage: "0", taxRate: "0", advancePercentage: "0" };
    expect(() => computeQuoteTotals({ ...base, items: [] })).toThrow(MoneyError);
    expect(() =>
      computeQuoteTotals({ ...base, items: [{ description: "Zero", quantity: "0", unitPrice: "100" }] })
    ).toThrow(MoneyError);
    expect(() =>
      computeQuoteTotals({ ...base, items: [{ description: "Neg", quantity: "1", unitPrice: "-1" }] })
    ).toThrow(MoneyError);
    expect(() =>
      computeQuoteTotals({
        ...base,
        items: [{ description: "Tax", quantity: "1", unitPrice: "100" }],
        taxRate: "101",
      })
    ).toThrow(MoneyError);
    expect(() =>
      computeQuoteTotals({
        ...base,
        items: [{ description: "Discount", quantity: "1", unitPrice: "100" }],
        discountPercentage: "-1",
      })
    ).toThrow(MoneyError);
  });

  it("prevents overflowing Number.MAX_SAFE_INTEGER and absurd totals", () => {
    const base = { discountPercentage: "0", taxRate: "0", advancePercentage: "0" };
    expect(() =>
      computeQuoteTotals({
        ...base,
        items: [{ description: "Huge", quantity: "1000000", unitPrice: "100000000" }],
      })
    ).toThrow(MoneyError);
    expect(
      safeComputeQuoteTotals({ ...base, items: [{ description: "", quantity: "1", unitPrice: "" }] })
    ).toBeNull();
  });

  it("computes single line totals from integer minor unit prices", () => {
    expect(computeLineTotalFromMinor("2", 3_500_000)).toBe(7_000_000);
    expect(computeLineTotalFromMinor("1.5", 3_333)).toBe(5_000); // 4,999.5 rounds half-up
    expect(computeLineTotalFromMinor("0", 100)).toBeNull();
    expect(computeLineTotalFromMinor("abc", 100)).toBeNull();
  });
});

describe("money formatting", () => {
  it("formats INR and compact INR consistently", () => {
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(6_372_000)).toBe("₹63,720.00");
    expect(formatINR(-100)).toBe("-₹1.00");
    expect(formatINR(100_000_000_000)).toBe("₹1,00,00,00,000.00");
    expect(formatINRCompact(6_372_000)).toBe("₹63,720.00");
    expect(formatINRCompact(123_456_700)).toBe("₹12.35L");
    expect(formatINRCompact(10_000_000_000)).toBe("₹10.00Cr");
    expect(formatINRCompact(-10_000_000_000)).toBe("-₹10.00Cr");
  });

  it("formats quantities and editor rupee inputs without trailing noise", () => {
    expect(formatQuantity("2.50")).toBe("2.5");
    expect(formatQuantity(10)).toBe("10");
    expect(formatQuantity("0.05")).toBe("0.05");
    expect(minorToRupeesInput(3_500_000)).toBe("35000.00");
    expect(minorToRupeesInput(12_345)).toBe("123.45");
  });
});
