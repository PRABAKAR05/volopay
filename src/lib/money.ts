/**
 * Decimal-safe INR money utilities.
 *
 * All authoritative calculations use BigInt in minor units (paise) and scaled
 * percentages/quantities. Numbers are only returned after verifying they fit
 * within Number.MAX_SAFE_INTEGER.
 */

export const MAX_SAFE_MINOR = 9_000_000_000_000_000n; // ₹90 trillion in paise
export const MAX_UNIT_PRICE_MINOR = 1_000_000_000_000; // ₹10 crore per unit
export const MAX_QUANTITY_HUNDREDTHS = 100_000_000n; // 1,000,000.00
export const MAX_ITEMS = 50;
export const MAX_PERCENT_BP = 10_000; // 100.00%

export class MoneyError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "MoneyError";
    this.code = code;
  }
}

function rawToDecimalString(value: string | number): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new MoneyError("INVALID_NUMBER", "Value must be a finite number.");
    return String(value);
  }
  return value.trim();
}

/** Parses a non-negative decimal with at most `decimals` fractional digits into a scaled BigInt. */
export function parseDecimalToScaled(value: string | number, decimals: number, field = "value"): bigint {
  const raw = rawToDecimalString(value);
  if (raw === "") throw new MoneyError("REQUIRED", `${field} is required.`);
  // Reject exponent notation, signs, commas and excess precision.
  const fractionalPattern = decimals === 0 ? "" : `(?:\\.\\d{1,${decimals}})?`;
  const re = new RegExp(`^\\d+${fractionalPattern}$`);
  if (!re.test(raw)) {
    throw new MoneyError(
      "INVALID_DECIMAL",
      decimals === 0
        ? `${field} must be a whole number.`
        : `${field} must be a non-negative number with at most ${decimals} decimal places.`
    );
  }
  const [whole, fraction = ""] = raw.split(".");
  const padded = fraction.padEnd(decimals, "0");
  const result = BigInt(whole + padded);
  if (result > BigInt(Number.MAX_SAFE_INTEGER) * 10n) {
    throw new MoneyError("OUT_OF_RANGE", `${field} is too large.`);
  }
  return result;
}

/** Converts a percentage (0–100, max 2 decimals) to basis points (100.00% = 10000). */
export function parsePercentToBasisPoints(value: string | number, field = "percentage"): number {
  const bp = parseDecimalToScaled(value, 2, field);
  if (bp < 0n || bp > BigInt(MAX_PERCENT_BP)) {
    throw new MoneyError("INVALID_PERCENTAGE", `${field} must be between 0 and 100.`);
  }
  return Number(bp);
}

/** Parses rupees (major units, max 2 decimals) to integer paise. */
export function parseRupeesToPaise(value: string | number, field = "amount"): number {
  const paise = parseDecimalToScaled(value, 2, field);
  if (paise > BigInt(MAX_UNIT_PRICE_MINOR)) {
    throw new MoneyError("OUT_OF_RANGE", `${field} is too large.`);
  }
  return Number(paise);
}

export function parseQuantityToHundredths(value: string | number, field = "quantity"): number {
  const hundredths = parseDecimalToScaled(value, 2, field);
  if (hundredths <= 0n) throw new MoneyError("INVALID_QUANTITY", `${field} must be greater than zero.`);
  if (hundredths > MAX_QUANTITY_HUNDREDTHS) {
    throw new MoneyError("OUT_OF_RANGE", `${field} is too large.`);
  }
  return Number(hundredths);
}

/** Integer division with round-half-up for non-negative integers. */
function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

function ensureSafeMinor(value: bigint, field = "amount"): number {
  if (value < 0n || value > MAX_SAFE_MINOR) {
    throw new MoneyError("OUT_OF_RANGE", `${field} is too large.`);
  }
  return Number(value);
}

export type QuoteCalculationInput = {
  items: Array<{
    description: string;
    quantity: string | number;
    unitPrice: string | number; // rupees
  }>;
  discountPercentage: string | number;
  taxRate: string | number;
  advancePercentage: string | number;
};

export type CalculatedQuoteItem = {
  description: string;
  quantity: string; // normalized 2-decimal DB form
  unitPriceMinor: number;
  lineTotalMinor: number;
};

export type QuoteTotals = {
  items: CalculatedQuoteItem[];
  discountPercentage: string; // normalized 2-decimal DB form
  taxRate: string;
  advancePercentage: string;
  subtotalMinor: number;
  discountAmountMinor: number;
  taxableAmountMinor: number;
  taxAmountMinor: number;
  grandTotalMinor: number;
  requiredAdvanceMinor: number;
};

/**
 * Authoritative calculation order:
 * 1. subtotal = sum(round(quantity * unit price))
 * 2. discount = round(subtotal * discount %)
 * 3. taxable = subtotal - discount
 * 4. tax = round(taxable * tax %)
 * 5. grand total = taxable + tax
 * 6. required advance = round(grand total * advance %)
 */
