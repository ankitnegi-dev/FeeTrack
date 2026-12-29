import { describe, expect, it } from "vitest";
import {
  formatInrFromPaise,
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
});
