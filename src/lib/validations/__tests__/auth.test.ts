import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
} from "@/lib/validations/auth";

describe("auth validation schemas", () => {
  it("normalizes email and validates login payload", () => {
    const parsed = loginSchema.parse({
      email: "  Owner@TuitionCentre.IN ",
      password: "Password123",
    });

    expect(parsed.email).toBe("owner@tuitioncentre.in");
    expect(parsed.password).toBe("Password123");
  });

  it("requires full name, institute name, valid email, and min-8 password on register", () => {
    const valid = registerSchema.safeParse({
      fullName: "Meenakshi Sundaram",
      instituteName: "Sri Bharathi Tuition Centre",
      email: "owner@example.in",
      password: "StrongPassword123",
    });
    expect(valid.success).toBe(true);

    const shortPass = registerSchema.safeParse({
      fullName: "Meenakshi Sundaram",
      instituteName: "Sri Bharathi Tuition Centre",
      email: "owner@example.in",
      password: "short",
    });
    expect(shortPass.success).toBe(false);
  });

  it("rejects mismatched confirmPassword in resetPasswordSchema", () => {
    const mismatch = resetPasswordSchema.safeParse({
      password: "NewPassword123",
      confirmPassword: "DifferentPassword123",
    });
    expect(mismatch.success).toBe(false);

    const match = resetPasswordSchema.safeParse({
      password: "NewPassword123",
      confirmPassword: "NewPassword123",
    });
    expect(match.success).toBe(true);
  });

  it("validates forgotPasswordSchema email", () => {
    expect(
      forgotPasswordSchema.safeParse({ email: "bad-email" }).success
    ).toBe(false);
    expect(
      forgotPasswordSchema.safeParse({ email: "USER@EXAMPLE.COM" }).success
    ).toBe(true);
  });
});

describe("sanitizeRedirectPath", () => {
  it("allows safe internal relative paths", () => {
    expect(sanitizeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/onboarding?setup=pending")).toBe(
      "/onboarding?setup=pending"
    );
    expect(sanitizeRedirectPath("/students/new")).toBe("/students/new");
  });

  it("blocks open redirects and auth-route redirect loops", () => {
    expect(sanitizeRedirectPath("https://evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/login")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/register")).toBe("/dashboard");
    expect(sanitizeRedirectPath(null)).toBe("/dashboard");
  });
});
