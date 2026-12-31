import "server-only";

import { formatPaiseToRupeesInput } from "@/lib/format/currency";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CsvValidationError,
  STUDENT_CSV_EXPORT_HEADERS,
  buildSafeCsvFilename,
  normalizeImportedCsvPhoneValue,
  parseStudentImportCsv,
  serializeCsv,
} from "@/lib/utils/csv";
import { buildStudentSearchOrFilter } from "@/lib/utils/postgrest";
import {
  createStudentSchema,
  csvStudentRowFieldSchema,
  setStudentStatusSchema,
  studentListQuerySchema,
  updateStudentSchema,
  type CreateStudentInput,
  type StudentListQueryInput,
  type UpdateStudentInput,
} from "@/lib/validations/students";
import { uuidSchema } from "@/lib/validations/batches";
import {
  authorizeInstituteAction,
  mapDatabaseError,
  type ServiceResult,
  type ValidationRowError,
} from "@/services/errors";
import type { StudentStatus } from "@/types";
import type { Database, Json } from "@/types/database";

export type StudentRow = Database["public"]["Tables"]["students"]["Row"];

export interface AssignedBatchSummary {
  id: string;
  name: string;
  subject: string;
  status: "active" | "archived";
  assignedAt: string;
}

export interface StudentListItem extends StudentRow {
  batches: AssignedBatchSummary[];
}

export interface PaginatedStudentsResult {
  items: StudentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface StudentDetailResult {
  student: StudentRow;
  batches: AssignedBatchSummary[];
}

export interface ImportedStudentSummaryItem {
  id: string;
  studentCode: string;
  fullName: string;
  status: "active" | "inactive";
  batchId: string | null;
}

export interface StudentBatchImportResult {
  importedCount: number;
  activeImportedCount: number;
  inactiveImportedCount: number;
  activeStudentCountAfter: number;
  studentLimit: number | null;
  importedStudents: ImportedStudentSummaryItem[];
}

export interface StudentCsvExportResult {
  csv: string;
  filename: string;
  rowCount: number;
}

const MAX_CSV_IMPORT_BYTES = 1_048_576; // 1 MB
const MAX_CSV_IMPORT_ROWS = 300;
const MAX_CSV_EXPORT_ROWS = 5_000;
const UUID_FILTER_CHUNK_SIZE = 100;

function chunkValues<T>(
  values: readonly T[],
  chunkSize = UUID_FILTER_CHUNK_SIZE
): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += chunkSize) {
    chunks.push(values.slice(i, i + chunkSize));
  }
  return chunks;
}

function compareStudentsDesc(a: StudentRow, b: StudentRow): number {
  const aMs = Date.parse(a.created_at);
  const bMs = Date.parse(b.created_at);
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return bMs - aMs;
  }
  const createdCmp = b.created_at.localeCompare(a.created_at);
  return createdCmp !== 0 ? createdCmp : b.id.localeCompare(a.id);
}

async function fetchAssignedBatchesByStudentIds(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  instituteId: string,
  studentIds: readonly string[]
): Promise<
  | { ok: true; map: Map<string, AssignedBatchSummary[]> }
  | { ok: false; failure: ServiceResult<never> }
