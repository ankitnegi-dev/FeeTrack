import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetCurrentInstituteContext, mockRpc, mockFrom } = vi.hoisted(() => ({
  mockGetCurrentInstituteContext: vi.fn(),
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentInstituteContext: mockGetCurrentInstituteContext,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

import {
  archiveInstituteStudent,
  createInstituteStudent,
  getInstituteStudentById,
  getInstituteStudentQuota,
  updateInstituteStudent,
} from "@/services/students";
import { assignStudentToBatch } from "@/services/batches";
import { upsertInstituteFeeSettings } from "@/services/fee-structures";

const INSTITUTE_A_ID = "11111111-1111-4111-8111-111111111111";
const INSTITUTE_B_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const BATCH_ID = "44444444-4444-4444-8444-444444444444";

function makeReadyContext(role: "owner" | "accountant" | "staff") {
  return {
    status: "ready" as const,
    user: { id: "user-1", email: "user@example.in" },
    membership: {
      id: "mem-1",
      institute_id: INSTITUTE_A_ID,
      user_id: "user-1",
      role,
      status: "active" as const,
    },
    institute: {
      id: INSTITUTE_A_ID,
      name: "Institute A",
    },
    subscription: {
      id: "sub-1",
      institute_id: INSTITUTE_A_ID,
      plan_id: "free" as const,
      status: "active" as const,
      student_limit: 20,
    },
  };
}

describe("multi-tenant services, RBAC, and quota enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks unauthenticated callers from creating students", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue({
      status: "unauthenticated",
    });

    const result = await createInstituteStudent({
      fullName: "Student One",
      parentName: "Parent One",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("UNAUTHENTICATED");
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("blocks staff role from creating/archiving students and accountant from editing fee settings", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

    const createRes = await createInstituteStudent({
      fullName: "Student One",
      parentName: "Parent One",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(createRes.ok).toBe(false);
    if (!createRes.ok) expect(createRes.code).toBe("FORBIDDEN");

    const archiveRes = await archiveInstituteStudent(STUDENT_ID);
    expect(archiveRes.ok).toBe(false);
    if (!archiveRes.ok) expect(archiveRes.code).toBe("FORBIDDEN");

    mockGetCurrentInstituteContext.mockResolvedValue(
      makeReadyContext("accountant")
    );
    const settingsRes = await upsertInstituteFeeSettings({
      defaultMonthlyFeePaise: 100000,
      defaultDueDay: 5,
      lateFeeEnabled: false,
      lateFeePaise: 0,
      lateFeeGraceDays: 5,
      receiptPrefix: "FT",
    });
    expect(settingsRes.ok).toBe(false);
    if (!settingsRes.ok) expect(settingsRes.code).toBe("FORBIDDEN");
  });

  it("derives institute_id exclusively from server context and ignores any spoofed client field", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));
    mockRpc.mockResolvedValue({
      data: {
        id: STUDENT_ID,
        institute_id: INSTITUTE_A_ID,
        student_code: "STU-0001",
        full_name: "Student One",
      },
      error: null,
    });

    const spoofedPayload = {
      fullName: "Student One",
      parentName: "Parent One",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
      instituteId: INSTITUTE_B_ID,
      institute_id: INSTITUTE_B_ID,
    } as unknown as Parameters<typeof createInstituteStudent>[0];

    const result = await createInstituteStudent(spoofedPayload);

    expect(result.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith(
      "create_student_with_limit_check",
      expect.objectContaining({
        p_institute_id: INSTITUTE_A_ID,
      })
    );
  });

  it("maps STUDENT_LIMIT_REACHED, SUBSCRIPTION_NOT_FOUND, SUBSCRIPTION_INACTIVE, and TENANT_REASSIGNMENT_FORBIDDEN cleanly", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "STUDENT_LIMIT_REACHED" },
    });
    const limitRes = await createInstituteStudent({
      fullName: "Student 21",
      parentName: "Parent 21",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(limitRes.ok).toBe(false);
    if (!limitRes.ok) expect(limitRes.code).toBe("STUDENT_LIMIT_REACHED");

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "SUBSCRIPTION_NOT_FOUND" },
    });
    const missingSubRes = await createInstituteStudent({
      fullName: "Student Missing Sub",
      parentName: "Parent",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(missingSubRes.ok).toBe(false);
    if (!missingSubRes.ok) expect(missingSubRes.code).toBe("SUBSCRIPTION_NOT_FOUND");

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "SUBSCRIPTION_INACTIVE" },
    });
    const inactiveSubRes = await createInstituteStudent({
      fullName: "Student Inactive Sub",
      parentName: "Parent",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(inactiveSubRes.ok).toBe(false);
    if (!inactiveSubRes.ok) expect(inactiveSubRes.code).toBe("SUBSCRIPTION_INACTIVE");

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "TENANT_REASSIGNMENT_FORBIDDEN" },
    });
    const reassignRes = await createInstituteStudent({
      fullName: "Student Reassign",
      parentName: "Parent",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(reassignRes.ok).toBe(false);
    if (!reassignRes.ok) expect(reassignRes.code).toBe("FORBIDDEN");
  });

  it("scopes student lookups and batch assignments to the verified institute", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

    const eqCalls: Array<[string, unknown]> = [];
    const chain = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return chain;
      },
      maybeSingle: async () => ({ data: null, error: null }),
    };
    mockFrom.mockReturnValue(chain);

    const lookup = await getInstituteStudentById(STUDENT_ID);
    expect(lookup.ok).toBe(false);
    if (!lookup.ok) expect(lookup.code).toBe("NOT_FOUND");
    expect(eqCalls).toContainEqual(["institute_id", INSTITUTE_A_ID]);

    const assign = await assignStudentToBatch({
      studentId: STUDENT_ID,
      batchId: BATCH_ID,
    });
    expect(assign.ok).toBe(false);
    if (!assign.ok) expect(assign.code).toBe("NOT_FOUND");
  });

  it("maps quota summary accurately for active and cancelled/past_due subscriptions", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

    mockRpc.mockResolvedValueOnce({
      data: [
        {
          plan_id: "free",
          subscription_status: "cancelled",
          active_student_count: 5,
          student_limit: 20,
          remaining_slots: 0,
          can_add_students: false,
        },
      ],
      error: null,
    });

    const cancelledQuota = await getInstituteStudentQuota();
    expect(cancelledQuota.ok).toBe(true);
    if (cancelledQuota.ok) {
      expect(cancelledQuota.data.subscriptionStatus).toBe("cancelled");
      expect(cancelledQuota.data.remainingSlots).toBe(0);
      expect(cancelledQuota.data.canAddStudents).toBe(false);
    }

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "SUBSCRIPTION_NOT_FOUND" },
    });
    const missingQuota = await getInstituteStudentQuota();
    expect(missingQuota.ok).toBe(false);
    if (!missingQuota.ok) {
      expect(missingQuota.code).toBe("SUBSCRIPTION_NOT_FOUND");
    }
  });

  it("rejects archived initial creation status before RPC and accepts 5+ digit student codes", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

    const archivedCreate = await createInstituteStudent({
      fullName: "Invalid Initial Status",
      parentName: "Parent",
      parentPhone: "9876543210",
      status: "archived" as unknown as "active",
    });
    expect(archivedCreate.ok).toBe(false);
    if (!archivedCreate.ok) {
      expect(archivedCreate.code).toBe("VALIDATION_ERROR");
    }
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({
      data: {
        id: STUDENT_ID,
        institute_id: INSTITUTE_A_ID,
        student_code: "STU-10000",
        full_name: "Boundary Student",
      },
      error: null,
    });
    const code10000 = await createInstituteStudent({
      studentCode: "STU-10000",
      fullName: "Boundary Student",
      parentName: "Parent",
      parentPhone: "9876543210",
      monthlyFeePaise: 100000,
    });
    expect(code10000.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith(
      "create_student_with_limit_check",
      expect.objectContaining({
        p_institute_id: INSTITUTE_A_ID,
        p_student_code: "STU-10000",
      })
    );
  });

  it("scopes student updates by server institute_id and scopes owner fee settings upserts safely", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

    const eqCalls: Array<[string, unknown]> = [];
    let updatedPayload: unknown;
    const updateChain = {
      update: (payload: unknown) => {
        updatedPayload = payload;
        return updateChain;
      },
      eq: (col: string, val: unknown) => {
        eqCalls.push([col, val]);
        return updateChain;
      },
      select: () => updateChain,
      maybeSingle: async () => ({
        data: {
          id: STUDENT_ID,
          institute_id: INSTITUTE_A_ID,
          full_name: "Updated Name",
          status: "active",
        },
        error: null,
      }),
    };
    mockFrom.mockReturnValueOnce(updateChain);

    const updateRes = await updateInstituteStudent(STUDENT_ID, {
      fullName: "Updated Name",
    });
    expect(updateRes.ok).toBe(true);
    expect(eqCalls).toContainEqual(["id", STUDENT_ID]);
    expect(eqCalls).toContainEqual(["institute_id", INSTITUTE_A_ID]);
    expect(updatedPayload).toEqual({ full_name: "Updated Name" });

    let upsertedPayload: Record<string, unknown> | undefined;
    const settingsChain = {
      upsert: (payload: Record<string, unknown>) => {
        upsertedPayload = payload;
        return settingsChain;
      },
      select: () => settingsChain,
      single: async () => ({
        data: {
          id: "set-1",
          institute_id: INSTITUTE_A_ID,
          receipt_prefix: "FT",
        },
        error: null,
      }),
    };
    mockFrom.mockReturnValueOnce(settingsChain);

    const spoofedSettings = {
      defaultMonthlyFeePaise: 120000,
      defaultDueDay: 5,
      lateFeeEnabled: false,
      lateFeePaise: 0,
      lateFeeGraceDays: 5,
      receiptPrefix: "ft",
      institute_id: INSTITUTE_B_ID,
      created_at: "2000-01-01T00:00:00.000Z",
      updated_at: "2099-01-01T00:00:00.000Z",
    } as unknown as Parameters<typeof upsertInstituteFeeSettings>[0];

    const settingsRes = await upsertInstituteFeeSettings(spoofedSettings);
    expect(settingsRes.ok).toBe(true);
    expect(upsertedPayload?.institute_id).toBe(INSTITUTE_A_ID);
    expect(upsertedPayload?.receipt_prefix).toBe("FT");
    expect("created_at" in (upsertedPayload ?? {})).toBe(false);
    expect("updated_at" in (upsertedPayload ?? {})).toBe(false);
  });
});
