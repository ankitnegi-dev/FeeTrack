import { z } from "zod";
import { parseRupeesToPaise } from "@/lib/format/currency";
import { normalizeSearchQuery } from "@/lib/utils/postgrest";
import { normalizeIndianPhone } from "@/lib/validations/onboarding";

export { normalizeIndianPhone };

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function trimmedTextSchema(min: number, max: number, label: string) {
  return z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} character${min === 1 ? "" : "s"}`)
    .max(max, `${label} must be ${max} characters or fewer`);
}

export function optionalTrimmedTextSchema(max: number, label: string) {
  return z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer`)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val.length === 0) return null;
      return val;
    });
}

export const indianPhoneSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid 10-digit mobile number")
  .max(18, "Phone number is too long")
  .transform(normalizeIndianPhone)
  .refine(
    (val) => /^(\+91[6-9]\d{9}|\+\d{10,15})$/.test(val),
    "Enter a valid Indian mobile number (e.g., 9876543210 or +919876543210)"
  );

export const optionalIndianPhoneSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val.length === 0) return null;
    return normalizeIndianPhone(val);
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      /^(\+91[6-9]\d{9}|\+\d{10,15})$/.test(val),
    "Enter a valid Indian mobile number (e.g., 9876543210 or +919876543210)"
  );

export const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, "Email address must be 254 characters or fewer")
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val.length === 0) return null;
    return val.toLowerCase();
  })
  .refine(
    (val) =>
      val === undefined ||
      val === null ||
      z.string().email().safeParse(val).success,
    "Enter a valid email address"
  );

export function isValidCalendarIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export const isoDateStringSchema = z
  .string()
  .trim()
  .refine(isValidCalendarIsoDate, "Enter a valid date in YYYY-MM-DD format");

export const optionalIsoDateStringSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val.length === 0) return null;
    return val;
  })
  .refine(
    (val) => val === undefined || val === null || isValidCalendarIsoDate(val),
    "Date must be a valid YYYY-MM-DD calendar date"
  );

export const searchQuerySchema = z
  .string()
  .optional()
  .default("")
  .transform((val) => normalizeSearchQuery(val));

export const paginationParamsSchema = z.object({
  page: z.coerce
    .number()
    .int("Page must be a whole number")
    .min(1, "Page must be at least 1")
    .max(10_000, "Page number is too large")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("Page size must be a whole number")
    .min(1, "Page size must be at least 1")
    .max(MAX_PAGE_SIZE, `Page size cannot exceed ${MAX_PAGE_SIZE}`)
    .default(DEFAULT_PAGE_SIZE),
});

export function normalizePaginationParams(input?: {
  page?: string | number | null;
  pageSize?: string | number | null;
}): { page: number; pageSize: number } {
  const rawPage = Number(input?.page);
  const rawSize = Number(input?.pageSize);

  const page =
    Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 10_000 ? rawPage : 1;
  const pageSize =
    Number.isInteger(rawSize) && rawSize >= 1 && rawSize <= MAX_PAGE_SIZE
      ? rawSize
      : DEFAULT_PAGE_SIZE;

  return { page, pageSize };
}

export const rupeesInputToPaiseSchema = z
  .union([z.string(), z.number()])
  .transform((val, ctx) => {
    if (typeof val === "string" && val.trim() === "") {
      return 0;
    }
    try {
      const paise = parseRupeesToPaise(val);
      if (paise < 0) {
        ctx.addIssue({
          code: "custom",
          message: "Amount cannot be negative",
        });
        return z.NEVER;
      }
      if (paise > 100_000_000) {
        ctx.addIssue({
          code: "custom",
          message: "Amount exceeds allowed maximum",
        });
        return z.NEVER;
      }
      return paise;
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid INR amount with up to 2 decimal places",
      });
      return z.NEVER;
    }
  });
