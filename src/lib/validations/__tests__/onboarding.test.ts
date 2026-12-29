import { describe, expect, it } from "vitest";
import {
  normalizeIndianPhone,
  onboardingSchema,
} from "@/lib/validations/onboarding";

describe("onboarding validation", () => {
  it("normalizes 10-digit Indian mobile numbers to +91 format", () => {
    expect(normalizeIndianPhone("98765 43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91-98765-43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("919876543210")).toBe("+919876543210");
  });

  it("accepts valid Indian tuition centre onboarding data", () => {
    const result = onboardingSchema.safeParse({
      instituteName: "Sri Bharathi Tuition Centre",
      ownerName: "Meenakshi Sundaram",
      phone: "9876543210",
      email: "Owner@Bharathi.in",
      address: "42 West Masi Street, Madurai",
      state: "Tamil Nadu",
      city: "Madurai",
      preferredLanguage: "ta",
      currency: "INR",
      feeCollectionCycle: "monthly",
      logoUrl: "",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.phone).toBe("+919876543210");
      expect(result.data.email).toBe("owner@bharathi.in");
      expect(result.data.preferredLanguage).toBe("ta");
    }
  });

  it("rejects invalid phone numbers and non-http logo URLs", () => {
    const badPhone = onboardingSchema.safeParse({
      instituteName: "Test Centre",
      ownerName: "Test Owner",
      phone: "12345",
      email: "owner@example.in",
      address: "10 Anna Salai",
      state: "Tamil Nadu",
      city: "Chennai",
      preferredLanguage: "en",
      currency: "INR",
      feeCollectionCycle: "monthly",
      logoUrl: "javascript:alert(1)",
    });

    expect(badPhone.success).toBe(false);
  });
});
