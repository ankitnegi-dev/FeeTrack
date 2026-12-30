import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDir = path.resolve(
  import.meta.dirname,
  "../../../../supabase/migrations"
);
const sql0001 = fs.readFileSync(
  path.join(migrationsDir, "202612290001_milestone2_auth_onboarding.sql"),
  "utf8"
);
const sql = fs.readFileSync(
  path.join(migrationsDir, "202612290003_milestone3_core_business_tables.sql"),
  "utf8"
);

function extractFunctionBody(source: string, fnName: string): string {
  const startToken = `create or replace function public.${fnName}(`;
  const start = source.indexOf(startToken);
  if (start === -1) {
    throw new Error(`Function ${fnName} not found in SQL.`);
  }
  const end = source.indexOf("$$;", start);
  if (end === -1) {
    throw new Error(`End delimiter $$; not found for ${fnName}.`);
  }
  return source.slice(start, end + 3);
}

function getTriggerDefinition(
  source: string,
  triggerName: string
): { index: number; timingClause: string; functionName: string } {
  const escapedName = triggerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(
    `create trigger ${escapedName}\\s+(before (?:insert or update|insert|update)) on public\\.[a-z_]+\\s+for each row execute function public\\.([a-z_]+)\\(\\);`
  );
  const match = regex.exec(source);
  if (!match) {
    throw new Error(`Trigger definition not found for ${triggerName}`);
  }
  return {
    index: match.index,
    timingClause: match[1],
    functionName: match[2],
  };
}

