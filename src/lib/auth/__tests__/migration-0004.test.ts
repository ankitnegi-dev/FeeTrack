import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDir = path.resolve(
  import.meta.dirname,
  "../../../../supabase/migrations"
);
const sql0004 = fs.readFileSync(
  path.join(migrationsDir, "202612300004_milestone4_student_import.sql"),
  "utf8"
);

function extractImportFunction(source: string): string {
  const startToken = "create or replace function public.import_students_batch(";
  const start = source.indexOf(startToken);
  if (start === -1) {
    throw new Error("import_students_batch function not found in migration 0004.");
  }
  const end = source.indexOf("$$;", start);
  if (end === -1) {
    throw new Error("End delimiter $$; not found for import_students_batch.");
  }
  return source.slice(start, end + 3);
}

describe("Milestone 4 SQL migration (import_students_batch) checks", () => {
  it("stays purely additive and never disables RLS or creates insecure grants", () => {
    const lower = sql0004.toLowerCase();
    expect(lower).not.toContain("disable row level security");
    expect(lower).not.toContain("on conflict");
    expect(lower).not.toContain("grant execute on function public.import_students_batch(uuid, jsonb) to anon");
    expect(lower).not.toContain("grant execute on function public.import_students_batch(uuid, jsonb) to public");

    expect(sql0004).toContain(
      "revoke all on function public.import_students_batch(uuid, jsonb) from public, anon;"
    );
    expect(sql0004).toContain(
      "grant execute on function public.import_students_batch(uuid, jsonb) to authenticated;"
    );
  });

  it("enforces SECURITY DEFINER, safe search_path, authenticated owner/accountant RBAC, and subscription-first lock ordering", () => {
    const fn = extractImportFunction(sql0004);

    expect(fn).toContain("security definer");
    expect(fn).toContain("set search_path = pg_catalog, public");
    expect(fn).toContain("v_user_id := auth.uid();");
    expect(fn).toContain("raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';");
    expect(fn).toContain(
      "public.has_institute_role(p_institute_id, array['owner', 'accountant'])"
    );
    expect(fn).toContain("raise exception 'FORBIDDEN' using errcode = '42501';");

    const lockIdx = fn.indexOf("from public.subscriptions s");
    const forUpdateIdx = fn.indexOf("for update;", lockIdx);
    const activeCountIdx = fn.indexOf("from public.students st");
    const nextCodeIdx = fn.indexOf("public.next_student_code(p_institute_id)");
    const insertIdx = fn.indexOf("insert into public.students (");

    expect(lockIdx).toBeGreaterThan(-1);
    expect(forUpdateIdx).toBeGreaterThan(lockIdx);
    expect(activeCountIdx).toBeGreaterThan(forUpdateIdx);
    expect(nextCodeIdx).toBeGreaterThan(activeCountIdx);
    expect(insertIdx).toBeGreaterThan(nextCodeIdx);
  });

  it("enforces batch bounds, subscription fail-closed checks, student quota, duplicate rejection, and same-institute batch checks", () => {
    const fn = extractImportFunction(sql0004);

    expect(fn).toContain("INVALID_IMPORT_PAYLOAD");
    expect(fn).toContain("EMPTY_IMPORT_BATCH");
    expect(fn).toContain("v_total_rows > 300");
    expect(fn).toContain("IMPORT_BATCH_TOO_LARGE");
    expect(fn).toContain("SUBSCRIPTION_NOT_FOUND");
    expect(fn).toContain("v_sub_status not in ('trialing', 'active')");
    expect(fn).toContain("SUBSCRIPTION_INACTIVE");
    expect(fn).toContain("public.resolve_effective_student_limit(v_plan_id, v_raw_limit)");
    expect(fn).toContain("STUDENT_LIMIT_REACHED");
    expect(fn).toContain("INVALID_STUDENT_STATUS:");
    expect(fn).toContain("INVALID_IMPORT_ROW:");
    expect(fn).toContain("BATCH_NOT_FOUND:");
    expect(fn).toContain("DUPLICATE_STUDENT_CODE:");
    expect(fn).toContain("b.institute_id = p_institute_id");
    expect(fn).toContain("b.status = 'active'");
    expect(fn).toContain("insert into public.student_batches (");
    expect(fn).toContain("jsonb_typeof(v_elem -> v_text_key) not in ('string', 'null')");
    expect(fn).toContain("jsonb_typeof(v_elem -> 'monthly_fee_paise') not in ('number', 'string', 'null')");
    // Fractional monthly fee guard: parse via numeric + trunc equivalence check before casting to integer
    expect(fn).toContain("v_fee_num numeric;");
    expect(fn).not.toContain("v_fee_raw::integer");
    expect(fn).toContain("v_fee_num := v_fee_raw::numeric;");
    expect(fn).toContain("v_fee_num <> trunc(v_fee_num)");
    expect(fn).toContain("not (v_fee_num >= 0 and v_fee_num <= 100000000)");
    expect(fn).toContain("v_monthly_fee_paise := v_fee_num::integer;");
    expect(fn).toContain("v_monthly_fee_paise := 0;");
  });

  it("uses valid PL/pgSQL FOREACH ... IN ARRAY ARRAY[...] LOOP syntax and does not regress to FOR EACH", () => {
    const fn = extractImportFunction(sql0004);

    expect(fn).toMatch(/\bforeach\s+v_text_key\s+in\s+array\s+array\s*\[/i);
    expect(fn).not.toMatch(/\bfor\s+each\b(?!\s+(?:row|statement)\b)/i);
  });
});
