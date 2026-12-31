import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRevalidatePath,
  mockCreateInstituteStudent,
  mockUpdateInstituteStudent,
  mockSetInstituteStudentStatus,
  mockArchiveInstituteStudent,
  mockImportInstituteStudentsFromCsv,
  mockCreateInstituteBatch,
  mockUpdateInstituteBatch,
  mockArchiveInstituteBatch,
  mockAssignStudentToBatch,
  mockRemoveStudentFromBatch,
} = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
  mockCreateInstituteStudent: vi.fn(),
  mockUpdateInstituteStudent: vi.fn(),
  mockSetInstituteStudentStatus: vi.fn(),
  mockArchiveInstituteStudent: vi.fn(),
  mockImportInstituteStudentsFromCsv: vi.fn(),
  mockCreateInstituteBatch: vi.fn(),
  mockUpdateInstituteBatch: vi.fn(),
  mockArchiveInstituteBatch: vi.fn(),
  mockAssignStudentToBatch: vi.fn(),
  mockRemoveStudentFromBatch: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/services/students", () => ({
  createInstituteStudent: mockCreateInstituteStudent,
  updateInstituteStudent: mockUpdateInstituteStudent,
  setInstituteStudentStatus: mockSetInstituteStudentStatus,
  archiveInstituteStudent: mockArchiveInstituteStudent,
  importInstituteStudentsFromCsv: mockImportInstituteStudentsFromCsv,
}));

vi.mock("@/services/batches", () => ({
  createInstituteBatch: mockCreateInstituteBatch,
  updateInstituteBatch: mockUpdateInstituteBatch,
  archiveInstituteBatch: mockArchiveInstituteBatch,
  assignStudentToBatch: mockAssignStudentToBatch,
  removeStudentFromBatch: mockRemoveStudentFromBatch,
}));

import {
  archiveStudentAction,
  createStudentAction,
  importStudentsCsvAction,
  setStudentStatusAction,
  updateStudentAction,
} from "@/app/actions/students";
import {
  archiveBatchAction,
  assignStudentToBatchAction,
  createBatchAction,
  removeStudentFromBatchAction,
  updateBatchAction,
} from "@/app/actions/batches";

const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const BATCH_ID = "44444444-4444-4444-8444-444444444444";

describe("Student and Batch Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("revalidates affected paths after successful student mutations", async () => {
    mockCreateInstituteStudent.mockResolvedValue({
      ok: true,
      data: { id: STUDENT_ID },
    });
    const createRes = await createStudentAction({
      fullName: "Arjun",
      parentName: "Karthik",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(createRes.ok).toBe(true);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/students");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/batches");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");

    vi.clearAllMocks();
    mockUpdateInstituteStudent.mockResolvedValue({
      ok: true,
      data: { id: STUDENT_ID },
    });
    await updateStudentAction(STUDENT_ID, { notes: "Updated" });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/students/${STUDENT_ID}`);

    vi.clearAllMocks();
    mockSetInstituteStudentStatus.mockResolvedValue({
      ok: true,
      data: { id: STUDENT_ID },
    });
    await setStudentStatusAction(STUDENT_ID, "inactive");
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/students/${STUDENT_ID}`);

    vi.clearAllMocks();
    mockArchiveInstituteStudent.mockResolvedValue({
      ok: true,
      data: { id: STUDENT_ID },
    });
    await archiveStudentAction(STUDENT_ID);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/students/${STUDENT_ID}`);

    vi.clearAllMocks();
    mockImportInstituteStudentsFromCsv.mockResolvedValue({
      ok: true,
      data: { importedCount: 2 },
    });
    const importRes = await importStudentsCsvAction({
      csvText: "Full Name,Parent Name,Parent Phone\nA,B,9876543210",
    });
    expect(importRes.ok).toBe(true);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/students");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/batches");
  });

  it("revalidates affected paths after successful batch mutations and assignments", async () => {
    mockCreateInstituteBatch.mockResolvedValue({
      ok: true,
      data: { id: BATCH_ID },
    });
    await createBatchAction({
      name: "Class 10",
      subject: "Maths",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/batches");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/students");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");

    vi.clearAllMocks();
    mockUpdateInstituteBatch.mockResolvedValue({
      ok: true,
      data: { id: BATCH_ID },
    });
    await updateBatchAction(BATCH_ID, { name: "Class 10A" });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/batches/${BATCH_ID}`);

    vi.clearAllMocks();
    mockArchiveInstituteBatch.mockResolvedValue({
      ok: true,
      data: { id: BATCH_ID },
    });
    await archiveBatchAction(BATCH_ID);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/batches/${BATCH_ID}`);

    vi.clearAllMocks();
    mockAssignStudentToBatch.mockResolvedValue({
      ok: true,
      data: { batch_id: BATCH_ID, student_id: STUDENT_ID },
    });
    await assignStudentToBatchAction({
      batchId: BATCH_ID,
      studentId: STUDENT_ID,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/batches/${BATCH_ID}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/students/${STUDENT_ID}`);

    vi.clearAllMocks();
    mockRemoveStudentFromBatch.mockResolvedValue({
      ok: true,
      data: { removed: true },
    });
    await removeStudentFromBatchAction({
      batchId: BATCH_ID,
      studentId: STUDENT_ID,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/batches/${BATCH_ID}`);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/students/${STUDENT_ID}`);
  });

  it("does not revalidate paths on service failure and catches unexpected exceptions safely", async () => {
    mockCreateInstituteStudent.mockResolvedValue({
      ok: false,
      code: "FORBIDDEN",
      message: "Access denied.",
    });

    const denied = await createStudentAction({
      fullName: "Arjun",
      parentName: "Karthik",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });

    expect(denied).toEqual({
      ok: false,
      code: "FORBIDDEN",
      message: "Access denied.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();

    mockUpdateInstituteBatch.mockRejectedValue(
      new Error("INTERNAL_POSTGRES_URI_LEAK")
    );
    const crashed = await updateBatchAction(BATCH_ID, { name: "Test" });
    expect(crashed).toEqual({
      ok: false,
      code: "DATABASE_ERROR",
      message: "Could not update batch.",
    });
    expect(JSON.stringify(crashed)).not.toContain("INTERNAL_POSTGRES_URI_LEAK");
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