describe("Milestone 3 SQL migration hardening checks", () => {
  it("never disables RLS and enables RLS on all 6 Milestone 3 tables", () => {
    expect(sql.toLowerCase()).not.toContain("disable row level security");
    for (const table of [
      "batches",
      "students",
      "student_batches",
      "institute_fee_settings",
      "institute_student_sequences",
      "fee_structures",
    ]) {
      expect(sql).toContain(
        `alter table public.${table} enable row level security;`
      );
      expect(sql).toContain(`grant all on table public.${table} to service_role;`);
    }
  });

  it("enforces server-generated created_at and updated_at on INSERT and preserves created_at on UPDATE", () => {
    const auditFn = extractFunctionBody(sql, "enforce_audit_timestamps");
    expect(auditFn).toContain("set search_path = pg_catalog, public");
    expect(auditFn).toContain("if tg_op = 'INSERT' then");
    expect(auditFn).toContain("new.created_at := now();");
    expect(auditFn).toContain("new.updated_at := now();");
    expect(auditFn).toContain("elsif tg_op = 'UPDATE' then");
    expect(auditFn).toContain("new.created_at := old.created_at;");
  });

  it("overwrites caller-supplied assigned_at on INSERT and preserves OLD.assigned_at on UPDATE", () => {
    const assignedFn = extractFunctionBody(sql, "enforce_assigned_by_immutable");
    expect(assignedFn).toContain("set search_path = pg_catalog, public");
    expect(assignedFn).toContain("if tg_op = 'INSERT' then");
    expect(assignedFn).toContain("new.assigned_at := now();");
    expect(assignedFn).not.toContain("coalesce(new.assigned_at");
    expect(assignedFn).toContain("elsif tg_op = 'UPDATE' then");
    expect(assignedFn).toContain("new.assigned_by := old.assigned_by;");
    expect(assignedFn).toContain("new.assigned_at := old.assigned_at;");
  });

  it("drops triggers idempotently and registers exact trigger names, event scopes, and deterministic order across all 6 tables", () => {
    const expectedSchedules: Array<{
      table: string;
      triggers: Array<{ name: string; timing: string; fn: string }>;
    }> = [
      {
        table: "batches",
        triggers: [
          {
            name: "trg_01_batches_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_batches_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_batches_archived_at",
            timing: "before insert or update",
            fn: "sync_archived_at",
          },
          {
            name: "trg_04_batches_enforce_created_by",
            timing: "before insert or update",
            fn: "enforce_created_by_immutable",
          },
          {
            name: "trg_05_batches_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
      {
        table: "students",
        triggers: [
          {
            name: "trg_01_students_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_students_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_students_archived_at",
            timing: "before insert or update",
            fn: "sync_archived_at",
          },
          {
            name: "trg_04_students_enforce_created_by",
            timing: "before insert or update",
            fn: "enforce_created_by_immutable",
          },
          {
            name: "trg_05_students_enforce_limit",
            timing: "before insert or update",
            fn: "enforce_student_limit_on_write",
          },
          {
            name: "trg_06_students_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
      {
        table: "student_batches",
        triggers: [
          {
            name: "trg_01_student_batches_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_student_batches_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_student_batches_enforce_assigned_by",
            timing: "before insert or update",
            fn: "enforce_assigned_by_immutable",
          },
          {
            name: "trg_04_student_batches_validate_active",
            timing: "before insert",
            fn: "validate_student_batch_assignment",
          },
          {
            name: "trg_05_student_batches_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
      {
        table: "institute_fee_settings",
        triggers: [
          {
            name: "trg_01_institute_fee_settings_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_institute_fee_settings_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_institute_fee_settings_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
      {
        table: "institute_student_sequences",
        triggers: [
          {
            name: "trg_01_institute_student_sequences_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_institute_student_sequences_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_institute_student_sequences_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
      {
        table: "fee_structures",
        triggers: [
          {
            name: "trg_01_fee_structures_prevent_reassignment",
            timing: "before update",
            fn: "prevent_institute_reassignment",
          },
          {
            name: "trg_02_fee_structures_audit_timestamps",
            timing: "before insert or update",
            fn: "enforce_audit_timestamps",
          },
          {
            name: "trg_03_fee_structures_enforce_created_by",
            timing: "before insert or update",
            fn: "enforce_created_by_immutable",
          },
          {
            name: "trg_04_fee_structures_updated_at",
            timing: "before update",
            fn: "set_updated_at",
          },
        ],
      },
    ];

    expect(sql).toContain("TENANT_REASSIGNMENT_FORBIDDEN");

    for (const { table, triggers } of expectedSchedules) {
      let prevIdx = -1;
      let prevName = "";
      for (const expected of triggers) {
        expect(sql).toContain(
          `drop trigger if exists ${expected.name} on public.${table};`
        );
        const def = getTriggerDefinition(sql, expected.name);
        expect(def.timingClause).toBe(expected.timing);
        expect(def.functionName).toBe(expected.fn);
        expect(def.index).toBeGreaterThan(prevIdx);
        expect(expected.name > prevName).toBe(true);
        prevIdx = def.index;
        prevName = expected.name;
      }
    }
  });

  it("confirms set_updated_at() exists in migration 0001 and is used across triggers", () => {
    expect(sql0001).toContain("create or replace function public.set_updated_at()");
    expect(sql).toContain("execute function public.set_updated_at();");
  });

  it("uses bigint-safe, client-inaccessible student code sequences locked after subscriptions", () => {
    expect(sql).toContain("last_number bigint not null default 0");
    expect(sql).toContain(
      "revoke all on function public.next_student_code(uuid) from public, anon, authenticated;"
    );
    expect(sql).not.toContain("substring(st.student_code from 5)::integer");

    // Verify 4-to-5 digit formatting does not truncate >= 10000 via lpad
    const nextCodeFn = extractFunctionBody(sql, "next_student_code");
    expect(nextCodeFn).not.toMatch(
      /v_candidate\s*:=\s*'STU-'\s*\|\|\s*lpad\(/
    );
    expect(nextCodeFn).toContain("when v_next < 10000 then lpad(v_next::text, 4, '0')");
    expect(nextCodeFn).toContain("else v_next::text");
    expect(nextCodeFn).toContain("loop");

    // Verify subscription FOR UPDATE lock occurs BEFORE next_student_code() in RPC
    const rpcBody = extractFunctionBody(sql, "create_student_with_limit_check");
    const subLockIdx = rpcBody.indexOf("from public.subscriptions s");
    const nextCodeIdx = rpcBody.indexOf("public.next_student_code(p_institute_id)");
    expect(subLockIdx).toBeGreaterThan(-1);
    expect(nextCodeIdx).toBeGreaterThan(subLockIdx);
  });

  it("denies DELETE privileges and DELETE RLS policies on students for authenticated clients", () => {
    expect(sql).toContain(
      "grant select, insert, update on table public.students to authenticated;"
    );
    expect(sql).not.toMatch(/grant[^;]*delete[^;]*on table public\.students to authenticated/i);
    expect(sql).not.toMatch(/create policy[\s\S]*?on public\.students for delete/i);
  });

  it("uses explicit TG_OP handling in sync_archived_at() and fires on all INSERT/UPDATE", () => {
    const syncFn = extractFunctionBody(sql, "sync_archived_at");
    expect(syncFn).toContain("if tg_op = 'INSERT' then");
    expect(syncFn).toContain("elsif tg_op = 'UPDATE' then");
    expect(sql).toContain("before insert or update on public.batches");
    expect(sql).toContain("before insert or update on public.students");
    expect(sql).not.toContain("update of status");
  });

  it("fails closed on missing/inactive subscriptions and prevents misleading quota capacity", () => {
    const limitFn = extractFunctionBody(sql, "enforce_student_limit_on_write");
    expect(limitFn).toContain("SUBSCRIPTION_NOT_FOUND");
    expect(limitFn).toContain("SUBSCRIPTION_INACTIVE");
    expect(limitFn).toContain("for update;");
    expect(limitFn).toContain("if new.status <> 'active' or old.status = 'active' then");

    const quotaFn = extractFunctionBody(sql, "get_institute_student_quota");
    expect(quotaFn).toContain("can_add_students boolean");
    expect(quotaFn).toContain("when not v_is_active_sub then 0");
  });

  it("hardens SECURITY DEFINER search_path and revokes public/anon/authenticated execute on internal functions", () => {
    expect(sql).toContain("set search_path = pg_catalog, public");
    for (const fn of [
      "sync_archived_at()",
      "prevent_institute_reassignment()",
      "enforce_audit_timestamps()",
      "enforce_created_by_immutable()",
      "enforce_assigned_by_immutable()",
      "validate_student_batch_assignment()",
      "initialize_institute_milestone3_defaults()",
      "resolve_effective_student_limit(text, integer)",
      "next_student_code(uuid)",
      "enforce_student_limit_on_write()",
    ]) {
      expect(sql).toContain(
        `revoke all on function public.${fn} from public, anon, authenticated;`
      );
    }
  });

  it("keeps student_batches append/remove-only for authenticated and leaves insert/update permissions intact elsewhere", () => {
    expect(sql).not.toContain(
      "grant select, insert, update, delete on table public.student_batches"
    );
    expect(sql).toContain(
      "grant select, insert, delete on table public.student_batches to authenticated;"
    );
    expect(sql).toContain(
      "grant select, insert, update on table public.institute_fee_settings to authenticated;"
    );
  });

  it("resets table privileges across all 6 tables before granting least-privilege access and keeps function grants intact", () => {
    const stripped = sql
      .replace(/--.*$/gm, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

    const m3Tables = [
      "batches",
      "students",
      "student_batches",
      "institute_fee_settings",
      "institute_student_sequences",
      "fee_structures",
    ] as const;

    // 1 & 2. Explicit REVOKE ALL on all 6 tables from PUBLIC, anon, authenticated
    const revokeMatch = stripped.match(
      /revoke all on table ([^;]+?) from ([^;]+?);/
    );
    expect(revokeMatch).not.toBeNull();
    const revokedTables = revokeMatch![1]
      .split(",")
      .map((s) => s.trim().replace(/^public\./, ""));
    const revokedRoles = revokeMatch![2].split(",").map((s) => s.trim());

    for (const table of m3Tables) {
      expect(revokedTables).toContain(table);
    }
    expect(revokedTables).toHaveLength(m3Tables.length);
    expect(revokedRoles).toEqual(
      expect.arrayContaining(["public", "anon", "authenticated"])
    );
    expect(revokedRoles).toHaveLength(3);

    // Ensure the table privilege reset executes BEFORE any table GRANT
    const revokeIdx = stripped.indexOf(revokeMatch![0]);
    const tableGrantMatches = [
      ...stripped.matchAll(/grant ([^;]+?) on table public\.([a-z_]+) to ([^;]+?);/g),
    ];
    expect(tableGrantMatches.length).toBeGreaterThan(0);
    for (const match of tableGrantMatches) {
      expect(match.index!).toBeGreaterThan(revokeIdx);
    }

    // 3, 4, 5, 6, 7. Build full effective role->table->privileges map across all table GRANTs
    const grantsByRole: Record<string, Record<string, Set<string>>> = {};
    for (const [, privStr, tableName, rolesStr] of tableGrantMatches) {
      const privs = privStr.split(",").map((s) => s.trim());
      const roles = rolesStr.split(",").map((s) => s.trim());
      for (const role of roles) {
        grantsByRole[role] ??= {};
        grantsByRole[role][tableName] ??= new Set();
        for (const priv of privs) {
          grantsByRole[role][tableName].add(priv);
        }
      }
    }

    // anon and public must receive zero privileges on any Milestone 3 table
    expect(grantsByRole["anon"]).toBeUndefined();
    expect(grantsByRole["public"]).toBeUndefined();

    // authenticated must receive exact least-privilege access only
    const authGrants = grantsByRole["authenticated"];
    expect(Object.keys(authGrants).sort()).toEqual([
      "batches",
      "fee_structures",
      "institute_fee_settings",
      "student_batches",
      "students",
    ]);
    expect([...authGrants["batches"]].sort()).toEqual(["insert", "select", "update"]);
    expect([...authGrants["students"]].sort()).toEqual(["insert", "select", "update"]);
    expect([...authGrants["student_batches"]].sort()).toEqual([
      "delete",
      "insert",
      "select",
    ]);
    expect([...authGrants["institute_fee_settings"]].sort()).toEqual([
      "insert",
      "select",
      "update",
    ]);
    expect([...authGrants["fee_structures"]].sort()).toEqual([
      "insert",
      "select",
      "update",
    ]);

    // Explicitly verify students DELETE denial, student_batches DELETE retention, and sequence isolation
    expect(authGrants["students"].has("delete")).toBe(false);
    expect(authGrants["students"].has("all")).toBe(false);
    expect(authGrants["student_batches"].has("delete")).toBe(true);
    expect(authGrants["student_batches"].has("update")).toBe(false);
    expect(authGrants["institute_student_sequences"]).toBeUndefined();

    // service_role retains ALL privileges on all 6 tables
    const serviceGrants = grantsByRole["service_role"];
    expect(Object.keys(serviceGrants).sort()).toEqual([...m3Tables].sort());
    for (const table of m3Tables) {
      expect([...serviceGrants[table]]).toEqual(["all"]);
    }

    // 8. Verify function EXECUTE grants remain unchanged and exclude anon/public
    const fnGrantMatches = [
      ...stripped.matchAll(/grant execute on function public\.([a-z0-9_]+)\([^)]*\) to ([^;]+?);/g),
    ];
    const fnGrants: Record<string, string[]> = {};
    for (const [, fnName, rolesStr] of fnGrantMatches) {
      const roles = rolesStr.split(",").map((s) => s.trim()).sort();
      expect(roles).not.toContain("anon");
      expect(roles).not.toContain("public");
      fnGrants[fnName] = roles;
    }
    expect(fnGrants).toEqual({
      is_institute_member: ["authenticated", "service_role"],
      has_institute_role: ["authenticated", "service_role"],
      create_student_with_limit_check: ["authenticated"],
      get_institute_student_quota: ["authenticated"],
    });
  });
});