> {
  const map = new Map<string, AssignedBatchSummary[]>();
  const uniqueStudentIds = Array.from(new Set(studentIds));
  if (uniqueStudentIds.length === 0) {
    return { ok: true, map };
  }

  const allLinks: Array<{
    student_id: string;
    batch_id: string;
    assigned_at: string;
  }> = [];

  for (const studentChunk of chunkValues(uniqueStudentIds)) {
    const { data: chunkLinks, error: linksError } = await supabase
      .from("student_batches")
      .select("student_id, batch_id, assigned_at")
      .eq("institute_id", instituteId)
      .in("student_id", studentChunk);

    if (linksError) {
      return {
        ok: false,
        failure: mapDatabaseError(linksError, "Unable to load batch assignments."),
      };
    }

    if (chunkLinks && chunkLinks.length > 0) {
      allLinks.push(...chunkLinks);
    }
  }

  if (allLinks.length === 0) {
    return { ok: true, map };
  }

  const uniqueBatchIds = Array.from(new Set(allLinks.map((l) => l.batch_id)));
  const batchById = new Map<
    string,
    { id: string; name: string; subject: string; status: "active" | "archived" }
  >();

  for (const batchChunk of chunkValues(uniqueBatchIds)) {
    const { data: chunkBatches, error: batchesError } = await supabase
      .from("batches")
      .select("id, name, subject, status")
      .eq("institute_id", instituteId)
      .in("id", batchChunk);

    if (batchesError) {
      return {
        ok: false,
        failure: mapDatabaseError(batchesError, "Unable to load assigned batches."),
      };
    }

    for (const batch of chunkBatches ?? []) {
      batchById.set(batch.id, batch);
    }
  }

  const seenAssignments = new Set<string>();
  for (const link of allLinks) {
    const assignmentKey = `${link.student_id}:${link.batch_id}`;
    if (seenAssignments.has(assignmentKey)) continue;
    seenAssignments.add(assignmentKey);

    const batch = batchById.get(link.batch_id);
    if (!batch) continue;
    const list = map.get(link.student_id) ?? [];
    list.push({
      id: batch.id,
      name: batch.name,
      subject: batch.subject,
      status: batch.status,
      assignedAt: link.assigned_at,
    });
    map.set(link.student_id, list);
  }

  for (const [sid, list] of map.entries()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
    map.set(sid, list);
  }

  return { ok: true, map };
}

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

export async function setInstituteStudentStatus(
  studentId: string,
  status: StudentStatus
): Promise<ServiceResult<StudentRow>> {
  const parsed = setStudentStatusSchema.safeParse({ status });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Invalid student status.",
    };
  }

  return updateInstituteStudent(studentId, { status: parsed.data.status });
}

export async function listInstituteStudentsPaginated(
  input?: StudentListQueryInput
): Promise<ServiceResult<PaginatedStudentsResult>> {
  const parsed = studentListQuerySchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid student list parameters.",
    };
  }

  const auth = await authorizeInstituteAction("students:read");
  if (!auth.ok) return auth;

  const { search, status, batchId, page, pageSize } = parsed.data;
  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  let batchFilteredStudentIds: string[] | null = null;
  if (batchId !== "all") {
    const { data: batchLinks, error: linkErr } = await supabase
      .from("student_batches")
      .select("student_id")
      .eq("institute_id", instituteId)
      .eq("batch_id", batchId);

    if (linkErr) {
      return mapDatabaseError(linkErr, "Unable to filter students by batch.");
    }

    batchFilteredStudentIds = Array.from(
      new Set((batchLinks ?? []).map((row) => row.student_id))
    );

    if (batchFilteredStudentIds.length === 0) {
      return {
        ok: true,
        data: {
          items: [],
          totalCount: 0,
          page,
          pageSize,
          totalPages: 0,
        },
      };
    }
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const orFilter = buildStudentSearchOrFilter(search);

  let studentRows: StudentRow[] = [];
  let totalCount = 0;

  if (
    batchFilteredStudentIds !== null &&
    batchFilteredStudentIds.length > UUID_FILTER_CHUNK_SIZE
  ) {
    const dedupedStudents = new Map<string, StudentRow>();

    for (const idChunk of chunkValues(batchFilteredStudentIds)) {
      let chunkQuery = supabase
        .from("students")
        .select("*")
        .eq("institute_id", instituteId)
        .in("id", idChunk);

      if (status !== "all") {
        chunkQuery = chunkQuery.eq("status", status);
      }

      if (orFilter) {
        chunkQuery = chunkQuery.or(orFilter);
      }

      const { data: chunkRows, error: chunkError } = await chunkQuery;
      if (chunkError) {
        return mapDatabaseError(chunkError, "Unable to load students.");
      }

      for (const row of chunkRows ?? []) {
        dedupedStudents.set(row.id, row);
      }
    }

    const sortedMatching = Array.from(dedupedStudents.values()).sort(
      compareStudentsDesc
    );
    totalCount = sortedMatching.length;
    studentRows = sortedMatching.slice(from, to + 1);
  } else {
    let query = supabase
      .from("students")
      .select("*", { count: "exact" })
      .eq("institute_id", instituteId);

    if (status !== "all") {
      query = query.eq("status", status);
    }

    if (batchFilteredStudentIds !== null) {
      query = query.in("id", batchFilteredStudentIds);
    }

    if (orFilter) {
      query = query.or(orFilter);
    }

    const { data: rows, count, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);

    if (error) {
      return mapDatabaseError(error, "Unable to load students.");
    }

    studentRows = rows ?? [];
    totalCount = count ?? studentRows.length;
  }

  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);

  const batchResult = await fetchAssignedBatchesByStudentIds(
    supabase,
    instituteId,
    studentRows.map((s) => s.id)
  );
  if (!batchResult.ok) {
    return batchResult.failure;
  }

  const items: StudentListItem[] = studentRows.map((row) => ({
    ...row,
    batches: batchResult.map.get(row.id) ?? [],
  }));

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

