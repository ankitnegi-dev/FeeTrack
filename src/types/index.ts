export type AppLocale = "en" | "ta";

export type InstituteRole = "owner" | "accountant" | "staff";

export type PlanId = "free" | "starter" | "growth" | "pro";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled";

export type FeeCollectionCycle = "monthly" | "quarterly" | "annual";

export type BatchStatus = "active" | "archived";

export type StudentStatus = "active" | "inactive" | "archived";

export type StudentGender = "male" | "female" | "other" | "prefer_not_to_say";

export type FeeBillingCycle = "monthly" | "quarterly" | "annual" | "one_time";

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
