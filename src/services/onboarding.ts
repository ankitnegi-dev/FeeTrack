import "server-only";

import { classifySupabaseError } from "@/lib/auth/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { OnboardingInput } from "@/lib/validations/onboarding";

export type OnboardingServiceResult =
  | {
      ok: true;
      instituteId: string;
      alreadyExisted?: boolean;
    }
  | {
      ok: false;
      code:
        | "UNAUTHENTICATED"
        | "SCHEMA_NOT_READY"
        | "PERMISSION_DENIED"
        | "ONBOARDING_FAILED";
      message: string;
    };

/**
 * Executes atomic institute creation, owner membership creation, profile sync,
 * and Free plan initialization via the `complete_institute_onboarding` RPC.
 */
export async function completeInstituteOnboarding(
  input: OnboardingInput
): Promise<OnboardingServiceResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      message: "Your session has expired. Please sign in again.",
    };
  }

  const { data, error } = await supabase.rpc("complete_institute_onboarding", {
    p_institute_name: input.instituteName,
    p_owner_name: input.ownerName,
    p_phone: input.phone,
    p_email: input.email,
    p_address: input.address,
    p_state: input.state,
    p_city: input.city,
    p_preferred_language: input.preferredLanguage,
    p_currency: input.currency,
    p_fee_collection_cycle: input.feeCollectionCycle,
    p_logo_url: input.logoUrl || null,
  });

  if (error) {
    if (error.message?.includes("ALREADY_ONBOARDED")) {
      const { data: existing, error: existingErr } = await supabase
        .from("institute_members")
        .select("institute_id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .limit(1)
        .maybeSingle();

      if (existingErr && classifySupabaseError(existingErr) === "permission_denied") {
        return {
          ok: false,
          code: "PERMISSION_DENIED",
          message:
            "Your account already has a membership, but PostgreSQL table permissions (GRANTs) need to be applied. Run supabase/migrations/202612290002_milestone2_table_grants.sql in Supabase SQL Editor.",
        };
      }

      if (existing) {
        return {
          ok: true,
          instituteId: existing.institute_id,
          alreadyExisted: true,
        };
      }
    }

    const category = classifySupabaseError(error);

    if (category === "missing_schema") {
      return {
        ok: false,
        code: "SCHEMA_NOT_READY",
        message:
          "Onboarding database tables or RPC are not applied yet. Run supabase/migrations/202612290001_milestone2_auth_onboarding.sql in your Supabase SQL Editor first.",
      };
    }

    if (category === "permission_denied") {
      return {
        ok: false,
        code: "PERMISSION_DENIED",
        message:
          "Database permission denied (SQLSTATE 42501). Run supabase/migrations/202612290002_milestone2_table_grants.sql in your Supabase SQL Editor to grant table and RPC access.",
      };
    }

    return {
      ok: false,
      code: "ONBOARDING_FAILED",
      message: "Could not save your institute details. Please try again.",
    };
  }

  const createdRow = Array.isArray(data) ? data[0] : data;
  if (!createdRow?.institute_id) {
    return {
      ok: false,
      code: "ONBOARDING_FAILED",
      message: "Institute creation did not return a valid record.",
    };
  }

  return {
    ok: true,
    instituteId: createdRow.institute_id,
  };
}
