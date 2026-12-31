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
  exportInstituteStudentsCsv,
  getInstituteStudentDetail,
  importInstituteStudentsFromCsv,
  listInstituteStudentsPaginated,
  setInstituteStudentStatus,
} from "@/services/students";
import {
  getInstituteBatchDetail,
  listInstituteBatchesPaginated,
} from "@/services/batches";

const INSTITUTE_A_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_1_ID = "33333333-3333-4333-8333-333333333331";
const STUDENT_2_ID = "33333333-3333-4333-8333-333333333332";
const BATCH_1_ID = "44444444-4444-4444-8444-444444444441";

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
      name: "Vetri Tuition Centre",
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

function makeChainBuilder<T>(result: T) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue(result),
    limit: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    single: vi.fn().mockResolvedValue(result),
    update: vi.fn().mockReturnThis(),
    then: (
      onFulfilled?: (val: T) => unknown,
      onRejected?: (err: unknown) => unknown
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

describe("Milestone 4 backend student & batch services", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("listInstituteStudentsPaginated & getInstituteStudentDetail", () => {
    it("short-circuits without querying students when a selected batch has zero members", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

      const studentBatchesBuilder = makeChainBuilder({ data: [], error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") return studentBatchesBuilder;
        throw new Error(`Should not query ${table} when batch is empty`);
      });

      const result = await listInstituteStudentsPaginated({
        batchId: BATCH_1_ID,
        page: 1,
        pageSize: 20,
      });

      expect(result).toEqual({
        ok: true,
        data: {
          items: [],
          totalCount: 0,
          page: 1,
          pageSize: 20,
          totalPages: 0,
        },
      });
      expect(studentBatchesBuilder.eq).toHaveBeenCalledWith(
        "institute_id",
        INSTITUTE_A_ID
      );
      expect(studentBatchesBuilder.eq).toHaveBeenCalledWith("batch_id", BATCH_1_ID);
    });

    it("loads paginated students with escaped search filters and batched batch summaries", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

      const studentRow = {
        id: STUDENT_1_ID,
        institute_id: INSTITUTE_A_ID,
        student_code: "STU-0001",
        full_name: "அர்ஜுன்",
        parent_name: "கார்த்திக்",
        parent_phone: "+919876543210",
        parent_email: null,
        student_phone: null,
        date_of_birth: null,
        gender: "male",
        address: null,
        enrollment_date: "2026-12-30",
        monthly_fee_paise: 120000,
        status: "active",
        notes: null,
        archived_at: null,
        created_by: "user-1",
        created_at: "2026-12-30T10:00:00Z",
        updated_at: "2026-12-30T10:00:00Z",
      };

      const studentsBuilder = makeChainBuilder({
        data: [studentRow],
        count: 1,
        error: null,
      });
      const linksBuilder = makeChainBuilder({
        data: [
          {
            student_id: STUDENT_1_ID,
            batch_id: BATCH_1_ID,
            assigned_at: "2026-12-30T10:00:00Z",
          },
        ],
        error: null,
      });
      const batchesBuilder = makeChainBuilder({
        data: [
          {
            id: BATCH_1_ID,
            name: "NEET Physics",
            subject: "Physics",
            status: "active",
          },
        ],
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "students") return studentsBuilder;
        if (table === "student_batches") return linksBuilder;
        if (table === "batches") return batchesBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      const result = await listInstituteStudentsPaginated({
        search: "98765,full_name.eq.1",
        status: "active",
        page: 1,
        pageSize: 10,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.totalCount).toBe(1);
        expect(result.data.totalPages).toBe(1);
        expect(result.data.items[0]?.batches).toEqual([
          {
            id: BATCH_1_ID,
            name: "NEET Physics",
            subject: "Physics",
            status: "active",
            assignedAt: "2026-12-30T10:00:00Z",
          },
        ]);
      }

      // Comma and underscore injection characters must not survive into PostgREST .or()
      const orArg = studentsBuilder.or.mock.calls[0]?.[0] as string;
      expect(orArg).toContain("98765 full name.eq.1");
      expect(orArg).not.toContain("98765,");
      expect(studentsBuilder.range).toHaveBeenCalledWith(0, 9);
    });

    it("returns NOT_FOUND when getInstituteStudentDetail finds no student in the caller institute", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));
      const studentsBuilder = makeChainBuilder({ data: null, error: null });
      mockFrom.mockImplementation(() => studentsBuilder);

      const res = await getInstituteStudentDetail(STUDENT_1_ID);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe("NOT_FOUND");
    });

    it("validates setInstituteStudentStatus input before updating", async () => {
      const res = await setInstituteStudentStatus(
        STUDENT_1_ID,
        "deleted" as unknown as "active"
      );
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe("VALIDATION_ERROR");
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("chunks >100 batch-filtered student IDs, deduplicates links, sorts globally, and paginates multiple pages", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

      // 125 unique student IDs plus 5 duplicate links => 125 unique IDs, chunked as [100, 25]
      const uniqueIds = Array.from(
        { length: 125 },
        (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`
      );
      const duplicateLinks = [
        ...uniqueIds.map((student_id) => ({ student_id })),
        { student_id: uniqueIds[0]! },
        { student_id: uniqueIds[99]! },
        { student_id: uniqueIds[124]! },
      ];

      const studentChunkSizes: number[] = [];
      let sbCall = 0;

      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") {
          sbCall += 1;
          if (sbCall === 1) {
            return makeChainBuilder({ data: duplicateLinks, error: null });
          }

          let capturedIds: string[] = [];
          const linkBuilder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              capturedIds = vals;
              return Promise.resolve({
                data: capturedIds.map((sid) => ({
                  student_id: sid,
                  batch_id: BATCH_1_ID,
                  assigned_at: "2026-12-30T10:00:00Z",
                })),
                error: null,
              });
            }),
          };
          return linkBuilder;
        }

        if (table === "students") {
          let capturedIds: string[] = [];
          const chunkStudentsBuilder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              capturedIds = vals;
              studentChunkSizes.push(vals.length);
              return chunkStudentsBuilder;
            }),
            or: vi.fn().mockReturnThis(),
            then: (
              onFulfilled?: (val: { data: unknown[]; error: null }) => unknown
            ) =>
              Promise.resolve({
                data: capturedIds.map((sid) => {
                  const seq = Number(sid.slice(-3));
                  // Make later chunk (101..125) NEWER than chunk 1 (001..100) to prove global sort across chunks!
                  const timestamp =
                    seq > 100
                      ? `2026-12-31T10:00:${String(seq - 101).padStart(2, "0")}Z`
                      : `2026-12-30T10:${String(Math.floor((seq - 1) / 60)).padStart(2, "0")}:${String((seq - 1) % 60).padStart(2, "0")}Z`;
                  return {
                    id: sid,
                    institute_id: INSTITUTE_A_ID,
                    student_code: `STU-${String(seq).padStart(4, "0")}`,
                    full_name: `Student ${seq}`,
                    parent_name: "Parent",
                    parent_phone: "+919876543210",
                    parent_email: null,
                    student_phone: null,
                    date_of_birth: null,
                    gender: null,
                    address: null,
                    enrollment_date: "2026-12-30",
                    monthly_fee_paise: 100000,
                    status: "active",
                    notes: null,
                    archived_at: null,
                    created_by: "user-1",
                    created_at: timestamp,
                    updated_at: timestamp,
                  };
                }),
                error: null,
              }).then(onFulfilled),
          };
          return chunkStudentsBuilder;
        }

        if (table === "batches") {
          return makeChainBuilder({
            data: [
              {
                id: BATCH_1_ID,
                name: "Class 10 Maths",
                subject: "Maths",
                status: "active",
              },
            ],
            error: null,
          });
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      // Page 1 of size 50: must contain 125..101 (25 items from chunk 2) + 100..76 (25 items from chunk 1)
      const page1 = await listInstituteStudentsPaginated({
        batchId: BATCH_1_ID,
        page: 1,
        pageSize: 50,
      });

      expect(studentChunkSizes).toEqual([100, 25]);
      expect(page1.ok).toBe(true);
      if (page1.ok) {
        expect(page1.data.totalCount).toBe(125);
        expect(page1.data.totalPages).toBe(3);
        expect(page1.data.items).toHaveLength(50);
        expect(page1.data.items[0]?.student_code).toBe("STU-0125");
        expect(page1.data.items[24]?.student_code).toBe("STU-0101");
        expect(page1.data.items[25]?.student_code).toBe("STU-0100");
        expect(page1.data.items[49]?.student_code).toBe("STU-0076");
      }

      // Page 3 of size 50: remaining 25 items (0025 down to 0001)
      sbCall = 0;
      studentChunkSizes.length = 0;
      const page3 = await listInstituteStudentsPaginated({
        batchId: BATCH_1_ID,
        page: 3,
        pageSize: 50,
      });

      expect(studentChunkSizes).toEqual([100, 25]);
      expect(page3.ok).toBe(true);
      if (page3.ok) {
        expect(page3.data.totalCount).toBe(125);
        expect(page3.data.totalPages).toBe(3);
        expect(page3.data.items).toHaveLength(25);
        expect(page3.data.items[0]?.student_code).toBe("STU-0025");
        expect(page3.data.items[24]?.student_code).toBe("STU-0001");
      }
    });

    it("fails closed without returning partial paginated students if a later ID chunk errors", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

      const ids = Array.from(
        { length: 120 },
        (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`
      );
      let studentChunkCall = 0;

      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") {
          return makeChainBuilder({
            data: ids.map((student_id) => ({ student_id })),
            error: null,
          });
        }

        if (table === "students") {
          const chunkBuilder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            then: (
              onFulfilled?: (val: {
                data: unknown[] | null;
                error: { code: string; message: string } | null;
              }) => unknown
            ) => {
              studentChunkCall += 1;
              if (studentChunkCall === 2) {
                return Promise.resolve({
                  data: null,
                  error: { code: "08006", message: "chunk 2 failed" },
                }).then(onFulfilled);
              }
              return Promise.resolve({
                data: [
                  {
                    id: ids[0]!,
                    institute_id: INSTITUTE_A_ID,
                    student_code: "STU-0001",
                    full_name: "Student 1",
                    parent_name: "Parent",
                    parent_phone: "+919876543210",
                    parent_email: null,
                    student_phone: null,
                    date_of_birth: null,
                    gender: null,
                    address: null,
                    enrollment_date: "2026-12-30",
                    monthly_fee_paise: 100000,
                    status: "active",
                    notes: null,
                    archived_at: null,
                    created_by: "user-1",
                    created_at: "2026-12-30T10:00:00Z",
                    updated_at: "2026-12-30T10:00:00Z",
                  },
                ],
                error: null,
              }).then(onFulfilled);
            },
          };
          return chunkBuilder;
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await listInstituteStudentsPaginated({
        batchId: BATCH_1_ID,
        page: 1,
        pageSize: 20,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("DATABASE_ERROR");
        expect(res.message).toBe("Unable to load students.");
      }
    });
  });

  describe("importInstituteStudentsFromCsv", () => {
    it("blocks staff role from importing CSV files", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

      const res = await importInstituteStudentsFromCsv({
        csvText: "Full Name,Parent Name,Parent Phone\nArjun,Karthik,9876543210",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.code).toBe("FORBIDDEN");
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects duplicate headers and invalid CSV rows with line-level errors before invoking RPC", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

      const dupHeaderRes = await importInstituteStudentsFromCsv({
        csvText:
          "Full Name,Parent Name,Parent Phone,Parent Mobile\nArjun,Karthik,9876543210,9876543211",
      });
      expect(dupHeaderRes.ok).toBe(false);
      if (!dupHeaderRes.ok) {
        expect(dupHeaderRes.code).toBe("VALIDATION_ERROR");
        expect(dupHeaderRes.message).toContain("Ambiguous CSV headers");
      }

      const batchesBuilder = makeChainBuilder({
        data: [{ id: BATCH_1_ID, name: "Class 10 Maths", status: "active" }],
        error: null,
      });
      mockFrom.mockImplementation((table: string) => {
        if (table === "batches") return batchesBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      const badRowsRes = await importInstituteStudentsFromCsv({
        csvText: [
          "Student ID,Full Name,Parent Name,Parent Phone,Batch,Monthly Fee (INR)",
          "STU-10,Arjun,Karthik,12345,Unknown Batch,500",
          "STU-10,Divya,Meena,9876543210,Class 10 Maths,500",
          "STU-10,Kaviya,Raja,9876543211,Class 10 Maths,500",
        ].join("\n"),
      });

      expect(badRowsRes.ok).toBe(false);
      if (!badRowsRes.ok) {
        expect(badRowsRes.code).toBe("VALIDATION_ERROR");
        expect(badRowsRes.rowErrors?.map((e) => e.rowNumber)).toEqual([2, 4]);
      }
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("normalizes Excel-escaped phone numbers, resolves active batches, preserves Tamil text, and invokes import_students_batch RPC", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(
        makeReadyContext("accountant")
      );

      const batchesBuilder = makeChainBuilder({
        data: [{ id: BATCH_1_ID, name: "Class 10 Maths", status: "active" }],
        error: null,
      });
      mockFrom.mockImplementation((table: string) => {
        if (table === "batches") return batchesBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      mockRpc.mockResolvedValue({
        data: [
          {
            imported_count: 1,
            active_imported_count: 1,
            inactive_imported_count: 0,
            active_student_count_after: 5,
            student_limit: 20,
            imported_students: [
              {
                id: STUDENT_1_ID,
                student_code: "STU-0005",
                full_name: "அர்ஜுன் கார்த்திக்",
                status: "active",
                batch_id: BATCH_1_ID,
              },
            ],
          },
        ],
        error: null,
      });

      const res = await importInstituteStudentsFromCsv({
        csvText: [
          "Full Name,Parent Name,Parent Phone,Batch,Monthly Fee (INR),Notes",
          '"அர்ஜுன் கார்த்திக்","கார்த்திக்","\'+919876543210","class 10 maths","1500","Top ranker"',
        ].join("\r\n"),
      });

      expect(res.ok).toBe(true);
      expect(mockRpc).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledWith("import_students_batch", {
        p_institute_id: INSTITUTE_A_ID,
        p_rows: [
          expect.objectContaining({
            full_name: "அர்ஜுன் கார்த்திக்",
            parent_name: "கார்த்திக்",
            parent_phone: "+919876543210",
            monthly_fee_paise: 150000,
            status: "active",
            batch_id: BATCH_1_ID,
            notes: "Top ranker",
          }),
        ],
      });
    });

    it("surfaces RPC rollback codes cleanly (quota exhaustion, inactive subscription, duplicate code)", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

      for (const scenario of [
        {
          rpcMessage: "STUDENT_LIMIT_REACHED",
          expectedCode: "STUDENT_LIMIT_REACHED",
        },
        {
          rpcMessage: "SUBSCRIPTION_INACTIVE",
          expectedCode: "SUBSCRIPTION_INACTIVE",
        },
        {
          rpcMessage:
            'DUPLICATE_STUDENT_CODE:Row 2 student_code "STU-0001" already exists in this institute.',
          expectedCode: "CONFLICT",
        },
      ] as const) {
        mockRpc.mockResolvedValueOnce({
          data: null,
          error: { code: "P0001", message: scenario.rpcMessage },
        });

        const res = await importInstituteStudentsFromCsv({
          csvText:
            "Full Name,Parent Name,Parent Phone\nArjun,Karthik,9876543210",
        });

        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.code).toBe(scenario.expectedCode);
        }
      }

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          code: "PGRST202",
          message:
            "Could not find the function public.import_students_batch(p_institute_id, p_rows) in the schema cache",
        },
      });
      const missingRpcRes = await importInstituteStudentsFromCsv({
        csvText:
          "Full Name,Parent Name,Parent Phone\nArjun,Karthik,9876543210",
      });
      expect(missingRpcRes.ok).toBe(false);
      if (!missingRpcRes.ok) {
        expect(missingRpcRes.code).toBe("SCHEMA_NOT_READY");
        expect(missingRpcRes.message).toContain(
          "202612290003_milestone3_core_business_tables.sql"
        );
        expect(missingRpcRes.message).toContain(
          "202612300004_milestone4_student_import.sql"
        );
      }
    });
  });

  describe("exportInstituteStudentsCsv", () => {
    it("denies staff access while allowing owner/accountant with BOM + formula protection", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));
      const staffRes = await exportInstituteStudentsCsv();
      expect(staffRes.ok).toBe(false);
      if (!staffRes.ok) expect(staffRes.code).toBe("FORBIDDEN");

      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));
      const studentsBuilder = makeChainBuilder({
        data: [
          {
            id: STUDENT_1_ID,
            institute_id: INSTITUTE_A_ID,
            student_code: "STU-0001",
            full_name: "Kaviya",
            parent_name: "Raja",
            parent_phone: "+919876543210",
            parent_email: null,
            student_phone: null,
            date_of_birth: null,
            gender: null,
            address: null,
            enrollment_date: "2026-12-30",
            monthly_fee_paise: 100000,
            status: "active",
            notes: "=1+1",
            archived_at: null,
            created_by: "user-1",
            created_at: "2026-12-30T10:00:00Z",
            updated_at: "2026-12-30T10:00:00Z",
          },
        ],
        error: null,
      });
      const linksBuilder = makeChainBuilder({ data: [], error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "students") return studentsBuilder;
        if (table === "student_batches") return linksBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      const ownerRes = await exportInstituteStudentsCsv();
      expect(ownerRes.ok).toBe(true);
      if (ownerRes.ok) {
        expect(ownerRes.data.rowCount).toBe(1);
        expect(ownerRes.data.csv.startsWith("\uFEFF")).toBe(true);
        expect(ownerRes.data.csv).toContain("'+919876543210");
        expect(ownerRes.data.csv).toContain("'=1+1");
      }
    });

    it("handles empty batch-filtered exports cleanly without redundant student queries", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));
      const emptyLinksBuilder = makeChainBuilder({ data: [], error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") return emptyLinksBuilder;
        throw new Error(`Should not query ${table} when batch has zero members`);
      });

      const res = await exportInstituteStudentsCsv({ batchId: BATCH_1_ID });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.rowCount).toBe(0);
        expect(res.data.csv.startsWith("\uFEFFStudent ID,")).toBe(true);
      }
    });

    it("chunks large UUID .in() filters across multiple 100-item batches while preserving ordering and institute scoping", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(
        makeReadyContext("accountant")
      );

      const ids = Array.from(
        { length: 250 },
        (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`
      );
      const batchFilterLinks = ids.map((id) => ({ student_id: id }));

      const studentChunkCalls: string[][] = [];
      const linkBatchCalls: string[][] = [];

      let studentBatchesCallIdx = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") {
          studentBatchesCallIdx += 1;
          if (studentBatchesCallIdx === 1) {
            return makeChainBuilder({ data: batchFilterLinks, error: null });
          }

          let capturedChunk: string[] = [];
          const chunkBuilder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              capturedChunk = vals;
              linkBatchCalls.push(vals);
              return Promise.resolve({
                data: capturedChunk.map((sid) => ({
                  student_id: sid,
                  batch_id: BATCH_1_ID,
                  assigned_at: "2026-12-30T10:00:00Z",
                })),
                error: null,
              });
            }),
          };
          return chunkBuilder;
        }

        if (table === "students") {
          let capturedChunk: string[] = [];
          const builder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              capturedChunk = vals;
              studentChunkCalls.push(vals);
              return builder;
            }),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn(() =>
              Promise.resolve({
                data: capturedChunk.map((sid) => ({
                  id: sid,
                  institute_id: INSTITUTE_A_ID,
                  student_code: `STU-${sid.slice(-4)}`,
                  full_name: `Student ${sid.slice(-4)}`,
                  parent_name: "Parent",
                  parent_phone: "+919876543210",
                  parent_email: null,
                  student_phone: null,
                  date_of_birth: null,
                  gender: null,
                  address: null,
                  enrollment_date: "2026-12-30",
                  monthly_fee_paise: 100000,
                  status: "active",
                  notes: null,
                  archived_at: null,
                  created_by: "user-1",
                  created_at: `2026-12-30T10:00:${sid.slice(-2)}Z`,
                  updated_at: "2026-12-30T10:00:00Z",
                })),
                error: null,
              })
            ),
          };
          return builder;
        }

        if (table === "batches") {
          return makeChainBuilder({
            data: [
              {
                id: BATCH_1_ID,
                name: "Chunked Batch",
                subject: "Maths",
                status: "active",
              },
            ],
            error: null,
          });
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await exportInstituteStudentsCsv({ batchId: BATCH_1_ID });
      expect(res.ok).toBe(true);
      expect(studentChunkCalls.map((c) => c.length)).toEqual([100, 100, 50]);
      expect(linkBatchCalls.map((c) => c.length)).toEqual([100, 100, 50]);
      if (res.ok) {
        expect(res.data.rowCount).toBe(250);
        expect(res.data.csv).toContain("Chunked Batch");
      }
    });

    it("fails closed without returning partial CSV data if any UUID chunk fails", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

      const ids = Array.from(
        { length: 205 },
        (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`
      );
      const batchFilterLinks = ids.map((id) => ({ student_id: id }));

      let sbCall = 0;
      let linkChunkIndex = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === "student_batches") {
          sbCall += 1;
          if (sbCall === 1) {
            return makeChainBuilder({ data: batchFilterLinks, error: null });
          }

          const builder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              linkChunkIndex += 1;
              if (linkChunkIndex === 2) {
                return Promise.resolve({
                  data: null,
                  error: { code: "08006", message: "chunk failure" },
                });
              }
              return Promise.resolve({
                data: vals.map((sid) => ({
                  student_id: sid,
                  batch_id: BATCH_1_ID,
                  assigned_at: "2026-12-30T10:00:00Z",
                })),
                error: null,
              });
            }),
          };
          return builder;
        }

        if (table === "students") {
          let capturedChunk: string[] = [];
          const builder = {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn((_col: string, vals: string[]) => {
              capturedChunk = vals;
              return builder;
            }),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn(() =>
              Promise.resolve({
                data: capturedChunk.map((sid) => ({
                  id: sid,
                  institute_id: INSTITUTE_A_ID,
                  student_code: `STU-${sid.slice(-4)}`,
                  full_name: `Student ${sid.slice(-4)}`,
                  parent_name: "Parent",
                  parent_phone: "+919876543210",
                  parent_email: null,
                  student_phone: null,
                  date_of_birth: null,
                  gender: null,
                  address: null,
                  enrollment_date: "2026-12-30",
                  monthly_fee_paise: 100000,
                  status: "active",
                  notes: null,
                  archived_at: null,
                  created_by: "user-1",
                  created_at: "2026-12-30T10:00:00Z",
                  updated_at: "2026-12-30T10:00:00Z",
                })),
                error: null,
              })
            ),
          };
          return builder;
        }

        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await exportInstituteStudentsCsv({ batchId: BATCH_1_ID });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("DATABASE_ERROR");
        expect(res.message).toBe("Unable to load batch assignments.");
      }
    });
  });

  describe("listInstituteBatchesPaginated & getInstituteBatchDetail", () => {
    it("computes active and non-archived student counts for paginated batches", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

      const batchesBuilder = makeChainBuilder({
        data: [
          {
            id: BATCH_1_ID,
            institute_id: INSTITUTE_A_ID,
            name: "Class 12 Maths",
            subject: "Maths",
            teacher_name: "Anand",
            description: null,
            monthly_fee_paise: 150000,
            status: "active",
            archived_at: null,
            created_by: "user-1",
            created_at: "2026-12-30T10:00:00Z",
            updated_at: "2026-12-30T10:00:00Z",
          },
        ],
        count: 1,
        error: null,
      });
      const linksBuilder = makeChainBuilder({
        data: [
          { batch_id: BATCH_1_ID, student_id: STUDENT_1_ID },
          { batch_id: BATCH_1_ID, student_id: STUDENT_2_ID },
        ],
        error: null,
      });
      const studentsBuilder = makeChainBuilder({
        data: [
          { id: STUDENT_1_ID, status: "active" },
          { id: STUDENT_2_ID, status: "archived" },
        ],
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "batches") return batchesBuilder;
        if (table === "student_batches") return linksBuilder;
        if (table === "students") return studentsBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await listInstituteBatchesPaginated({ search: "Maths" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.items[0]?.activeStudentCount).toBe(1);
        expect(res.data.items[0]?.totalStudentCount).toBe(1);
      }
    });

    it("builds a sorted non-archived roster in getInstituteBatchDetail", async () => {
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("owner"));

      const batchRow = {
        id: BATCH_1_ID,
        institute_id: INSTITUTE_A_ID,
        name: "Class 12 Maths",
        subject: "Maths",
        teacher_name: "Anand",
        description: null,
        monthly_fee_paise: 150000,
        status: "active",
        archived_at: null,
        created_by: "user-1",
        created_at: "2026-12-30T10:00:00Z",
        updated_at: "2026-12-30T10:00:00Z",
      };

      const batchesBuilder = makeChainBuilder({ data: batchRow, error: null });
      const linksBuilder = makeChainBuilder({
        data: [
          { student_id: STUDENT_1_ID, assigned_at: "2026-12-30T10:00:00Z" },
          { student_id: STUDENT_2_ID, assigned_at: "2026-12-29T10:00:00Z" },
        ],
        error: null,
      });
      const studentsBuilder = makeChainBuilder({
        data: [
          {
            id: STUDENT_1_ID,
            student_code: "STU-0001",
            full_name: "Zara",
            parent_name: "Parent Z",
            parent_phone: "+919876543210",
            monthly_fee_paise: 150000,
            status: "inactive",
            enrollment_date: "2026-12-30",
          },
          {
            id: STUDENT_2_ID,
            student_code: "STU-0002",
            full_name: "Aarav",
            parent_name: "Parent A",
            parent_phone: "+919876543211",
            monthly_fee_paise: 150000,
            status: "active",
            enrollment_date: "2026-12-29",
          },
        ],
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === "batches") return batchesBuilder;
        if (table === "student_batches") return linksBuilder;
        if (table === "students") return studentsBuilder;
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await getInstituteBatchDetail(BATCH_1_ID);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data.activeStudentCount).toBe(1);
        expect(res.data.totalStudentCount).toBe(2);
        expect(res.data.students.map((s) => s.full_name)).toEqual([
          "Aarav",
          "Zara",
        ]);
      }
    });
  });
});