export async function getInstituteStudentDetail(
  studentId: string
): Promise<ServiceResult<StudentDetailResult>> {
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

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  const { data: student, error } = await supabase
    .from("students")
    .select("*")
    .eq("id", parsedId.data)
    .eq("institute_id", instituteId)
    .maybeSingle();

  if (error) {
    return mapDatabaseError(error, "Unable to load student details.");
  }

  if (!student) {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Student not found in this institute.",
    };
  }

  const batchResult = await fetchAssignedBatchesByStudentIds(
    supabase,
    instituteId,
    [student.id]
  );
  if (!batchResult.ok) {
    return batchResult.failure;
  }

  return {
    ok: true,
    data: {
      student,
      batches: batchResult.map.get(student.id) ?? [],
    },
  };
}

/**
 * Parses, validates, and atomically imports student CSV rows inside PostgreSQL
 * via `import_students_batch` (`subscriptions FOR UPDATE` lock, all-or-nothing rollback).
 */
export async function importInstituteStudentsFromCsv(input: {
  csvText: string;
}): Promise<ServiceResult<StudentBatchImportResult>> {
  if (typeof input?.csvText !== "string" || input.csvText.trim().length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "CSV content is empty.",
    };
  }

  if (Buffer.byteLength(input.csvText, "utf8") > MAX_CSV_IMPORT_BYTES) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "CSV file exceeds the 1 MB upload limit.",
    };
  }

  const auth = await authorizeInstituteAction("students:write");
  if (!auth.ok) return auth;

  let parsedCsv: ReturnType<typeof parseStudentImportCsv>;
  try {
    parsedCsv = parseStudentImportCsv(input.csvText);
  } catch (err) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        err instanceof CsvValidationError
          ? err.message
          : "Invalid CSV file format.",
    };
  }

  if (parsedCsv.rows.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "CSV contains headers but no student data rows.",
    };
  }

  if (parsedCsv.rows.length > MAX_CSV_IMPORT_ROWS) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: `A maximum of ${MAX_CSV_IMPORT_ROWS} students can be imported in a single upload.`,
    };
  }

  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  const needsBatchLookup = parsedCsv.rows.some(
    (r) => (r.fields.batchName ?? "").trim().length > 0
  );

  const activeBatchMap = new Map<string, string>();
  if (needsBatchLookup) {
    const { data: batchRows, error: batchError } = await supabase
      .from("batches")
      .select("id, name, status")
      .eq("institute_id", instituteId)
      .eq("status", "active");

    if (batchError) {
      return mapDatabaseError(
        batchError,
        "Unable to verify batch names for CSV import."
      );
    }

    for (const batch of batchRows ?? []) {
      const normalizedName = batch.name.trim().toLowerCase();
      if (!activeBatchMap.has(normalizedName)) {
        activeBatchMap.set(normalizedName, batch.id);
      }
    }
  }

  const rowErrors: ValidationRowError[] = [];
  const seenCodes = new Map<string, number>();
  const rpcRows: Array<{
    student_code: string | null;
    full_name: string;
    parent_name: string;
    parent_phone: string;
    parent_email: string | null;
    student_phone: string | null;
    date_of_birth: string | null;
    gender: "male" | "female" | "other" | "prefer_not_to_say" | null;
    address: string | null;
    enrollment_date: string | null;
    monthly_fee_paise: number;
    status: "active" | "inactive";
    notes: string | null;
    batch_id: string | null;
  }> = [];

  for (const row of parsedCsv.rows) {
    const rawParentPhone = row.fields.parentPhone ?? "";
    const rawStudentPhone = row.fields.studentPhone ?? "";
    const preParsed = csvStudentRowFieldSchema.safeParse({
      ...row.fields,
      parentPhone: normalizeImportedCsvPhoneValue(rawParentPhone),
      studentPhone: rawStudentPhone
        ? normalizeImportedCsvPhoneValue(rawStudentPhone)
        : "",
    });

    if (!preParsed.success) {
      const issueMsg =
        preParsed.error.issues[0]?.message ?? "Invalid CSV row values.";
      rowErrors.push({
        rowNumber: row.rowNumber,
        message: `Row ${row.rowNumber}: ${issueMsg}`,
      });
      continue;
    }

    const r = preParsed.data;
    let resolvedBatchId: string | null = null;
    if (r.batchName) {
      const matched = activeBatchMap.get(r.batchName.toLowerCase());
      if (!matched) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          message: `Row ${row.rowNumber}: Active batch "${r.batchName}" was not found in this institute.`,
        });
        continue;
      }
      resolvedBatchId = matched;
    }

    const validatedStudent = createStudentSchema.safeParse({
      studentCode: r.studentCode || null,
      fullName: r.fullName,
      parentName: r.parentName,
      parentPhone: r.parentPhone,
      parentEmail: r.parentEmail || null,
      studentPhone: r.studentPhone || null,
      dateOfBirth: r.dateOfBirth ?? null,
      gender: r.gender || null,
      address: r.address || null,
      enrollmentDate: r.enrollmentDate ?? null,
      monthlyFeePaise: r.monthlyFeeInr,
      status: r.status,
      notes: r.notes || null,
      batchId: resolvedBatchId,
    });

    if (!validatedStudent.success) {
      const issueMsg =
        validatedStudent.error.issues[0]?.message ?? "Invalid student fields.";
      rowErrors.push({
        rowNumber: row.rowNumber,
        message: `Row ${row.rowNumber}: ${issueMsg}`,
      });
      continue;
    }

    const valid = validatedStudent.data;
    if (valid.studentCode) {
      const lowerCode = valid.studentCode.toLowerCase();
      const firstSeenRow = seenCodes.get(lowerCode);
      if (firstSeenRow !== undefined) {
        rowErrors.push({
          rowNumber: row.rowNumber,
          message: `Row ${row.rowNumber}: Duplicate Student ID "${valid.studentCode}" also appears on row ${firstSeenRow}.`,
        });
        continue;
      }
      seenCodes.set(lowerCode, row.rowNumber);
    }

    rpcRows.push({
      student_code: valid.studentCode,
      full_name: valid.fullName,
      parent_name: valid.parentName,
      parent_phone: valid.parentPhone,
      parent_email: valid.parentEmail,
      student_phone: valid.studentPhone,
      date_of_birth: valid.dateOfBirth,
      gender: valid.gender,
      address: valid.address,
      enrollment_date: valid.enrollmentDate,
      monthly_fee_paise: valid.monthlyFeePaise,
      status: valid.status,
      notes: valid.notes,
      batch_id: valid.batchId,
    });
  }

  if (rowErrors.length > 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: rowErrors[0].message,
      rowErrors: rowErrors.slice(0, 20),
    };
  }

  const { data, error } = await supabase.rpc("import_students_batch", {
    p_institute_id: instituteId,
    p_rows: rpcRows as unknown as Json,
  });

  if (error) {
    return mapDatabaseError(error, "Could not import student records.");
  }

  const summary = Array.isArray(data) ? data[0] : data;
  if (!summary) {
    return {
      ok: false,
      code: "DATABASE_ERROR",
      message: "Student import did not return an import summary.",
    };
  }

  const importedItemsRaw = Array.isArray(summary.imported_students)
    ? summary.imported_students
    : [];
  const importedStudents: ImportedStudentSummaryItem[] = importedItemsRaw
    .filter(
      (item): item is Record<string, Json | undefined> =>
        typeof item === "object" && item !== null && !Array.isArray(item)
    )
    .map((item) => ({
      id: String(item.id ?? ""),
      studentCode: String(item.student_code ?? ""),
      fullName: String(item.full_name ?? ""),
      status: item.status === "inactive" ? "inactive" : "active",
      batchId: typeof item.batch_id === "string" ? item.batch_id : null,
    }));

  return {
    ok: true,
    data: {
      importedCount: summary.imported_count,
      activeImportedCount: summary.active_imported_count,
      inactiveImportedCount: summary.inactive_imported_count,
      activeStudentCountAfter: summary.active_student_count_after,
      studentLimit: summary.student_limit,
      importedStudents,
    },
  };
}

