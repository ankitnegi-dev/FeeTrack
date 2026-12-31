import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockGetCurrentInstituteContext, mockFrom } = vi.hoisted(() => ({
  mockGetCurrentInstituteContext: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("@/lib/auth/session", () => ({
  getCurrentInstituteContext: mockGetCurrentInstituteContext,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: mockFrom,
  }),
}));

import { GET } from "@/app/api/students/export/route";

const INSTITUTE_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const BATCH_ID = "44444444-4444-4444-8444-444444444444";

function makeReadyContext(role: "owner" | "accountant" | "staff") {
  return {
    status: "ready" as const,
    user: { id: "user-1", email: "user@example.in" },
    membership: {
      id: "mem-1",
      institute_id: INSTITUTE_ID,
      user_id: "user-1",
      role,
      status: "active" as const,
    },
    institute: {
      id: INSTITUTE_ID,
      name: "Sri Vidya Tuition",
    },
    subscription: {
      id: "sub-1",
      institute_id: INSTITUTE_ID,
      plan_id: "free" as const,
      status: "active" as const,
      student_limit: 20,
    },
  };
}

function makeQueryBuilder<T>(result: { data: T; error: null }) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(result),
    then: (
      onFulfilled?: (val: { data: T; error: null }) => unknown,
      onRejected?: (err: unknown) => unknown
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

describe("GET /api/students/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when caller is unauthenticated", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue({
      status: "unauthenticated",
    });

    const req = new NextRequest("http://localhost:3000/api/students/export");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("UNAUTHENTICATED");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns 403 FORBIDDEN when caller has staff role", async () => {
    mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext("staff"));

    const req = new NextRequest("http://localhost:3000/api/students/export");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("FORBIDDEN");
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_ERROR on invalid query filters", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/students/export?status=bogus"
    );
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.ok).toBe(false);
    expect(body.code).toBe("VALIDATION_ERROR");
  });

  it("allows owner and accountant to download BOM UTF-8 formula-safe Tamil CSV", async () => {
    for (const role of ["owner", "accountant"] as const) {
      vi.clearAllMocks();
      mockGetCurrentInstituteContext.mockResolvedValue(makeReadyContext(role));

      const studentsBuilder = makeQueryBuilder({
        data: [
          {
            id: STUDENT_ID,
            institute_id: INSTITUTE_ID,
            student_code: "STU-0001",
            full_name: "=CMD|' /C calc'!A0 அர்ஜுன்",
            parent_name: "கார்த்திக், எஸ்",
            parent_phone: "+919876543210",
            parent_email: "parent@example.in",
            student_phone: null,
            date_of_birth: null,
            gender: "male",
            address: null,
            enrollment_date: "2026-12-30",
            monthly_fee_paise: 150000,
            status: "active",
            notes: "+1500 scholarship",
            archived_at: null,
            created_by: "user-1",
            created_at: "2026-12-30T10:00:00Z",
            updated_at: "2026-12-30T10:00:00Z",
          },
        ],
        error: null,
      });
      const linksBuilder = makeQueryBuilder({
        data: [
          {
            student_id: STUDENT_ID,
            batch_id: BATCH_ID,
            assigned_at: "2026-12-30T10:00:00Z",
          },
        ],
        error: null,
      });
      const batchesBuilder = makeQueryBuilder({
        data: [
          {
            id: BATCH_ID,
            name: "Class 10 Maths",
            subject: "Mathematics",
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

      const req = new NextRequest(
        "http://localhost:3000/api/students/export?status=active"
      );
      const res = await GET(req);
      const rawBytes = Buffer.from(await res.arrayBuffer());
      const text = rawBytes.toString("utf8");

      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
      expect(res.headers.get("Content-Disposition")).toMatch(
        /^attachment; filename="sri-vidya-tuition-students-\d{4}-\d{2}-\d{2}\.csv"$/
      );
      expect(res.headers.get("Cache-Control")).toBe(
        "no-store, no-cache, must-revalidate, private"
      );
      expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");

      expect(rawBytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
      expect(text.startsWith("\uFEFFStudent ID,")).toBe(true);
      expect(text).toContain("'=CMD|' /C calc'!A0 அர்ஜுன்");
      expect(text).toContain("'+919876543210");
      expect(text).toContain("'+1500 scholarship");
      expect(text).toContain('"கார்த்திக், எஸ்"');
      expect(text).toContain("1500");
      expect(text).toContain("Class 10 Maths");
    }
  });

  it("returns 500 with safe message on unexpected internal errors", async () => {
    mockGetCurrentInstituteContext.mockRejectedValue(
      new Error("SENSITIVE_DB_CONNECTION_STRING")
    );

    const req = new NextRequest("http://localhost:3000/api/students/export");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.message).toBe("Unable to export students right now.");
    expect(JSON.stringify(body)).not.toContain("SENSITIVE_DB_CONNECTION_STRING");
  });
});
