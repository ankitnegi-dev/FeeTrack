import { z } from "zod";
import {
  paginationParamsSchema,
  searchQuerySchema,
} from "@/lib/validations/shared";

const optionalTrimmedText = (max: number) =>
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

export const uuidSchema = z.string().uuid("Invalid identifier format");

export const createBatchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Batch name is required")
    .max(120, "Batch name must be 120 characters or fewer"),
  subject: z
    .string()
    .trim()
    .min(1, "Subject is required")
    .max(120, "Subject must be 120 characters or fewer"),
  teacherName: optionalTrimmedText(120).transform((v) => v ?? null),
  description: optionalTrimmedText(500).transform((v) => v ?? null),
  monthlyFeePaise: z
    .number()
    .int("Monthly fee must be an integer in paise")
    .min(0, "Monthly fee cannot be negative")
    .max(100_000_000, "Monthly fee exceeds allowed maximum")
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? null : val)),
});

export const updateBatchSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Batch name cannot be empty")
      .max(120, "Batch name must be 120 characters or fewer")
      .optional(),
    subject: z
      .string()
      .trim()
      .min(1, "Subject cannot be empty")
      .max(120, "Subject must be 120 characters or fewer")
      .optional(),
    teacherName: optionalTrimmedText(120),
    description: optionalTrimmedText(500),
    monthlyFeePaise: z
      .number()
      .int("Monthly fee must be an integer in paise")
      .min(0, "Monthly fee cannot be negative")
      .max(100_000_000, "Monthly fee exceeds allowed maximum")
      .nullable()
      .optional(),
    status: z.enum(["active", "archived"]).optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field must be provided for update",
  });

export const batchAssignmentSchema = z.object({
  studentId: uuidSchema,
  batchId: uuidSchema,
});

export type CreateBatchInput = z.input<typeof createBatchSchema>;
export type ParsedCreateBatchInput = z.infer<typeof createBatchSchema>;
export type UpdateBatchInput = z.input<typeof updateBatchSchema>;
export type ParsedUpdateBatchInput = z.infer<typeof updateBatchSchema>;
export type BatchAssignmentInput = z.infer<typeof batchAssignmentSchema>;

export const batchListQuerySchema = z.object({
  search: searchQuerySchema,
  status: z.enum(["all", "active", "archived"]).default("all"),
  page: paginationParamsSchema.shape.page,
  pageSize: paginationParamsSchema.shape.pageSize,
});

export type BatchListQueryInput = z.input<typeof batchListQuerySchema>;
export type ParsedBatchListQuery = z.infer<typeof batchListQuerySchema>;
