"use server";

import { revalidatePath } from "next/cache";
import type {
  BatchAssignmentInput,
  CreateBatchInput,
  UpdateBatchInput,
} from "@/lib/validations/batches";
import {
  archiveInstituteBatch,
  assignStudentToBatch,
  createInstituteBatch,
  removeStudentFromBatch,
  updateInstituteBatch,
  type BatchRow,
  type StudentBatchRow,
} from "@/services/batches";
import type { ServiceResult } from "@/services/errors";

export type BatchActionResult<T> = ServiceResult<T>;

async function runSafeBatchAction<T>(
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

export async function createBatchAction(
  input: CreateBatchInput
): Promise<BatchActionResult<BatchRow>> {
  const result = await runSafeBatchAction(
    () => createInstituteBatch(input),
    "Could not create batch."
  );

  if (result.ok) {
    revalidatePath("/batches");
    revalidatePath("/students");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function updateBatchAction(
  batchId: string,
  input: UpdateBatchInput
): Promise<BatchActionResult<BatchRow>> {
  const result = await runSafeBatchAction(
    () => updateInstituteBatch(batchId, input),
    "Could not update batch."
  );

  if (result.ok) {
    revalidatePath("/batches");
    revalidatePath(`/batches/${result.data.id}`);
    revalidatePath("/students");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function archiveBatchAction(
  batchId: string
): Promise<BatchActionResult<BatchRow>> {
  const result = await runSafeBatchAction(
    () => archiveInstituteBatch(batchId),
    "Could not archive batch."
  );

  if (result.ok) {
    revalidatePath("/batches");
    revalidatePath(`/batches/${result.data.id}`);
    revalidatePath("/students");
    revalidatePath("/dashboard");
  }

  return result;
}

export async function assignStudentToBatchAction(
  input: BatchAssignmentInput
): Promise<BatchActionResult<StudentBatchRow>> {
  const result = await runSafeBatchAction(
    () => assignStudentToBatch(input),
    "Could not assign student to batch."
  );

  if (result.ok) {
    revalidatePath("/batches");
    revalidatePath(`/batches/${result.data.batch_id}`);
    revalidatePath("/students");
    revalidatePath(`/students/${result.data.student_id}`);
    revalidatePath("/dashboard");
  }

  return result;
}

export async function removeStudentFromBatchAction(
  input: BatchAssignmentInput
): Promise<BatchActionResult<{ removed: boolean }>> {
  const result = await runSafeBatchAction(
    () => removeStudentFromBatch(input),
    "Could not remove student from batch."
  );

  if (result.ok) {
    revalidatePath("/batches");
    revalidatePath(`/batches/${input.batchId}`);
    revalidatePath("/students");
    revalidatePath(`/students/${input.studentId}`);
    revalidatePath("/dashboard");
  }

  return result;
}
