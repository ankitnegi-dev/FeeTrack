export type AppLocale = "en" | "ta";

export type InstituteRole = "owner" | "accountant" | "staff";

export type PlanId = "free" | "starter" | "growth" | "pro";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled";

export type FeeCollectionCycle = "monthly" | "quarterly" | "annual";

export type NavigationIconKey =
  | "dashboard"
  | "students"
  | "batches"
  | "fees"
  | "payments"
  | "receipts"
  | "reminders"
  | "reports"
  | "settings";
