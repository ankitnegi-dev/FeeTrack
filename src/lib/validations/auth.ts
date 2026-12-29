import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .min(1, "Email address is required")
  .email("Enter a valid email address")
  .transform((value) => value.toLowerCase());

const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password cannot exceed 72 characters");

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(100, "Full name must be 100 characters or fewer"),
  email: emailField,
  password: passwordField,
  instituteName: z
    .string()
    .trim()
    .min(2, "Institute name must be at least 2 characters")
    .max(120, "Institute name must be 120 characters or fewer"),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z
  .object({
    password: passwordField,
    confirmPassword: z.string().min(1, "Please confirm your password"),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Prevents open-redirect attacks on `next` / `redirectTo` query parameters.
 * Allows only relative app paths starting with a single `/`.
 */
export function sanitizeRedirectPath(
  nextPath: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!nextPath) {
    return fallback;
  }

  const trimmed = nextPath.trim();

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback;
  }

  // Avoid redirecting back into public auth forms after login
  if (
    trimmed === "/login" ||
    trimmed === "/register" ||
    trimmed === "/forgot-password"
  ) {
    return fallback;
  }

  return trimmed;
}