export function computeQuoteTotals(input: QuoteCalculationInput): QuoteTotals {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new MoneyError("ITEMS_REQUIRED", "Add at least one service item.");
  }
  if (input.items.length > MAX_ITEMS) {
    throw new MoneyError("TOO_MANY_ITEMS", `A quotation can have at most ${MAX_ITEMS} items.`);
  }

  const discountBp = BigInt(parsePercentToBasisPoints(input.discountPercentage, "Discount"));
  const taxBp = BigInt(parsePercentToBasisPoints(input.taxRate, "Tax rate"));
  const advanceBp = BigInt(parsePercentToBasisPoints(input.advancePercentage, "Advance percentage"));

  let subtotal = 0n;
  const items: CalculatedQuoteItem[] = input.items.map((item, index) => {
    const description = item.description.trim();
    if (!description) throw new MoneyError("INVALID_ITEM", `Item ${index + 1} needs a description.`);
    const qtyHundredths = BigInt(parseQuantityToHundredths(item.quantity, `Item ${index + 1} quantity`));
    const unitPriceMinor = BigInt(parseRupeesToPaise(item.unitPrice, `Item ${index + 1} unit price`));
    const lineTotal = divRoundHalfUp(qtyHundredths * unitPriceMinor, 100n);
    subtotal += lineTotal;
    return {
      description,
      quantity: formatScaled(qtyHundredths, 2),
      unitPriceMinor: ensureSafeMinor(unitPriceMinor, `Item ${index + 1} unit price`),
      lineTotalMinor: ensureSafeMinor(lineTotal, `Item ${index + 1} total`),
    };
  });

  const discount = divRoundHalfUp(subtotal * discountBp, 10_000n);
  const taxable = subtotal - discount;
  const tax = divRoundHalfUp(taxable * taxBp, 10_000n);
  const grandTotal = taxable + tax;
  const requiredAdvance = divRoundHalfUp(grandTotal * advanceBp, 10_000n);

  return {
    items,
    discountPercentage: formatScaled(discountBp, 2),
    taxRate: formatScaled(taxBp, 2),
    advancePercentage: formatScaled(advanceBp, 2),
    subtotalMinor: ensureSafeMinor(subtotal, "Subtotal"),
    discountAmountMinor: ensureSafeMinor(discount, "Discount"),
    taxableAmountMinor: ensureSafeMinor(taxable, "Taxable amount"),
    taxAmountMinor: ensureSafeMinor(tax, "Tax"),
    grandTotalMinor: ensureSafeMinor(grandTotal, "Grand total"),
    requiredAdvanceMinor: ensureSafeMinor(requiredAdvance, "Required advance"),
  };
}

/** Computes one line total from a quantity and an integer minor-unit unit price. */
export function computeLineTotalFromMinor(quantity: string | number, unitPriceMinor: number): number | null {
  try {
    const qtyHundredths = BigInt(parseQuantityToHundredths(quantity, "Quantity"));
    if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0) return null;
    const line = divRoundHalfUp(qtyHundredths * BigInt(unitPriceMinor), 100n);
    return ensureSafeMinor(line, "Line total");
  } catch {
    return null;
  }
}

/** Formats a scaled BigInt/number as a fixed-decimal string without floating point. */
export function formatScaled(scaled: bigint | number, decimals: number): string {
  const value = typeof scaled === "bigint" ? scaled : BigInt(scaled);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(decimals);
  const whole = abs / factor;
  const fraction = (abs % factor).toString().padStart(decimals, "0");
  return `${negative ? "-" : ""}${whole}${decimals > 0 ? `.${fraction}` : ""}`;
}

/** Converts paise to a plain rupee decimal string, e.g. 3500000 -> "35000.00". */
export function minorToRupeesInput(minor: number): string {
  return formatScaled(minor, 2);
}

/** Trims insignificant trailing zeros for quantity display: "2.50" -> "2.5", "2.00" -> "2". */
export function formatQuantity(value: string | number): string {
  const raw = typeof value === "number" ? String(value) : value;
  if (!raw.includes(".")) return raw;
  return raw.replace(/\.?0+$/, "") || "0";
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats integer paise as INR, e.g. 6372000 -> "₹63,720.00". */
export function formatINR(minor: number): string {
  const safe = Number.isFinite(minor) ? minor : 0;
  return inrFormatter.format(safe / 100);
}

/**
 * Compact INR for tight dashboard cards.
 * Amounts under ₹1 lakh use full INR formatting; larger amounts use Lakh/Crore
 * with two decimals (1 lakh = 10,000,000 paise, 1 crore = 1,000,000,000 paise).
 */
export function formatINRCompact(minor: number): string {
  const safe = Number.isFinite(minor) ? minor : 0;
  const abs = Math.abs(safe);
  if (abs >= 1_000_000_000) {
    return `${safe < 0 ? "-" : ""}₹${(abs / 1_000_000_000).toFixed(2)}Cr`;
  }
  if (abs >= 10_000_000) {
    return `${safe < 0 ? "-" : ""}₹${(abs / 10_000_000).toFixed(2)}L`;
  }
  return formatINR(safe);
}

/** Client-side preview helper. Returns null when inputs are not yet valid. */
export function safeComputeQuoteTotals(input: QuoteCalculationInput): QuoteTotals | null {
  try {
    return computeQuoteTotals(input);
  } catch {
    return null;
  }
}
