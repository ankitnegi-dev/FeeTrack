import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  createStudentSchema,
  updateStudentSchema,
  type CreateStudentInput,
  type UpdateStudentInput,
} from "@/lib/validations/students";
import { uuidSchema } from "@/lib/validations/batches";
import {
  authorizeInstituteAction,
  mapDatabaseError,
  type ServiceResult,
} from "@/services/errors";
import type { Database } from "@/types/database";

export type StudentRow = Database["public"]["Tables"]["students"]["Row"];

export interface StudentQuotaSummary {
  planId: string;
  subscriptionStatus: string;
  activeStudentCount: number;
  studentLimit: number | null;
  remainingSlots: number | null;
  canAddStudents: boolean;
}

export async function getInstituteStudentQuota(): Promise<
  ServiceResult<StudentQuotaSummary>
> {
  const auth = await authorizeInstituteAction("students:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_institute_student_quota", {
    p_institute_id: auth.context.institute.id,
  });

  if (error) {
    return mapDatabaseError(error, "Unable to fetch institute student quota.");
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      ok: false,
      code: "DATABASE_ERROR",
      message: "Student quota lookup returned no rows.",
    };
  }

  return {
    ok: true,
    data: {
      planId: row.plan_id,
      subscriptionStatus: row.subscription_status,
      activeStudentCount: row.active_student_count,
      studentLimit: row.student_limit,
      remainingSlots: row.remaining_slots,
      canAddStudents: row.can_add_students,
    },
  };
}

export async function listInstituteStudents(options?: {
  status?: "active" | "inactive" | "archived";
}): Promise<ServiceResult<StudentRow[]>> {
  const auth = await authorizeInstituteAction("students:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("students")
    .select("*")
    .eq("institute_id", auth.context.institute.id)
    .order("created_at", { ascending: false });

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  const { data, error } = await query;
  if (error) {
    return mapDatabaseError(error, "Unable to load students.");
  }

  return { ok: true, data: data ?? [] };
}

export async function getInstituteStudentById(
  studentId: string
): Promise<ServiceResult<StudentRow>> {
  const parsedId = uuidSchema.safeParse(studentId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid student ID.",
    };
  }

  const auth = await authorizeInstituteAction("students:read");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("students")
    .select("*")
    .eq("id", parsedId.data)
    .eq("institute_id", auth.context.institute.id)
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Unable to load student record.");
  }

  if (!data) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Student not found in this institute.",
    };
  }

  return { ok: true, data };
}

/**
 * Creates a student atomically inside PostgreSQL while locking the institute's
 * subscription row (`SELECT ... FOR UPDATE`) to prevent concurrent quota bypass.
 */
export async function createInstituteStudent(
  input: CreateStudentInput
): Promise<ServiceResult<StudentRow>> {
  const parsed = createStudentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Please check student details.",
    };
  }

  const auth = await authorizeInstituteAction("students:write");
  if (!auth.ok) return auth;

  const supabase = await createSupabaseServerClient();
  const v = parsed.data;

  const { data, error } = await supabase.rpc("create_student_with_limit_check", {
    p_institute_id: auth.context.institute.id,
    p_full_name: v.fullName,
    p_parent_name: v.parentName,
    p_parent_phone: v.parentPhone,
    p_student_code: v.studentCode,
    p_parent_email: v.parentEmail,
    p_student_phone: v.studentPhone,
    p_date_of_birth: v.dateOfBirth,
    p_gender: v.gender,
    p_address: v.address,
    p_enrollment_date: v.enrollmentDate,
    p_monthly_fee_paise: v.monthlyFeePaise,
    p_status: v.status,
    p_notes: v.notes,
    p_batch_id: v.batchId,
  });

  if (error) {
    return mapDatabaseError(error, "Could not create student record.");
  }

  if (!data) {
    return {
      ok: false,
      code: "DATABASE_ERROR",
      message: "Student creation did not return a record.",
    };
  }

  return { ok: true, data };
}

export async function updateInstituteStudent(
  studentId: string,
  input: UpdateStudentInput
): Promise<ServiceResult<StudentRow>> {
  const parsedId = uuidSchema.safeParse(studentId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid student ID.",
    };
  }

  const parsed = updateStudentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid student update payload.",
    };
  }

  const requiredPermission =
    parsed.data.status === "archived" ? "students:archive" : "students:write";
  const auth = await authorizeInstituteAction(requiredPermission);
  if (!auth.ok) return auth;

  const v = parsed.data;
  const patch: Database["public"]["Tables"]["students"]["Update"] = {};

  if (v.studentCode !== undefined) patch.student_code = v.studentCode;
  if (v.fullName !== undefined) patch.full_name = v.fullName;
  if (v.parentName !== undefined) patch.parent_name = v.parentName;
  if (v.parentPhone !== undefined) patch.parent_phone = v.parentPhone;
  if (v.parentEmail !== undefined) patch.parent_email = v.parentEmail;
  if (v.studentPhone !== undefined) patch.student_phone = v.studentPhone;
  if (v.dateOfBirth !== undefined) patch.date_of_birth = v.dateOfBirth;
  if (v.gender !== undefined) patch.gender = v.gender;
  if (v.address !== undefined) patch.address = v.address;
  if (v.enrollmentDate !== undefined) patch.enrollment_date = v.enrollmentDate;
  if (v.monthlyFeePaise !== undefined) patch.monthly_fee_paise = v.monthlyFeePaise;
  if (v.status !== undefined) patch.status = v.status;
  if (v.notes !== undefined) patch.notes = v.notes;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("students")
    .update(patch)
    .eq("id", parsedId.data)
    .eq("institute_id", auth.context.institute.id)
    .select("*")
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Could not update student record.");
  }

  if (!data) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Student not found in this institute.",
    };
  }

  return { ok: true, data };
}

/**
 * Soft-archives a student while preserving historical relationships and records.
 */
export async function archiveInstituteStudent(
  studentId: string
): Promise<ServiceResult<StudentRow>> {
  return updateInstituteStudent(studentId, { status: "archived" });
}
