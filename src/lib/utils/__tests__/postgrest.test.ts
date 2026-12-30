import { describe, expect, it } from "vitest";
import {
  buildStudentSearchOrFilter,
  normalizeSearchQuery,
  sanitizePostgrestSearchTerm,
} from "@/lib/utils/postgrest";

describe("PostgREST search utilities", () => {
  it("normalizes whitespace, removes control characters, and preserves Tamil Unicode", () => {
    expect(normalizeSearchQuery("  Arjun   \t  Karthik \n ")).toBe(
      "Arjun Karthik"
    );
    expect(normalizeSearchQuery("  அர்ஜுன்   கார்த்திக்  ")).toBe(
      "அர்ஜுன் கார்த்திக்"
    );
    expect(normalizeSearchQuery("   ")).toBe("");
    expect(normalizeSearchQuery(null)).toBe("");
  });

  it("strips PostgREST filter syntax injection characters safely", () => {
    expect(
      sanitizePostgrestSearchTerm("arjun,status.eq.archived,or(id.neq.0)")
    ).toBe("arjun status.eq.archived or id.neq.0");
    expect(sanitizePostgrestSearchTerm("STU-0001*%_\\\"';")).toBe("STU-0001");
    expect(sanitizePostgrestSearchTerm("S. Karthik")).toBe("S. Karthik");
    expect(sanitizePostgrestSearchTerm("(),*%_")).toBe("");
  });

  it("builds safe OR filter strings or returns null when nothing searchable remains", () => {
    expect(buildStudentSearchOrFilter("")).toBeNull();
    expect(buildStudentSearchOrFilter("   (),*% ")).toBeNull();

    const filter = buildStudentSearchOrFilter("கார்த்திக்");
    expect(filter).toBe(
      "full_name.ilike.%கார்த்திக்%,parent_name.ilike.%கார்த்திக்%,parent_phone.ilike.%கார்த்திக்%,student_phone.ilike.%கார்த்திக்%,student_code.ilike.%கார்த்திக்%"
    );
  });
});
