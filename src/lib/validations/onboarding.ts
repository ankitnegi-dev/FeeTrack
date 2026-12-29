import { z } from "zod";

/**
 * Normalizes and validates Indian mobile numbers (e.g., 9876543210 or +91 98765 43210)
 * as well as standard 10-15 digit phone numbers with optional leading `+`.
 */
export function normalizeIndianPhone(rawPhone: string): string {
  const cleaned = rawPhone.replace(/[\s()-]/g, "").trim();
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export const onboardingSchema = z.object({
  instituteName: z
    .string()
    .trim()
    .min(2, "Institute name must be at least 2 characters")
    .max(120, "Institute name must be 120 characters or fewer"),
  ownerName: z
    .string()
    .trim()
    .min(2, "Owner name must be at least 2 characters")
    .max(100, "Owner name must be 100 characters or fewer"),
  phone: z
    .string()
    .trim()
    .min(10, "Enter a valid 10-digit mobile number")
    .max(18, "Phone number is too long")
    .transform(normalizeIndianPhone)
    .refine(
      (val) => /^(\+91[6-9]\d{9}|\+\d{10,15})$/.test(val),
      "Enter a valid Indian mobile number (e.g., 9876543210 or +919876543210)"
    ),
  email: z
    .string()
    .trim()
    .min(1, "Institute email is required")
    .email("Enter a valid email address")
    .transform((value) => value.toLowerCase()),
  address: z
    .string()
    .trim()
    .min(5, "Address must be at least 5 characters")
    .max(300, "Address must be 300 characters or fewer"),
  state: z
    .string()
    .trim()
    .min(2, "State is required")
    .max(80, "State must be 80 characters or fewer"),
  city: z
    .string()
    .trim()
    .min(2, "City is required")
    .max(80, "City must be 80 characters or fewer"),
  preferredLanguage: z.enum(["en", "ta"], {
    message: "Select English or Tamil",
  }),
  currency: z.literal("INR", {
    message: "Currency must be INR",
  }),
  feeCollectionCycle: z.enum(["monthly", "quarterly", "annual"], {
    message: "Select a valid fee collection cycle",
  }),
  logoUrl: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine(
      (val) =>
        val === "" ||
        (/^https?:\/\//i.test(val) && z.string().url().safeParse(val).success),
      "Logo URL must start with http:// or https://"
    ),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type OnboardingFormValues = z.input<typeof onboardingSchema>;
