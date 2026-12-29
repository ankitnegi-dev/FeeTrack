import { describe, expect, it } from "vitest";
import { classifySupabaseError } from "@/lib/auth/errors";

describe("classifySupabaseError", () => {
  it("detects missing tables or RPCs from PostgREST and Postgres codes", () => {
    expect(
      classifySupabaseError({
        code: "PGRST205",
        message: "Could not find the table 'public.institute_members' in the schema cache",
      })
    ).toBe("missing_schema");

    expect(classifySupabaseError({ code: "PGRST202" })).toBe("missing_schema");
    expect(classifySupabaseError({ code: "42P01" })).toBe("missing_schema");
    expect(classifySupabaseError({ code: "42883" })).toBe("missing_schema");
  });

  it("detects PostgreSQL 42501 table grant and RLS permission denials", () => {
    expect(
      classifySupabaseError({
        code: "42501",
        message: "permission denied for table institute_members",
      })
    ).toBe("permission_denied");

    expect(
      classifySupabaseError({
        message: "new row violates row-level security policy for table institutes",
      })
    ).toBe("permission_denied");
  });

  it("treats unexpected errors as database_error", () => {
    expect(
      classifySupabaseError({
        code: "08006",
        message: "connection failure",
      })
    ).toBe("database_error");
    expect(classifySupabaseError(null)).toBe("database_error");
  });
});
