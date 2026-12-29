import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  }),
}));

import {
  getCurrentInstituteContext,
  requireInstituteContext,
} from "@/lib/auth/session";

function makeMemberQuery(result: { data: unknown; error: unknown }) {
  return {
    select: () => ({
      eq: () => ({
        eq: () => ({
          order: () => ({
            limit: () => ({
              maybeSingle: async () => result,
            }),
          }),
        }),
      }),
    }),
  };
}

function makeByIdQuery(result: { data: unknown; error: unknown }) {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: async () => result,
      }),
    }),
  };
}

describe("getCurrentInstituteContext and requireInstituteContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns unauthenticated when no Supabase user is present", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({ status: "unauthenticated" });
  });

  it("distinguishes SQLSTATE 42501 permission denied instead of throwing generic error", async () => {
    const user = { id: "user-1", email: "owner@example.in" };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockReturnValueOnce(
      makeMemberQuery({
        data: null,
        error: {
          code: "42501",
          message: "permission denied for table institute_members",
        },
      })
    );

    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({
      status: "permission_denied",
      user,
      errorCode: "42501",
      table: "institute_members",
    });

    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockReturnValueOnce(
      makeMemberQuery({
        data: null,
        error: {
          code: "42501",
          message: "permission denied for table institute_members",
        },
      })
    );

    await expect(requireInstituteContext()).rejects.toThrow(
      "NEXT_REDIRECT:/onboarding?setup=permissions"
    );
  });

  it("distinguishes missing schema PGRST205", async () => {
    const user = { id: "user-1", email: "owner@example.in" };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockReturnValueOnce(
      makeMemberQuery({
        data: null,
        error: { code: "PGRST205", message: "schema cache missing" },
      })
    );

    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({
      status: "schema_not_ready",
      user,
      errorCode: "PGRST205",
    });
  });

  it("distinguishes genuine database errors without masking error code", async () => {
    const user = { id: "user-1", email: "owner@example.in" };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockReturnValueOnce(
      makeMemberQuery({
        data: null,
        error: { code: "08006", message: "connection failure" },
      })
    );

    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({
      status: "database_error",
      user,
      errorCode: "08006",
      message: "Database error while reading institute_members.",
    });
  });

  it("returns no_institute when user has no active membership row", async () => {
    const user = { id: "user-1", email: "owner@example.in" };
    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockReturnValueOnce(makeMemberQuery({ data: null, error: null }));

    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({ status: "no_institute", user });
  });

  it("returns ready with membership, institute, and subscription when present", async () => {
    const user = { id: "user-1", email: "owner@example.in" };
    const membership = {
      id: "mem-1",
      institute_id: "inst-1",
      user_id: "user-1",
      role: "owner",
      status: "active",
    };
    const institute = { id: "inst-1", name: "Sri Bharathi Centre" };
    const subscription = {
      id: "sub-1",
      institute_id: "inst-1",
      plan_id: "free",
      status: "active",
      student_limit: 20,
    };

    mockGetUser.mockResolvedValue({ data: { user }, error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === "institute_members") {
        return makeMemberQuery({ data: membership, error: null });
      }
      if (table === "institutes") {
        return makeByIdQuery({ data: institute, error: null });
      }
      if (table === "subscriptions") {
        return makeByIdQuery({ data: subscription, error: null });
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const ctx = await getCurrentInstituteContext();
    expect(ctx).toEqual({
      status: "ready",
      user,
      membership,
      institute,
      subscription,
    });
  });
});
