import { describe, expect, it } from "vitest";
import { formatCurrency } from "../../src/utils/currency.util.js";

describe("formatCurrency", () => {
  it("formats zero as $0", () => {
    expect(formatCurrency(0)).toBe("$0");
  });

  it("formats a small integer with the dollar sign", () => {
    expect(formatCurrency(12)).toBe("$12");
  });

  it("inserts thousands separators", () => {
    expect(formatCurrency(1000)).toBe("$1,000");
  });

  it("formats large numbers with multiple thousands separators", () => {
    expect(formatCurrency(1234567)).toBe("$1,234,567");
  });

  it("rounds fractional values to the nearest dollar (round up)", () => {
    expect(formatCurrency(12.6)).toBe("$13");
  });

  it("rounds fractional values to the nearest dollar (round down)", () => {
    expect(formatCurrency(12.4)).toBe("$12");
  });

  it("formats negative numbers with a leading minus", () => {
    expect(formatCurrency(-50)).toBe("-$50");
  });

  it("renders minor-unit USD amounts with two decimals", () => {
    expect(formatCurrency(2500, { currency: "USD", minorUnits: true })).toBe("$25.00");
  });

  it("renders minor-unit amounts in a non-USD currency", () => {
    expect(formatCurrency(1999, { currency: "EUR", minorUnits: true })).toBe("€19.99");
  });

  it("defaults to USD when options omit the currency", () => {
    expect(formatCurrency(2500, { minorUnits: true })).toBe("$25.00");
  });

  it("honors an explicit currency for whole (major-unit) amounts", () => {
    expect(formatCurrency(1000, { currency: "USD" })).toBe("$1,000");
  });

  it("rounds and suffixes the code when an invalid currency is used for whole amounts", () => {
    expect(formatCurrency(12.6, { currency: "NOPE" })).toBe("13 NOPE");
  });

  it("falls back to a two-decimal code suffix for an invalid minor-unit currency", () => {
    expect(formatCurrency(2500, { currency: "NOPE", minorUnits: true })).toBe("25.00 NOPE");
  });

  it("keeps a two-decimal minimum for whole amounts under adaptive precision", () => {
    expect(formatCurrency(50, { adaptivePrecision: true })).toBe("$50.00");
  });

  it("grows up to six decimals for sub-cent amounts under adaptive precision", () => {
    expect(formatCurrency(0.000231, { adaptivePrecision: true })).toBe("$0.000231");
  });

  it("trims trailing zeros beyond the two-decimal minimum under adaptive precision", () => {
    expect(formatCurrency(1.5, { adaptivePrecision: true })).toBe("$1.50");
  });

  it("renders negative adaptive amounts with a leading minus", () => {
    expect(formatCurrency(-0.0001, { adaptivePrecision: true })).toBe("-$0.0001");
  });

  it("falls back to a code suffix for an invalid currency under adaptive precision", () => {
    expect(formatCurrency(0.0001, { currency: "NOPE", adaptivePrecision: true })).toBe(
      "0.0001 NOPE",
    );
  });

  it("does not affect the default cent-rounded behavior for non-adaptive callers", () => {
    expect(formatCurrency(12.6)).toBe("$13");
  });
});
