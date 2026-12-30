import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  batchAssignmentSchema,
  createBatchSchema,
  updateBatchSchema,
  uuidSchema,
  type BatchAssignmentInput,
  type CreateBatchInput,
  type UpdateBatchInput,
} from "@/lib/validations/batches";
import {
  authorizeInstituteAction,
  mapDatabaseError,
  type ServiceResult,
} from "@/services/errors";
import type { Database } from "@/types/database";

export type BatchRow = Database["public"]["Tables"]["batches"]["Row"];
export type StudentBatchRow =
  Database["public"]["Tables"]["student_batches"]["Row"];

export async function listInstituteBatches(options?: {
  status?: "active" | "archived";
}): Promise<ServiceResult<BatchRow[]>> {
  const auth = await authorizeInstituteAction("batches:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("batches")
    .select("*")
    .eq("institute_id", auth.context.institute.id)
    .order("created_at", { ascending: false });

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  const { data, error } = await query;
  if (error) {
    return mapDatabaseError(error, "Unable to load batches.");
  }

  return { ok: true, data: data ?? [] };
}

export async function createInstituteBatch(
  input: CreateBatchInput
): Promise<ServiceResult<BatchRow>> {
  const parsed = createBatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "Please check batch details.",
    };
  }

  const auth = await authorizeInstituteAction("batches:write");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("batches")
    .insert({
      institute_id: auth.context.institute.id,
      name: parsed.data.name,
      subject: parsed.data.subject,
      teacher_name: parsed.data.teacherName,
      description: parsed.data.description,
      monthly_fee_paise: parsed.data.monthlyFeePaise,
      status: "active",
      created_by: auth.context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return mapDatabaseError(error, "Could not create batch.");
  }

  return { ok: true, data };
}

export async function updateInstituteBatch(
  batchId: string,
  input: UpdateBatchInput
): Promise<ServiceResult<BatchRow>> {
  const parsedId = uuidSchema.safeParse(batchId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid batch ID.",
    };
  }

  const parsed = updateBatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid batch update payload.",
    };
  }

  const requiredPermission =
    parsed.data.status === "archived" ? "batches:archive" : "batches:write";
  const auth = await authorizeInstituteAction(requiredPermission);
  if (!auth.ok) return auth;

  const v = parsed.data;
  const patch: Database["public"]["Tables"]["batches"]["Update"] = {};

  if (v.name !== undefined) patch.name = v.name;
  if (v.subject !== undefined) patch.subject = v.subject;
  if (v.teacherName !== undefined) patch.teacher_name = v.teacherName;
  if (v.description !== undefined) patch.description = v.description;
  if (v.monthlyFeePaise !== undefined) patch.monthly_fee_paise = v.monthlyFeePaise;
  if (v.status !== undefined) patch.status = v.status;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("batches")
    .update(patch)
    .eq("id", parsedId.data)
    .eq("institute_id", auth.context.institute.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Could not update batch.");
  }

  if (!data) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Batch not found in this institute.",
    };
  }

  return { ok: true, data };
}

export async function archiveInstituteBatch(
  batchId: string
): Promise<ServiceResult<BatchRow>> {
  return updateInstituteBatch(batchId, { status: "archived" });
}

/**
 * Assigns an existing student in the caller's institute to an active batch
 * in the same institute without duplicating student records.
 */
export async function assignStudentToBatch(
  input: BatchAssignmentInput
): Promise<ServiceResult<StudentBatchRow>> {
  const parsed = batchAssignmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "Invalid batch assignment.",
    };
  }

  const auth = await authorizeInstituteAction("batches:write");
  if (!auth.ok) return auth;

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  const [
    { data: student, error: studentErr },
    { data: batch, error: batchErr },
  ] = await Promise.all([
    supabase
      .from("students")
      .select("id, status")
      .eq("id", parsed.data.studentId)
      .eq("institute_id", instituteId)
      .maybeSingle(),
    supabase
      .from("batches")
      .select("id, status")
      .eq("id", parsed.data.batchId)
      .eq("institute_id", instituteId)
      .maybeSingle(),
  ]);

  if (studentErr) {
    return mapDatabaseError(studentErr, "Unable to verify student.");
  }
  if (batchErr) {
    return mapDatabaseError(batchErr, "Unable to verify batch.");
  }

  if (!student || student.status === "archived") {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Active or inactive student not found in this institute.",
    };
  }

  if (!batch || batch.status !== "active") {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Active batch not found in this institute.",
    };
  }

  const { data, error } = await supabase
    .from("student_batches")
    .insert({
      institute_id: instituteId,
      student_id: parsed.data.studentId,
      batch_id: parsed.data.batchId,
      assigned_by: auth.context.user.id,
    })
    .select("*")
    .single();

  if (error) {
    return mapDatabaseError(error, "Could not assign student to batch.");
  }

  return { ok: true, data };
}

export async function removeStudentFromBatch(
  input: BatchAssignmentInput
): Promise<ServiceResult<{ removed: boolean }>> {
  const parsed = batchAssignmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "Invalid batch removal input.",
    };
  }

  const auth = await authorizeInstituteAction("batches:write");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("student_batches")
    .delete()
    .eq("institute_id", auth.context.institute.id)
    .eq("student_id", parsed.data.studentId)
    .eq("batch_id", parsed.data.batchId)
    .select("id");

  if (error) {
    return mapDatabaseError(error, "Could not remove student from batch.");
  }

  if (!data || data.length === 0) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Student assignment was not found in this batch.",
    };
  }

  return { ok: true, data: { removed: true } };
}
