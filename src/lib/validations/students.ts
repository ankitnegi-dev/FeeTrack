import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/validations/onboarding";
import {
  optionalIsoDateStringSchema,
  paginationParamsSchema,
  rupeesInputToPaiseSchema,
  searchQuerySchema,
} from "@/lib/validations/shared";

const phoneSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid 10-digit mobile number")
  .max(18, "Phone number is too long")
  .transform(normalizeIndianPhone)
  .refine(
    (val) => /^(\+91[6-9]\d{9}|\+\d{10,15})$/.test(val),
    "Enter a valid Indian mobile number (e.g., 9876543210 or +919876543210)"
  );

/**
 * Preserves `undefined` on partial PATCH updates while converting `""` or `null`
 * to `null` cleanly.
 */
const patchOptionalPhoneSchema = z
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
    "Enter a valid phone number"
  );

const patchOptionalEmailSchema = z
  .string()
  .trim()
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

const patchOptionalDateSchema = z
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
    (val) =>
      val === undefined || val === null || /^\d{4}-\d{2}-\d{2}$/.test(val),
    "Date must be in YYYY-MM-DD format"
  );

const patchOptionalTextSchema = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .nullable()
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null || val.length === 0) return null;
      return val;
    });

export const createStudentSchema = z.object({
  studentCode: z
    .string()
    .trim()
    .max(32, "Student ID must be 32 characters or fewer")
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val.toUpperCase() : null))
    .refine(
      (val) => val === null || /^[A-Z0-9_-]{2,32}$/.test(val),
      "Student ID may contain only letters, numbers, hyphens, and underscores"
    ),
  fullName: z
    .string()
    .trim()
    .min(2, "Student full name must be at least 2 characters")
    .max(120, "Student full name must be 120 characters or fewer"),
  parentName: z
    .string()
    .trim()
    .min(2, "Parent/guardian name must be at least 2 characters")
    .max(120, "Parent/guardian name must be 120 characters or fewer"),
  parentPhone: phoneSchema,
  parentEmail: patchOptionalEmailSchema.transform((v) => v ?? null),
  studentPhone: patchOptionalPhoneSchema.transform((v) => v ?? null),
  dateOfBirth: patchOptionalDateSchema.transform((v) => v ?? null),
  gender: z
    .enum(["male", "female", "other", "prefer_not_to_say"])
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? null : val)),
  address: patchOptionalTextSchema(300).transform((v) => v ?? null),
  enrollmentDate: patchOptionalDateSchema.transform((v) => v ?? null),
  monthlyFeePaise: z
    .number()
    .int("Monthly fee must be an integer in paise")
    .min(0, "Monthly fee cannot be negative")
    .max(100_000_000, "Monthly fee exceeds allowed maximum")
    .default(0),
  status: z.enum(["active", "inactive"]).default("active"),
  notes: patchOptionalTextSchema(1000).transform((v) => v ?? null),
  batchId: z
    .string()
    .uuid("Invalid batch ID")
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? null : val)),
});

export const updateStudentSchema = z
  .object({
    studentCode: z
      .string()
      .trim()
      .min(2, "Student ID must be at least 2 characters")
      .max(32, "Student ID must be 32 characters or fewer")
      .transform((val) => val.toUpperCase())
      .refine(
        (val) => /^[A-Z0-9_-]{2,32}$/.test(val),
        "Student ID may contain only letters, numbers, hyphens, and underscores"
      )
      .optional(),
    fullName: z
      .string()
      .trim()
      .min(2, "Student full name must be at least 2 characters")
      .max(120, "Student full name must be 120 characters or fewer")
      .optional(),
    parentName: z
      .string()
      .trim()
      .min(2, "Parent/guardian name must be at least 2 characters")
      .max(120, "Parent/guardian name must be 120 characters or fewer")
      .optional(),
    parentPhone: phoneSchema.optional(),
    parentEmail: patchOptionalEmailSchema,
    studentPhone: patchOptionalPhoneSchema,
    dateOfBirth: patchOptionalDateSchema,
    gender: z
      .enum(["male", "female", "other", "prefer_not_to_say"])
      .nullable()
      .optional(),
    address: patchOptionalTextSchema(300),
    enrollmentDate: z
      .string()
      .trim()
      .refine((val) => /^\d{4}-\d{2}-\d{2}$/.test(val), "Invalid date")
      .optional(),
    monthlyFeePaise: z
      .number()
      .int("Monthly fee must be an integer in paise")
      .min(0, "Monthly fee cannot be negative")
      .max(100_000_000, "Monthly fee exceeds allowed maximum")
      .optional(),
    status: z.enum(["active", "inactive", "archived"]).optional(),
    notes: patchOptionalTextSchema(1000),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field must be provided for update",
  });

export type CreateStudentInput = z.input<typeof createStudentSchema>;
export type ParsedCreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.input<typeof updateStudentSchema>;
export type ParsedUpdateStudentInput = z.infer<typeof updateStudentSchema>;

export const studentStatusFilterSchema = z
  .enum(["all", "active", "inactive", "archived"])
  .default("all");

export const studentListQuerySchema = z.object({
  search: searchQuerySchema,
  status: studentStatusFilterSchema,
  batchId: z
    .union([z.literal("all"), z.string().uuid("Invalid batch filter")])
    .default("all"),
  page: paginationParamsSchema.shape.page,
  pageSize: paginationParamsSchema.shape.pageSize,
});

export const setStudentStatusSchema = z.object({
  status: z.enum(["active", "inactive", "archived"]),
});

export const csvStudentRowFieldSchema = z.object({
  studentCode: z.string().optional().default(""),
  fullName: z.string().optional().default(""),
  parentName: z.string().optional().default(""),
  parentPhone: z.string().optional().default(""),
  parentEmail: z.string().optional().default(""),
  studentPhone: z.string().optional().default(""),
  dateOfBirth: optionalIsoDateStringSchema,
  gender: z
    .string()
    .trim()
    .optional()
    .default("")
    .transform((v) => (v ? v.toLowerCase() : null)),
  address: z.string().optional().default(""),
  enrollmentDate: optionalIsoDateStringSchema,
  monthlyFeeInr: z
    .union([z.string(), z.number()])
    .optional()
    .default("")
    .pipe(rupeesInputToPaiseSchema),
  batchName: z.string().trim().max(120).optional().default(""),
  status: z
    .string()
    .trim()
    .optional()
    .default("")
    .transform((v) => (v ? v.toLowerCase() : "active")),
  notes: z.string().optional().default(""),
});

export type StudentListQueryInput = z.input<typeof studentListQuerySchema>;
export type ParsedStudentListQuery = z.infer<typeof studentListQuerySchema>;
