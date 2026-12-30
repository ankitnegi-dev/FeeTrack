import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  indianPhoneSchema,
  isValidCalendarIsoDate,
  isoDateStringSchema,
  normalizePaginationParams,
  optionalEmailSchema,
  optionalIndianPhoneSchema,
  optionalIsoDateStringSchema,
  optionalTrimmedTextSchema,
  paginationParamsSchema,
  rupeesInputToPaiseSchema,
  searchQuerySchema,
  trimmedTextSchema,
} from "@/lib/validations/shared";

describe("shared validation utilities", () => {
  it("validates trimmed and optional text fields cleanly", () => {
    const req = trimmedTextSchema(2, 50, "Full name");
    expect(req.parse("  Arjun  ")).toBe("Arjun");
    expect(req.safeParse(" A ").success).toBe(false);

    const opt = optionalTrimmedTextSchema(100, "Notes");
    expect(opt.parse(undefined)).toBeUndefined();
    expect(opt.parse("")).toBeNull();
    expect(opt.parse("   ")).toBeNull();
    expect(opt.parse("  Paid via cash  ")).toBe("Paid via cash");
  });

  it("normalizes Indian mobile numbers and optional contact fields", () => {
    expect(indianPhoneSchema.parse("98765 43210")).toBe("+919876543210");
    expect(indianPhoneSchema.parse("919876543210")).toBe("+919876543210");
    expect(indianPhoneSchema.safeParse("12345").success).toBe(false);

    expect(optionalIndianPhoneSchema.parse("")).toBeNull();
    expect(optionalIndianPhoneSchema.parse("9876543210")).toBe("+919876543210");
    expect(optionalEmailSchema.parse("")).toBeNull();
    expect(optionalEmailSchema.parse(" Parent@Example.IN ")).toBe(
      "parent@example.in"
    );
    expect(optionalEmailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("validates calendar ISO dates accurately", () => {
    expect(isValidCalendarIsoDate("2026-12-30")).toBe(true);
    expect(isValidCalendarIsoDate("2024-02-29")).toBe(true);
    expect(isValidCalendarIsoDate("2026-02-29")).toBe(false);
    expect(isValidCalendarIsoDate("2026-04-31")).toBe(false);

    expect(isoDateStringSchema.safeParse("2026-02-30").success).toBe(false);
    expect(optionalIsoDateStringSchema.parse("")).toBeNull();
    expect(optionalIsoDateStringSchema.parse("2026-12-30")).toBe("2026-12-30");
  });

  it("normalizes pagination, search, and INR rupee inputs safely", () => {
    expect(paginationParamsSchema.parse({})).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
    expect(
      paginationParamsSchema.safeParse({ page: 0, pageSize: 20 }).success
    ).toBe(false);
    expect(
      paginationParamsSchema.safeParse({
        page: 1,
        pageSize: MAX_PAGE_SIZE + 1,
      }).success
    ).toBe(false);

    expect(
      normalizePaginationParams({ page: "abc", pageSize: "999" })
    ).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
    });
    expect(normalizePaginationParams({ page: "3", pageSize: "25" })).toEqual({
      page: 3,
      pageSize: 25,
    });

    expect(searchQuerySchema.parse("  STU-0001  ")).toBe("STU-0001");
    expect(rupeesInputToPaiseSchema.parse("1,500.50")).toBe(150050);
    expect(rupeesInputToPaiseSchema.parse("")).toBe(0);
    expect(rupeesInputToPaiseSchema.safeParse("-100").success).toBe(false);
    expect(rupeesInputToPaiseSchema.safeParse("10.125").success).toBe(false);
  });
});
