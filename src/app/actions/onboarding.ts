"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  onboardingSchema,
  type OnboardingFormValues,
} from "@/lib/validations/onboarding";
import { completeInstituteOnboarding } from "@/services/onboarding";

export type OnboardingActionResult = {
  ok: false;
  code?:
    | "UNAUTHENTICATED"
    | "SCHEMA_NOT_READY"
    | "PERMISSION_DENIED"
    | "ONBOARDING_FAILED";
  message: string;
};

export async function completeOnboardingAction(
  values: OnboardingFormValues
): Promise<OnboardingActionResult> {
  const parsed = onboardingSchema.safeParse(values);

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Please check all institute details.",
    };
  }

  const result = await completeInstituteOnboarding(parsed.data);

  if (!result.ok) {
    if (result.code === "UNAUTHENTICATED") {
      redirect("/login?next=/onboarding");
    }

    return {
      ok: false,
      code: result.code,
      message: result.message,
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}
