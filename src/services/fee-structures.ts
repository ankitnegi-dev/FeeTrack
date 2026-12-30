import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/batches";
import {
  createFeeStructureSchema,
  instituteFeeSettingsSchema,
  updateFeeStructureSchema,
  type CreateFeeStructureInput,
  type InstituteFeeSettingsInput,
  type UpdateFeeStructureInput,
} from "@/lib/validations/fee-structures";
import {
  authorizeInstituteAction,
  mapDatabaseError,
  type ServiceResult,
} from "@/services/errors";
import type { Database } from "@/types/database";

export type InstituteFeeSettingsRow =
  Database["public"]["Tables"]["institute_fee_settings"]["Row"];
export type FeeStructureRow =
  Database["public"]["Tables"]["fee_structures"]["Row"];

export async function getInstituteFeeSettings(): Promise<
  ServiceResult<InstituteFeeSettingsRow | null>
> {
  const auth = await authorizeInstituteAction("fee_settings:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("institute_fee_settings")
    .select("*")
    .eq("institute_id", auth.context.institute.id)
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Unable to load institute fee settings.");
  }

  return { ok: true, data: data ?? null };
}

export async function upsertInstituteFeeSettings(
  input: InstituteFeeSettingsInput
): Promise<ServiceResult<InstituteFeeSettingsRow>> {
  const parsed = instituteFeeSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid fee settings values.",
    };
  }

  const auth = await authorizeInstituteAction("fee_settings:write");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("institute_fee_settings")
    .upsert(
      {
        institute_id: auth.context.institute.id,
        default_monthly_fee_paise: parsed.data.defaultMonthlyFeePaise,
        default_due_day: parsed.data.defaultDueDay,
        late_fee_enabled: parsed.data.lateFeeEnabled,
        late_fee_paise: parsed.data.lateFeePaise,
        late_fee_grace_days: parsed.data.lateFeeGraceDays,
        receipt_prefix: parsed.data.receiptPrefix,
      },
      { onConflict: "institute_id" }
    )
    .select("*")
    .single();

  if (error) {
    return mapDatabaseError(error, "Could not update fee settings.");
  }

  return { ok: true, data };
}

export async function listFeeStructures(options?: {
  activeOnly?: boolean;
}): Promise<ServiceResult<FeeStructureRow[]>> {
  const auth = await authorizeInstituteAction("fee_structures:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("fee_structures")
    .select("*")
    .eq("institute_id", auth.context.institute.id)
    .order("created_at", { ascending: false });

  if (options?.activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    return mapDatabaseError(error, "Unable to load fee structures.");
  }

  return { ok: true, data: data ?? [] };
}

export async function createFeeStructure(
  input: CreateFeeStructureInput
): Promise<ServiceResult<FeeStructureRow>> {
  const parsed = createFeeStructureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid fee structure details.",
    };
  }

  const auth = await authorizeInstituteAction("fee_structures:write");
  if (!auth.ok) return auth;

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  if (parsed.data.batchId) {
    const { data: batch, error: batchErr } = await supabase
      .from("batches")
      .select("id")
      .eq("id", parsed.data.batchId)
      .eq("institute_id", instituteId)
      .maybeSingle();

    if (batchErr) {
      return mapDatabaseError(batchErr, "Unable to verify batch.");
    }
    if (!batch) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: "Referenced batch was not found in this institute.",
      };
    }
  }

  const { data, error } = await supabase
    .from("fee_structures")
    .insert({
      institute_id: instituteId,
      batch_id: parsed.data.batchId,
      name: parsed.data.name,
      description: parsed.data.description,
      amount_paise: parsed.data.amountPaise,
      billing_cycle: parsed.data.billingCycle,
      due_day: parsed.data.dueDay,
      is_active: true,
      created_by: auth.context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return mapDatabaseError(error, "Could not create fee structure.");
  }

  return { ok: true, data };
}

export async function updateFeeStructure(
  feeStructureId: string,
  input: UpdateFeeStructureInput
): Promise<ServiceResult<FeeStructureRow>> {
  const parsedId = uuidSchema.safeParse(feeStructureId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid fee structure ID.",
    };
  }

  const parsed = updateFeeStructureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid fee structure update.",
    };
  }

  const auth = await authorizeInstituteAction("fee_structures:write");
  if (!auth.ok) return auth;

  const v = parsed.data;
  const patch: Database["public"]["Tables"]["fee_structures"]["Update"] = {};

  if (v.batchId !== undefined) patch.batch_id = v.batchId;
  if (v.name !== undefined) patch.name = v.name;
  if (v.description !== undefined) patch.description = v.description;
  if (v.amountPaise !== undefined) patch.amount_paise = v.amountPaise;
  if (v.billingCycle !== undefined) patch.billing_cycle = v.billingCycle;
  if (v.dueDay !== undefined) patch.due_day = v.dueDay;
  if (v.isActive !== undefined) patch.is_active = v.isActive;

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  if (v.batchId) {
    const { data: batch, error: batchErr } = await supabase
      .from("batches")
      .select("id")
      .eq("id", v.batchId)
      .eq("institute_id", instituteId)
      .maybeSingle();

    if (batchErr) {
      return mapDatabaseError(batchErr, "Unable to verify batch.");
    }
    if (!batch) {
      return {
        ok: false,
        code: "NOT_FOUND",
        message: "Referenced batch was not found in this institute.",
      };
    }
  }

  const { data, error } = await supabase
    .from("fee_structures")
    .update(patch)
    .eq("id", parsedId.data)
    .eq("institute_id", instituteId)
    .select("*")
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Could not update fee structure.");
  }

  if (!data) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Fee structure not found in this institute.",
    };
  }

  return { ok: true, data };
}
