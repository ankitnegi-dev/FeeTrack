"use server";

import { revalidatePath } from "next/cache";
import {
  type CreateStudentInput,
  type UpdateStudentInput,
} from "@/lib/validations/students";
import type { ServiceResult } from "@/services/errors";
import {
  archiveInstituteStudent,
  createInstituteStudent,
  importInstituteStudentsFromCsv,
  setInstituteStudentStatus,
  updateInstituteStudent,
  type StudentBatchImportResult,
  type StudentRow,
} from "@/services/students";
import type { StudentStatus } from "@/types";

export type StudentActionResult<T> = ServiceResult<T>;

async function runSafeStudentAction<T>(
  operation: () => Promise<ServiceResult<T>>,
  fallbackMessage: string
): Promise<ServiceResult<T>> {
  try {
    return await operation();
  } catch {
    return {
      ok: false,
      code: "DATABASE_ERROR",
      message: fallbackMessage,
    };
  }
}

export async function createStudentAction(
  input: CreateStudentInput
): Promise<StudentActionResult<StudentRow>> {
  const result = await runSafeStudentAction(
    () => createInstituteStudent(input),
    "Could not create student record."
  );

  if (result.ok) {
    revalidatePath("/students");
    revalidatePath("/batches");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function updateStudentAction(
  studentId: string,
  input: UpdateStudentInput
): Promise<StudentActionResult<StudentRow>> {
  const result = await runSafeStudentAction(
    () => updateInstituteStudent(studentId, input),
    "Could not update student record."
  );

  if (result.ok) {
    revalidatePath("/students");
    revalidatePath(`/students/${result.data.id}`);
    revalidatePath("/batches");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function setStudentStatusAction(
  studentId: string,
  status: StudentStatus
): Promise<StudentActionResult<StudentRow>> {
  const result = await runSafeStudentAction(
    () => setInstituteStudentStatus(studentId, status),
    "Could not update student status."
  );

  if (result.ok) {
    revalidatePath("/students");
    revalidatePath(`/students/${result.data.id}`);
    revalidatePath("/batches");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function archiveStudentAction(
  studentId: string
): Promise<StudentActionResult<StudentRow>> {
  const result = await runSafeStudentAction(
    () => archiveInstituteStudent(studentId),
    "Could not archive student record."
  );

  if (result.ok) {
    revalidatePath("/students");
    revalidatePath(`/students/${result.data.id}`);
    revalidatePath("/batches");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function importStudentsCsvAction(input: {
  csvText: string;
}): Promise<StudentActionResult<StudentBatchImportResult>> {
  const result = await runSafeStudentAction(
    () => importInstituteStudentsFromCsv(input),
    "Could not import students CSV."
  );

  if (result.ok) {
    revalidatePath("/students");
    revalidatePath("/batches");
    revalidatePath("/dashboard");
  }

  return result;
}
