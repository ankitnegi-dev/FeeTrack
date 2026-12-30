import { z } from "zod";

export const instituteFeeSettingsSchema = z.object({
  defaultMonthlyFeePaise: z
    .number()
    .int("Default monthly fee must be an integer in paise")
    .min(0, "Default monthly fee cannot be negative")
    .max(100_000_000, "Default monthly fee exceeds allowed maximum"),
  defaultDueDay: z
    .number()
    .int()
    .min(1, "Due day must be between 1 and 28")
    .max(28, "Due day must be between 1 and 28"),
  lateFeeEnabled: z.boolean(),
  lateFeePaise: z
    .number()
    .int("Late fee must be an integer in paise")
    .min(0, "Late fee cannot be negative")
    .max(10_000_000, "Late fee exceeds allowed maximum"),
  lateFeeGraceDays: z
    .number()
    .int()
    .min(0, "Grace days cannot be negative")
    .max(30, "Grace days cannot exceed 30"),
  receiptPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9-]{2,10}$/,
      "Receipt prefix must be 2–10 uppercase letters, digits, or hyphens"
    ),
});

export const createFeeStructureSchema = z.object({
  batchId: z
    .string()
    .uuid("Invalid batch ID")
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? null : val)),
  name: z
    .string()
    .trim()
    .min(2, "Fee structure name must be at least 2 characters")
    .max(120, "Fee structure name must be 120 characters or fewer"),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  amountPaise: z
    .number()
    .int("Amount must be an integer in paise")
    .min(0, "Amount cannot be negative")
    .max(100_000_000, "Amount exceeds allowed maximum"),
  billingCycle: z
    .enum(["monthly", "quarterly", "annual", "one_time"])
    .default("monthly"),
  dueDay: z
    .number()
    .int()
    .min(1, "Due day must be between 1 and 28")
    .max(28, "Due day must be between 1 and 28")
    .nullable()
    .optional()
    .transform((val) => (val === undefined ? null : val)),
});

export const updateFeeStructureSchema = z
  .object({
    batchId: z.string().uuid("Invalid batch ID").nullable().optional(),
    name: z
      .string()
      .trim()
      .min(2, "Fee structure name must be at least 2 characters")
      .max(120, "Fee structure name must be 120 characters or fewer")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description must be 500 characters or fewer")
      .nullable()
      .optional(),
    amountPaise: z
      .number()
      .int("Amount must be an integer in paise")
      .min(0, "Amount cannot be negative")
      .max(100_000_000, "Amount exceeds allowed maximum")
      .optional(),
    billingCycle: z
      .enum(["monthly", "quarterly", "annual", "one_time"])
      .optional(),
    dueDay: z
      .number()
      .int()
      .min(1, "Due day must be between 1 and 28")
      .max(28, "Due day must be between 1 and 28")
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field must be provided for update",
  });

export type InstituteFeeSettingsInput = z.input<
  typeof instituteFeeSettingsSchema
>;
export type CreateFeeStructureInput = z.input<typeof createFeeStructureSchema>;
export type UpdateFeeStructureInput = z.input<typeof updateFeeStructureSchema>;
