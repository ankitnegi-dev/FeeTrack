import type { PlanId } from "@/types";

export interface SubscriptionPlanConfig {
  id: PlanId;
  name: string;
  /** Monthly price stored in integer paise (`null` when pricing is custom/TBD). */
  monthlyPricePaise: number | null;
  studentLimit: number | null;
  badge?: string;
  summary: string;
  features: readonly string[];
}

/**
 * Initial proposed MVP subscription plans.
 * Stored as integer paise so billing limits and comparisons never use floats.
 * Pricing values are configurable starting hypotheses pending owner validation.
 */
export const SUBSCRIPTION_PLANS: readonly SubscriptionPlanConfig[] = [
  {
    id: "free",
    name: "Free",
    monthlyPricePaise: 0,
    studentLimit: 20,
    summary: "For solo tuition teachers starting out with digital records.",
    features: [
      "Up to 20 active students",
      "Core dashboard & batch organization",
      "Monthly fee records & partial payments",
      "Accurate outstanding balance tracking",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    monthlyPricePaise: 29900,
    studentLimit: 100,
    badge: "Most Popular",
    summary: "Built for growing neighbourhood tuition centres (30–100 students).",
    features: [
      "Up to 100 active students",
      "Branded PDF receipts (FT-YYYY-XXXX)",
      "English & Tamil WhatsApp reminders",
      "Monthly reports & CSV export",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    monthlyPricePaise: 49900,
    studentLimit: 250,
    summary: "For multi-batch coaching institutes with dedicated staff.",
    features: [
      "Up to 250 active students",
      "Owner, Accountant & Staff role access",
      "Batch-wise & payment-method analytics",
      "Priority audit trail & team management",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPricePaise: null,
    studentLimit: null,
    summary: "For multi-centre coaching brands needing custom limits.",
    features: [
      "Higher or custom student capacity",
      "Custom onboarding & migration support",
      "Prepared for automated billing workflows",
      "Dedicated account assistance",
    ],
  },
] as const;
