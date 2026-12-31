import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearchTerm } from "@/lib/utils/postgrest";
import {
  batchAssignmentSchema,
  batchListQuerySchema,
  createBatchSchema,
  updateBatchSchema,
  uuidSchema,
  type BatchAssignmentInput,
  type BatchListQueryInput,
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

export interface BatchWithCounts extends BatchRow {
  activeStudentCount: number;
  totalStudentCount: number;
}

export interface PaginatedBatchesResult {
  items: BatchWithCounts[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface BatchRosterStudent {
  id: string;
  student_code: string;
  full_name: string;
  parent_name: string;
  parent_phone: string;
  monthly_fee_paise: number;
  status: "active" | "inactive" | "archived";
  enrollment_date: string;
  assignedAt: string;
}

export interface BatchDetailResult {
  batch: BatchRow;
  students: BatchRosterStudent[];
  activeStudentCount: number;
  totalStudentCount: number;
}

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

export async function listInstituteBatchesPaginated(
  input?: BatchListQueryInput
): Promise<ServiceResult<PaginatedBatchesResult>> {
  const parsed = batchListQuerySchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid batch list parameters.",
    };
  }

  const auth = await authorizeInstituteAction("batches:read");
  if (!auth.ok) return auth;

  const { search, status, page, pageSize } = parsed.data;
  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("batches")
    .select("*", { count: "exact" })
    .eq("institute_id", instituteId);

  if (status !== "all") {
    query = query.eq("status", status);
  }

  const term = sanitizePostgrestSearchTerm(search);
  if (term) {
    query = query.or(
      [
        `name.ilike.%${term}%`,
        `subject.ilike.%${term}%`,
        `teacher_name.ilike.%${term}%`,
      ].join(",")
    );
  }

  const { data: rows, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    return mapDatabaseError(error, "Unable to load batches.");
  }

  const batchRows = rows ?? [];
  const totalCount = count ?? batchRows.length;
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);

  const countMap = new Map<string, { active: number; total: number }>();

  if (batchRows.length > 0) {
    const batchIds = batchRows.map((b) => b.id);
    const { data: links, error: linksError } = await supabase
      .from("student_batches")
      .select("batch_id, student_id")
      .eq("institute_id", instituteId)
      .in("batch_id", batchIds);

    if (linksError) {
      return mapDatabaseError(
        linksError,
        "Unable to load batch enrollment counts."
      );
    }

    if (links && links.length > 0) {
      const uniqueStudentIds = Array.from(
        new Set(links.map((l) => l.student_id))
      );
      const { data: students, error: studentsError } = await supabase
        .from("students")
        .select("id, status")
        .eq("institute_id", instituteId)
        .in("id", uniqueStudentIds);

      if (studentsError) {
        return mapDatabaseError(
          studentsError,
          "Unable to resolve student enrollment counts."
        );
      }

      const statusByStudent = new Map(
        (students ?? []).map((s) => [s.id, s.status])
      );

      for (const link of links) {
        const studentStatus = statusByStudent.get(link.student_id);
        if (!studentStatus || studentStatus === "archived") {
          continue;
        }
        const entry = countMap.get(link.batch_id) ?? { active: 0, total: 0 };
        entry.total += 1;
        if (studentStatus === "active") {
          entry.active += 1;
        }
        countMap.set(link.batch_id, entry);
      }
    }
  }

  const items: BatchWithCounts[] = batchRows.map((batch) => {
    const counts = countMap.get(batch.id) ?? { active: 0, total: 0 };
    return {
      ...batch,
      activeStudentCount: counts.active,
      totalStudentCount: counts.total,
    };
  });

  return {
    ok: true,
    data: {
      items,
      totalCount,
      page,
      pageSize,
      totalPages,
    },
  };
}

export async function getInstituteBatchDetail(
  batchId: string
): Promise<ServiceResult<BatchDetailResult>> {
  const parsedId = uuidSchema.safeParse(batchId);
  if (!parsedId.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid batch ID.",
    };
  }

  const auth = await authorizeInstituteAction("batches:read");
  if (!auth.ok) return auth;

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  const { data: batch, error } = await supabase
    .from("batches")
    .select("*")
    .eq("id", parsedId.data)
    .eq("institute_id", instituteId)
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Unable to load batch details.");
  }

  if (!batch) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Batch not found in this institute.",
    };
  }

  const { data: links, error: linksError } = await supabase
    .from("student_batches")
    .select("student_id, assigned_at")
    .eq("institute_id", instituteId)
    .eq("batch_id", batch.id);

  if (linksError) {
    return mapDatabaseError(linksError, "Unable to load batch roster.");
  }

  const roster: BatchRosterStudent[] = [];
  if (links && links.length > 0) {
    const assignedAtByStudent = new Map(
      links.map((l) => [l.student_id, l.assigned_at])
    );
    const { data: students, error: studentsError } = await supabase
      .from("students")
      .select(
        "id, student_code, full_name, parent_name, parent_phone, monthly_fee_paise, status, enrollment_date"
      )
      .eq("institute_id", instituteId)
      .in("id", Array.from(assignedAtByStudent.keys()));

    if (studentsError) {
      return mapDatabaseError(studentsError, "Unable to load batch students.");
    }

    for (const st of students ?? []) {
      if (st.status === "archived") {
        continue;
      }
      roster.push({
        id: st.id,
        student_code: st.student_code,
        full_name: st.full_name,
        parent_name: st.parent_name,
        parent_phone: st.parent_phone,
        monthly_fee_paise: st.monthly_fee_paise,
        status: st.status,
        enrollment_date: st.enrollment_date,
        assignedAt: assignedAtByStudent.get(st.id) ?? st.enrollment_date,
      });
    }

    roster.sort((a, b) => a.full_name.localeCompare(b.full_name));
  }

  const activeStudentCount = roster.filter((s) => s.status === "active").length;

  return {
    ok: true,
    data: {
      batch,
      students: roster,
      activeStudentCount,
      totalStudentCount: roster.length,
    },
  };
}