/**
 * Exports institute-scoped students as a formula-safe UTF-8 BOM CSV.
 * Restricted strictly to Owner and Accountant roles (`students:export`).
 */
export async function exportInstituteStudentsCsv(
  input?: Omit<StudentListQueryInput, "page" | "pageSize">
): Promise<ServiceResult<StudentCsvExportResult>> {
  const parsed = studentListQuerySchema.safeParse({
    search: input?.search ?? "",
    status: input?.status ?? "all",
    batchId: input?.batchId ?? "all",
    page: 1,
    pageSize: 20,
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ?? "Invalid CSV export filter parameters.",
    };
  }

  const auth = await authorizeInstituteAction("students:export");
  if (!auth.ok) return auth;

  const { search, status, batchId } = parsed.data;
  const instituteId = auth.context.institute.id;
  const supabase = await createSupabaseServerClient();

  let batchFilteredIds: string[] | null = null;
  if (batchId !== "all") {
    const { data: links, error: linkErr } = await supabase
      .from("student_batches")
      .select("student_id")
      .eq("institute_id", instituteId)
      .eq("batch_id", batchId);

    if (linkErr) {
      return mapDatabaseError(linkErr, "Unable to filter exported students.");
    }

    batchFilteredIds = Array.from(
      new Set((links ?? []).map((row) => row.student_id))
    );
  }

  let studentRows: StudentRow[] = [];
  const orFilter = buildStudentSearchOrFilter(search);

  if (batchFilteredIds === null) {
    let query = supabase
      .from("students")
      .select("*")
      .eq("institute_id", instituteId);

    if (status !== "all") {
      query = query.eq("status", status);
    }

    if (orFilter) {
      query = query.or(orFilter);
    }

    const { data: rows, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_CSV_EXPORT_ROWS);

    if (error) {
      return mapDatabaseError(error, "Unable to export students.");
    }

    studentRows = rows ?? [];
  } else if (batchFilteredIds.length > 0) {
    const dedupedStudents = new Map<string, StudentRow>();

    for (const idChunk of chunkValues(batchFilteredIds)) {
      let query = supabase
        .from("students")
        .select("*")
        .eq("institute_id", instituteId)
        .in("id", idChunk);

      if (status !== "all") {
        query = query.eq("status", status);
      }

      if (orFilter) {
        query = query.or(orFilter);
      }

      const { data: rows, error } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MAX_CSV_EXPORT_ROWS);

      if (error) {
        return mapDatabaseError(error, "Unable to export students.");
      }

      for (const row of rows ?? []) {
        dedupedStudents.set(row.id, row);
      }
    }

    studentRows = Array.from(dedupedStudents.values())
      .sort(compareStudentsDesc)
      .slice(0, MAX_CSV_EXPORT_ROWS);
  }

  const batchResult = await fetchAssignedBatchesByStudentIds(
    supabase,
    instituteId,
    studentRows.map((s) => s.id)
  );
  if (!batchResult.ok) {
    return batchResult.failure;
  }

  const matrix = studentRows.map((row) => {
    const assigned = batchResult.map.get(row.id) ?? [];
    const batchNames = assigned.map((b) => b.name).join("; ");
    return [
      row.student_code,
      row.full_name,
      row.parent_name,
      row.parent_phone,
      row.parent_email ?? "",
      row.student_phone ?? "",
      row.date_of_birth ?? "",
      row.gender ?? "",
      row.address ?? "",
      row.enrollment_date,
      formatPaiseToRupeesInput(row.monthly_fee_paise),
      batchNames,
      row.status,
      row.notes ?? "",
    ];
  });

  const csv = serializeCsv(STUDENT_CSV_EXPORT_HEADERS, matrix, {
    includeBom: true,
    neutralizeFormulas: true,
    lineEnding: "\r\n",
  });

  const safeBase = buildSafeCsvFilename(
    `${auth.context.institute.name} students`
  );
  const filename = safeBase.startsWith("feetrack-export-")
    ? safeBase.replace(/^feetrack-export-/, "feetrack-students-")
    : safeBase;

  return {
    ok: true,
    data: {
      csv,
      filename,
      rowCount: studentRows.length,
    },
  };
}
