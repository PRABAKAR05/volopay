import { describe, expect, it } from "vitest";
import { addDays, defaultExpiryDate, formatDate, formatDateTimeIndia, indiaToday, isValidDateString } from "@/lib/dates";

describe("India business dates", () => {
  it("computes the India calendar date around the UTC midnight boundary", () => {
    // 2026-12-23 18:29:59 UTC is 23:59:59 IST on 23 Dec.
    expect(indiaToday(new Date("2026-12-23T18:29:59.000Z"))).toBe("2026-12-23");
    // 2026-12-23 18:30:00 UTC is 00:00:00 IST on 24 Dec.
    expect(indiaToday(new Date("2026-12-23T18:30:00.000Z"))).toBe("2026-12-24");
    // 2026-12-23 00:00:00 UTC is 05:30 IST on 23 Dec.
    expect(indiaToday(new Date("2026-12-23T00:00:00.000Z"))).toBe("2026-12-23");
  });

  it("adds calendar days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-12-23", 15)).toBe("2027-01-07");
    expect(addDays("2026-02-20", 15)).toBe("2026-03-07");
    expect(addDays("2028-02-20", 15)).toBe("2028-03-06");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("derives default expiry 15 calendar days from India today", () => {
    expect(defaultExpiryDate(new Date("2026-12-23T18:29:59.000Z"))).toBe("2027-01-07");
    expect(defaultExpiryDate(new Date("2026-12-23T18:30:00.000Z"))).toBe("2027-01-08");
    expect(defaultExpiryDate(new Date("2026-12-23T18:30:00.000Z"), 1)).toBe("2026-12-25");
  });

  it("validates real calendar dates only", () => {
    expect(isValidDateString("2026-12-23")).toBe(true);
    expect(isValidDateString("2028-02-29")).toBe(true);
    expect(isValidDateString("2027-02-29")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("2026-1-1")).toBe(false);
    expect(isValidDateString("23-12-2026")).toBe(false);
  });

  it("formats DATE values without timezone drift", () => {
    expect(formatDate("2026-12-23")).toBe("23 Dec 2026");
    expect(formatDate("2026-12-23", "long")).toBe("23 December 2026");
    expect(formatDate("2026-12-23", "weekday")).toBe("Wed, 23 Dec 2026");
  });

  it("formats timestamps in Asia/Kolkata", () => {
    expect(formatDateTimeIndia("2026-12-23T18:29:00.000Z")).toContain("23 Dec 2026");
    expect(formatDateTimeIndia("2026-12-23T18:29:00.000Z")).toContain("11:59 pm");
    expect(formatDateTimeIndia("2026-12-23T18:30:00.000Z")).toContain("24 Dec 2026");
    expect(formatDateTimeIndia("2026-12-23T18:30:00.000Z")).toContain("12:00 am");
    expect(formatDateTimeIndia(null)).toBe("—");
  });
});
