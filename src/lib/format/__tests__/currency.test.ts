import { describe, expect, it } from "vitest";
import {
  formatInrFromPaise,
  formatPaiseToRupeesInput,
  parseRupeesToPaise,
} from "@/lib/format/currency";

describe("INR paise currency utilities", () => {
  it("formats integer paise without floating point drift", () => {
    expect(formatInrFromPaise(0)).toBe("₹0");
    expect(formatInrFromPaise(29900)).toBe("₹299");
    expect(formatInrFromPaise(150000)).toBe("₹1,500");
    expect(formatInrFromPaise(150050)).toBe("₹1,500.50");
  });

  it("parses rupee strings to exact integer paise", () => {
    expect(parseRupeesToPaise("1000")).toBe(100000);
    expect(parseRupeesToPaise("1,250.75")).toBe(125075);
    expect(() => parseRupeesToPaise("12.345")).toThrow();
  });

  it("formats paise cleanly for numeric form inputs without symbols or floats", () => {
    expect(formatPaiseToRupeesInput(0)).toBe("0");
    expect(formatPaiseToRupeesInput(150000)).toBe("1500");
    expect(formatPaiseToRupeesInput(150050)).toBe("1500.50");
    expect(formatPaiseToRupeesInput(5)).toBe("0.05");
    expect(() => formatPaiseToRupeesInput(12.5)).toThrow();
  });
});
