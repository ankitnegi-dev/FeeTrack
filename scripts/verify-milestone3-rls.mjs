/**
 * Live Multi-Tenant RLS, Reassignment, Audit-Timestamp, Archive, Subscription
 * & Mixed-Path Concurrency Verification
 *
 * Run via: npm run test:rls
 * Requires Milestone 3 migration `202612290003_milestone3_core_business_tables.sql`
 * to be applied in Supabase.
 *
 * Safety guarantees:
 * - Never touches, reads, updates, or deletes any pre-existing real institute,
 *   student, user, or subscription.
 * - Creates strictly isolated disposable test users/institutes scoped by runId
 *   and performs dependency-ordered cleanup ONLY for those disposable IDs in
 *   `finally`, surfacing any Supabase cleanup `{ error }` as a test failure.
 * - Never prints environment secrets.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(path.resolve("package.json"));
const { createClient } = require("@supabase/supabase-js");

const FORGED_PAST = "2000-01-01T00:00:00.000Z";
const FORGED_FUTURE = "2099-01-01T00:00:00.000Z";
const FORGED_ASSIGNED_AT = "2001-02-03T04:05:06.000Z";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertServerTimestamp(actual, label, minEpochMs) {
  assert.ok(actual, `${label} must be present`);
  assert.notEqual(actual, FORGED_PAST, `${label} must ignore forged past timestamp`);
  assert.notEqual(actual, FORGED_FUTURE, `${label} must ignore forged future timestamp`);
  assert.notEqual(actual, FORGED_ASSIGNED_AT, `${label} must ignore forged assigned_at`);
  const parsedMs = new Date(actual).getTime();
  assert.ok(
    Number.isFinite(parsedMs) && parsedMs >= minEpochMs - 5000,
    `${label} (${actual}) must reflect current server time`
  );
}

function assertPermissionDenied(result, label) {
  assert.ok(result.error, `${label} must return a permission/security error`);
  const code = result.error.code || "";
  const message = result.error.message || "";
  assert.ok(
    code === "42501" ||
      /permission denied|TENANT_REASSIGNMENT_FORBIDDEN|FORBIDDEN|AUTHENTICATION_REQUIRED|row-level security/i.test(
        message
      ),
    `${label} expected permission/RLS rejection (SQLSTATE 42501), got ${code || "NO_CODE"}: ${message}`
  );
}

function loadEnvLocal() {
  if (!fs.existsSync(".env.local")) {
    throw new Error(".env.local is required to run RLS integration tests.");
  }
  const env = {};
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return env;
}

async function run() {
  const env = loadEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error("Supabase URL, anon key, or service role key missing.");
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Check whether Milestone 3 tables exist before running live tests
  const probe = await admin.from("students").select("id").limit(0);
  if (probe.error) {
    if (
      probe.error.code === "PGRST205" ||
      probe.error.code === "42P01" ||
      (probe.error.message || "").includes("schema cache")
    ) {
      console.log(
        "SKIP: Milestone 3 tables are not yet applied in Supabase. Apply supabase/migrations/202612290003_milestone3_core_business_tables.sql first, then re-run `npm run test:rls`."
      );
      return;
    }
    throw new Error(`Probe failed: ${probe.error.code} ${probe.error.message}`);
  }

  const nowMs = Date.now();
  const runId = `${nowMs}-${crypto.randomUUID().slice(0, 8)}`;
  const testStartMs = nowMs;
  const createdUserIds = [];
  const createdInstituteIds = [];
  const cleanupErrors = [];
  let testError = null;

  async function createAndSignIn(label) {
    const email = `feetrack.rls.${label}.${runId}@example.com`;
    const password = `TestPass!${runId}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Test ${label}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed creating ${label}: ${error?.message}`);
    }
    createdUserIds.push(data.user.id);

    const client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    if (signIn.error) {
      throw new Error(`Failed sign-in ${label}: ${signIn.error.message}`);
    }
    return { user: data.user, client };
  }

  async function runCleanupStep(label, fn) {
    try {
      const res = await fn();
      if (res?.error) {
        const msg = `${label}: ${res.error.code || "ERR"} ${res.error.message}`;
        console.error(`Cleanup error — ${msg}`);
        cleanupErrors.push(msg);
      }
    } catch (err) {
      const msg = `${label}: ${err instanceof Error ? err.message : String(err)}`;
      console.error(`Cleanup exception — ${msg}`);
      cleanupErrors.push(msg);
    }
  }

  try {
    const ownerA = await createAndSignIn("owner-a");
    const ownerB = await createAndSignIn("owner-b");
    const staffA = await createAndSignIn("staff-a");
    const anonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Onboard disposable Institute A and Institute B using real RPC
    const onbA = await ownerA.client.rpc("complete_institute_onboarding", {
      p_institute_name: `Disposable Institute A ${runId}`,
      p_owner_name: "Owner A",
      p_phone: "+919876543210",
      p_email: ownerA.user.email,
      p_address: "10 Anna Salai",
      p_state: "Tamil Nadu",
      p_city: "Chennai",
    });
    assert.equal(onbA.error, null, onbA.error?.message);
    const instituteAId = onbA.data[0].institute_id;
    createdInstituteIds.push(instituteAId);

    const onbB = await ownerB.client.rpc("complete_institute_onboarding", {
      p_institute_name: `Disposable Institute B ${runId}`,
      p_owner_name: "Owner B",
      p_phone: "+919876543211",
      p_email: ownerB.user.email,
      p_address: "20 Race Course Road",
      p_state: "Tamil Nadu",
      p_city: "Coimbatore",
    });
    assert.equal(onbB.error, null, onbB.error?.message);
    const instituteBId = onbB.data[0].institute_id;
    createdInstituteIds.push(instituteBId);

    // Add Staff A to Institute A AND grant Owner A an accountant role in B
    // (to verify tenant reassignment blocking even for multi-institute members)
    const addMembers = await admin.from("institute_members").insert([
      {
        institute_id: instituteAId,
        user_id: staffA.user.id,
        role: "staff",
        status: "active",
      },
      {
        institute_id: instituteBId,
        user_id: ownerA.user.id,
        role: "accountant",
        status: "active",
      },
    ]);
    assert.equal(addMembers.error, null, addMembers.error?.message);

    // 2. Verify internal sequence table and internal RPCs are inaccessible to clients
    const clientSeqRead = await ownerA.client
      .from("institute_student_sequences")
      .select("*");
    assertPermissionDenied(
      clientSeqRead,
      "Authenticated direct read on institute_student_sequences"
    );

    const clientInternalFn = await ownerA.client.rpc("next_student_code", {
      p_institute_id: instituteAId,
    });
    assertPermissionDenied(
      clientInternalFn,
      "Authenticated invocation of next_student_code RPC"
    );

    const anonInternalFn = await anonClient.rpc("next_student_code", {
      p_institute_id: instituteAId,
    });
    assertPermissionDenied(
      anonInternalFn,
      "Anon invocation of next_student_code RPC"
    );

    // 3. Audit-timestamp & attribution forgery checks across batches + fee_structures
    const batchA = await ownerA.client
      .from("batches")
      .insert({
        institute_id: instituteAId,
        name: "Class 10 Maths",
        subject: "Maths",
        monthly_fee_paise: 150000,
        created_by: ownerB.user.id,
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .select("*")
      .single();
    assert.equal(batchA.error, null, batchA.error?.message);
    assert.equal(batchA.data.created_by, ownerA.user.id);
    assertServerTimestamp(batchA.data.created_at, "batches.created_at", testStartMs);
    assertServerTimestamp(batchA.data.updated_at, "batches.updated_at", testStartMs);
    assert.equal(batchA.data.updated_at, batchA.data.created_at);

    await sleep(25);
    const batchUpdateActor = await ownerA.client
      .from("batches")
      .update({
        created_by: ownerB.user.id,
        subject: "Mathematics",
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .eq("id", batchA.data.id)
      .select("*")
      .single();
    assert.equal(batchUpdateActor.error, null, batchUpdateActor.error?.message);
    assert.equal(batchUpdateActor.data.created_by, ownerA.user.id);
    assert.equal(batchUpdateActor.data.created_at, batchA.data.created_at);
    assertServerTimestamp(batchUpdateActor.data.updated_at, "batches.updated_at (update)", testStartMs);
    assert.ok(
      new Date(batchUpdateActor.data.updated_at).getTime() >
        new Date(batchA.data.updated_at).getTime(),
      "batches.updated_at must advance server-side on UPDATE"
    );

    const batchB = await ownerB.client
      .from("batches")
      .insert({
        institute_id: instituteBId,
        name: "Class 12 Physics",
        subject: "Physics",
        monthly_fee_paise: 200000,
      })
      .select("*")
      .single();
    assert.equal(batchB.error, null, batchB.error?.message);

    const feeStructA = await ownerA.client
      .from("fee_structures")
      .insert({
        institute_id: instituteAId,
        batch_id: batchA.data.id,
        name: "Maths Monthly",
        amount_paise: 150000,
        billing_cycle: "monthly",
        due_day: 5,
        created_by: ownerB.user.id,
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .select("*")
      .single();
    assert.equal(feeStructA.error, null, feeStructA.error?.message);
    assert.equal(feeStructA.data.created_by, ownerA.user.id);
    assertServerTimestamp(feeStructA.data.created_at, "fee_structures.created_at", testStartMs);
    assertServerTimestamp(feeStructA.data.updated_at, "fee_structures.updated_at", testStartMs);

    await sleep(25);
    const feeStructUpdate = await ownerA.client
      .from("fee_structures")
      .update({
        amount_paise: 175000,
        created_by: ownerB.user.id,
        created_at: FORGED_PAST,
        updated_at: FORGED_PAST,
      })
      .eq("id", feeStructA.data.id)
      .select("*")
      .single();
    assert.equal(feeStructUpdate.error, null, feeStructUpdate.error?.message);
    assert.equal(feeStructUpdate.data.created_by, ownerA.user.id);
    assert.equal(feeStructUpdate.data.created_at, feeStructA.data.created_at);
    assert.ok(
      new Date(feeStructUpdate.data.updated_at).getTime() >
        new Date(feeStructA.data.updated_at).getTime(),
      "fee_structures.updated_at must advance server-side on UPDATE"
    );

    // 4. institute_fee_settings permissions & timestamp integrity (UPDATE + UPSERT insert & conflict-update)
    const initialSettingsA = await ownerA.client
      .from("institute_fee_settings")
      .select("*")
      .eq("institute_id", instituteAId)
      .single();
    assert.equal(initialSettingsA.error, null, initialSettingsA.error?.message);

    // Verify conflict-update branch of UPSERT on onboarding-created row
    await sleep(25);
    const settingsAUpsertConflict = await ownerA.client
      .from("institute_fee_settings")
      .upsert(
        {
          institute_id: instituteAId,
          receipt_prefix: "FTUP",
          created_at: FORGED_PAST,
          updated_at: FORGED_FUTURE,
        },
        { onConflict: "institute_id" }
      )
      .select("*")
      .single();
    assert.equal(
      settingsAUpsertConflict.error,
      null,
      settingsAUpsertConflict.error?.message
    );
    assert.equal(
      settingsAUpsertConflict.data.created_at,
      initialSettingsA.data.created_at,
      "UPSERT conflict-update must preserve original created_at"
    );
    assertServerTimestamp(
      settingsAUpsertConflict.data.updated_at,
      "institute_fee_settings.updated_at (upsert conflict)",
      testStartMs
    );
    assert.ok(
      new Date(settingsAUpsertConflict.data.updated_at).getTime() >
        new Date(initialSettingsA.data.updated_at).getTime()
    );

    // Verify UPSERT INSERT branch + subsequent conflict-update branch on disposable Institute B
    const removeDisposableSettingsB = await admin
      .from("institute_fee_settings")
      .delete()
      .eq("institute_id", instituteBId);
    assert.equal(removeDisposableSettingsB.error, null);

    // Accountant (Owner A in Institute B) must NOT be able to insert settings
    const acctInsertSettingsDenied = await ownerA.client
      .from("institute_fee_settings")
      .insert({ institute_id: instituteBId, receipt_prefix: "HACK" });
    assertPermissionDenied(
      acctInsertSettingsDenied,
      "Accountant insert on institute_fee_settings"
    );

    const settingsBUpsertInsert = await ownerB.client
      .from("institute_fee_settings")
      .upsert(
        {
          institute_id: instituteBId,
          receipt_prefix: "FTIN",
          created_at: FORGED_PAST,
          updated_at: FORGED_FUTURE,
        },
        { onConflict: "institute_id" }
      )
      .select("*")
      .single();
    assert.equal(
      settingsBUpsertInsert.error,
      null,
      settingsBUpsertInsert.error?.message
    );
    assertServerTimestamp(
      settingsBUpsertInsert.data.created_at,
      "institute_fee_settings.created_at (upsert insert)",
      testStartMs
    );
    assert.equal(
      settingsBUpsertInsert.data.updated_at,
      settingsBUpsertInsert.data.created_at
    );

    await sleep(25);
    const settingsBUpdate = await ownerB.client
      .from("institute_fee_settings")
      .update({
        receipt_prefix: "FTU2",
        created_at: FORGED_PAST,
        updated_at: FORGED_PAST,
      })
      .eq("institute_id", instituteBId)
      .select("*")
      .single();
    assert.equal(settingsBUpdate.error, null, settingsBUpdate.error?.message);
    assert.equal(
      settingsBUpdate.data.created_at,
      settingsBUpsertInsert.data.created_at
    );
    assert.ok(
      new Date(settingsBUpdate.data.updated_at).getTime() >
        new Date(settingsBUpsertInsert.data.updated_at).getTime()
    );

    // Accountant (Owner A in Institute B) must NOT be able to update settings
    const acctSettingsDenied = await ownerA.client
      .from("institute_fee_settings")
      .update({ receipt_prefix: "HACK" })
      .eq("institute_id", instituteBId)
      .select("*");
    assert.equal(acctSettingsDenied.error, null, acctSettingsDenied.error?.message);
    assert.equal(acctSettingsDenied.data?.length ?? 0, 0);

    const verifySettingsBAfterAcct = await ownerB.client
      .from("institute_fee_settings")
      .select("receipt_prefix")
      .eq("institute_id", instituteBId)
      .single();
    assert.equal(verifySettingsBAfterAcct.error, null);
    assert.equal(verifySettingsBAfterAcct.data.receipt_prefix, "FTU2");

    // 5. Direct INSERT, UPDATE, and explicit UPSERT (insert + conflict-update) on students
    const directStudent = await ownerA.client
      .from("students")
      .insert({
        institute_id: instituteAId,
        student_code: "DIR-TS-1",
        full_name: "Direct Insert Forged TS",
        parent_name: "Parent TS",
        parent_phone: "+919876543210",
        status: "inactive",
        created_by: ownerB.user.id,
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .select("*")
      .single();
    assert.equal(directStudent.error, null, directStudent.error?.message);
    assert.equal(directStudent.data.created_by, ownerA.user.id);
    assertServerTimestamp(directStudent.data.created_at, "students.created_at (insert)", testStartMs);
    assert.equal(directStudent.data.updated_at, directStudent.data.created_at);

    await sleep(25);
    const directStudentUpdate = await ownerA.client
      .from("students")
      .update({
        full_name: "Direct Updated TS",
        created_by: ownerB.user.id,
        created_at: FORGED_PAST,
        updated_at: FORGED_PAST,
      })
      .eq("id", directStudent.data.id)
      .select("*")
      .single();
    assert.equal(directStudentUpdate.error, null, directStudentUpdate.error?.message);
    assert.equal(directStudentUpdate.data.created_by, ownerA.user.id);
    assert.equal(directStudentUpdate.data.created_at, directStudent.data.created_at);
    assert.ok(
      new Date(directStudentUpdate.data.updated_at).getTime() >
        new Date(directStudent.data.updated_at).getTime()
    );

    const upsertStudentId = crypto.randomUUID();
    const studentUpsertInsert = await ownerA.client
      .from("students")
      .upsert(
        {
          id: upsertStudentId,
          institute_id: instituteAId,
          student_code: "UPS-TS-1",
          full_name: "Upsert Insert Student",
          parent_name: "Parent Upsert",
          parent_phone: "+919876543210",
          status: "inactive",
          created_by: ownerB.user.id,
          created_at: FORGED_PAST,
          updated_at: FORGED_FUTURE,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    assert.equal(studentUpsertInsert.error, null, studentUpsertInsert.error?.message);
    assert.equal(studentUpsertInsert.data.created_by, ownerA.user.id);
    assertServerTimestamp(
      studentUpsertInsert.data.created_at,
      "students.created_at (upsert insert)",
      testStartMs
    );
    assert.equal(
      studentUpsertInsert.data.updated_at,
      studentUpsertInsert.data.created_at
    );

    await sleep(25);
    const studentUpsertConflict = await ownerA.client
      .from("students")
      .upsert(
        {
          id: upsertStudentId,
          institute_id: instituteAId,
          student_code: "UPS-TS-1",
          full_name: "Upsert Updated Student",
          parent_name: "Parent Upsert",
          parent_phone: "+919876543210",
          status: "inactive",
          created_by: ownerB.user.id,
          created_at: FORGED_PAST,
          updated_at: FORGED_PAST,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    assert.equal(
      studentUpsertConflict.error,
      null,
      studentUpsertConflict.error?.message
    );
    assert.equal(studentUpsertConflict.data.created_by, ownerA.user.id);
    assert.equal(
      studentUpsertConflict.data.created_at,
      studentUpsertInsert.data.created_at,
      "students UPSERT conflict-update must preserve created_at"
    );
    assertServerTimestamp(
      studentUpsertConflict.data.updated_at,
      "students.updated_at (upsert conflict)",
      testStartMs
    );
    assert.ok(
      new Date(studentUpsertConflict.data.updated_at).getTime() >
        new Date(studentUpsertInsert.data.updated_at).getTime(),
      "students UPSERT conflict-update must advance updated_at"
    );

    // 6. Overflow-safe and collision-safe student code generation
    const overflowCodeStudent = await ownerA.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteAId,
        p_student_code: "STU-999999999999",
        p_full_name: "Custom Big Code",
        p_parent_name: "Parent Big",
        p_parent_phone: "+919876543210",
        p_status: "inactive",
      }
    );
    assert.equal(overflowCodeStudent.error, null, overflowCodeStudent.error?.message);

    const customCollisionSeed = await ownerA.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteAId,
        p_student_code: "STU-0002",
        p_full_name: "Preexisting Code 2",
        p_parent_name: "Parent 2",
        p_parent_phone: "+919876543210",
        p_status: "inactive",
      }
    );
    assert.equal(customCollisionSeed.error, null, customCollisionSeed.error?.message);

    const studentA1 = await ownerA.client.rpc("create_student_with_limit_check", {
      p_institute_id: instituteAId,
      p_full_name: "Student A1",
      p_parent_name: "Parent A1",
      p_parent_phone: "+919876543210",
      p_monthly_fee_paise: 150000,
      p_batch_id: batchA.data.id,
    });
    assert.equal(studentA1.error, null, studentA1.error?.message);
    assert.equal(studentA1.data.student_code, "STU-0001");
    assert.equal(studentA1.data.created_by, ownerA.user.id);

    const studentA2 = await ownerA.client.rpc("create_student_with_limit_check", {
      p_institute_id: instituteAId,
      p_full_name: "Student A2",
      p_parent_name: "Parent A2",
      p_parent_phone: "+919876543210",
    });
    assert.equal(studentA2.error, null, studentA2.error?.message);
    assert.equal(
      studentA2.data.student_code,
      "STU-0003",
      "next_student_code must skip existing STU-0002 without colliding"
    );

    // 6b. 4-to-5 digit student code boundary tests (9998 -> 10001 & STU-10000 collision)
    // Uses a separate disposable Institute C so Institute A's quota math stays untouched.
    const ownerC = await createAndSignIn("owner-c");
    const onbC = await ownerC.client.rpc("complete_institute_onboarding", {
      p_institute_name: `Disposable Institute C ${runId}`,
      p_owner_name: "Owner C",
      p_phone: "+919876543212",
      p_email: ownerC.user.email,
      p_address: "30 Gandhi Road",
      p_state: "Tamil Nadu",
      p_city: "Madurai",
    });
    assert.equal(onbC.error, null, onbC.error?.message);
    const instituteCId = onbC.data[0].institute_id;
    createdInstituteIds.push(instituteCId);

    const seedBoundarySeq = await admin
      .from("institute_student_sequences")
      .update({ last_number: 9997 })
      .eq("institute_id", instituteCId);
    assert.equal(seedBoundarySeq.error, null, seedBoundarySeq.error?.message);

    const boundaryCodes = [];
    let seq10001Id = null;
    for (const label of ["9998", "9999", "10000", "10001"]) {
      const res = await ownerC.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteCId,
        p_full_name: `Boundary Student ${label}`,
        p_parent_name: `Boundary Parent ${label}`,
        p_parent_phone: "+919876543212",
        p_status: "inactive",
      });
      assert.equal(res.error, null, res.error?.message);
      boundaryCodes.push(res.data.student_code);
      if (label === "10001") {
        seq10001Id = res.data.id;
      }
    }
    assert.deepEqual(
      boundaryCodes,
      ["STU-9998", "STU-9999", "STU-10000", "STU-10001"],
      "next_student_code must format 9998..10001 without lpad truncation"
    );

    // Collision test at STU-10000: keep STU-10000 present, remove STU-10001, reset seq to 9999
    assert.ok(seq10001Id);
    const delete10001 = await admin.from("students").delete().eq("id", seq10001Id);
    assert.equal(delete10001.error, null, delete10001.error?.message);

    const resetSeqBefore10000 = await admin
      .from("institute_student_sequences")
      .update({ last_number: 9999 })
      .eq("institute_id", instituteCId);
    assert.equal(resetSeqBefore10000.error, null, resetSeqBefore10000.error?.message);

    const collisionSkipRes = await ownerC.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteCId,
        p_full_name: "Boundary Collision Skip",
        p_parent_name: "Boundary Collision Parent",
        p_parent_phone: "+919876543212",
        p_status: "inactive",
      }
    );
    assert.equal(collisionSkipRes.error, null, collisionSkipRes.error?.message);
    assert.equal(
      collisionSkipRes.data.student_code,
      "STU-10001",
      "next_student_code must skip pre-existing STU-10000 and return STU-10001"
    );

    const verifyBoundarySeq = await admin
      .from("institute_student_sequences")
      .select("last_number")
      .eq("institute_id", instituteCId)
      .single();
    assert.equal(verifyBoundarySeq.error, null, verifyBoundarySeq.error?.message);
    assert.equal(verifyBoundarySeq.data.last_number, 10001);

    // 7. student_batches assigned_by, assigned_at, created_at, updated_at, authenticated denial, & service-role UPDATE
    const batchA2 = await ownerA.client
      .from("batches")
      .insert({
        institute_id: instituteAId,
        name: "Class 10 Science",
        subject: "Science",
      })
      .select("*")
      .single();
    assert.equal(batchA2.error, null);

    const sbForged = await ownerA.client
      .from("student_batches")
      .insert({
        institute_id: instituteAId,
        student_id: studentA1.data.id,
        batch_id: batchA2.data.id,
        assigned_by: ownerB.user.id,
        assigned_at: FORGED_ASSIGNED_AT,
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .select("*")
      .single();
    assert.equal(sbForged.error, null, sbForged.error?.message);
    assert.equal(sbForged.data.assigned_by, ownerA.user.id);
    assertServerTimestamp(sbForged.data.assigned_at, "student_batches.assigned_at", testStartMs);
    assertServerTimestamp(sbForged.data.created_at, "student_batches.created_at", testStartMs);
    assert.equal(sbForged.data.updated_at, sbForged.data.created_at);

    const sbUpdateDenied = await ownerA.client
      .from("student_batches")
      .update({ batch_id: batchA.data.id })
      .eq("id", sbForged.data.id);
    assertPermissionDenied(
      sbUpdateDenied,
      "Authenticated UPDATE on student_batches"
    );

    // Test service-role UPDATE preserves OLD.assigned_at, OLD.assigned_by, OLD.created_at
    await sleep(25);
    const sbServiceUpdate = await admin
      .from("student_batches")
      .update({
        assigned_by: ownerB.user.id,
        assigned_at: FORGED_ASSIGNED_AT,
        created_at: FORGED_PAST,
        updated_at: FORGED_FUTURE,
      })
      .eq("id", sbForged.data.id)
      .select("*")
      .single();
    assert.equal(sbServiceUpdate.error, null, sbServiceUpdate.error?.message);
    assert.equal(sbServiceUpdate.data.assigned_by, sbForged.data.assigned_by);
    assert.equal(
      sbServiceUpdate.data.assigned_at,
      sbForged.data.assigned_at,
      "service_role UPDATE must preserve OLD.assigned_at"
    );
    assert.equal(
      sbServiceUpdate.data.created_at,
      sbForged.data.created_at,
      "service_role UPDATE must preserve OLD.created_at"
    );
    assertServerTimestamp(
      sbServiceUpdate.data.updated_at,
      "student_batches.updated_at (service_role update)",
      testStartMs
    );
    assert.ok(
      new Date(sbServiceUpdate.data.updated_at).getTime() >
        new Date(sbForged.data.updated_at).getTime()
    );

    // 8. Cross-tenant reassignment prevention (authenticated multi-institute member + service_role triggers)
    for (const [table, rowId] of [
      ["students", studentA1.data.id],
      ["batches", batchA.data.id],
      ["fee_structures", feeStructA.data.id],
      ["student_batches", sbForged.data.id],
    ]) {
      const reassignAttempt = await ownerA.client
        .from(table)
        .update({ institute_id: instituteBId })
        .eq("id", rowId);
      assertPermissionDenied(
        reassignAttempt,
        `Authenticated reassignment on ${table}.institute_id`
      );
    }

    const sbAdminReassignAttempt = await admin
      .from("student_batches")
      .update({ institute_id: instituteBId })
      .eq("id", sbForged.data.id);
    assertPermissionDenied(
      sbAdminReassignAttempt,
      "service_role reassignment on student_batches.institute_id"
    );

    for (const [table, rowId] of [
      ["students", studentA1.data.id],
      ["batches", batchA.data.id],
      ["fee_structures", feeStructA.data.id],
    ]) {
      const adminReassignAttempt = await admin
        .from(table)
        .update({ institute_id: instituteBId })
        .eq("id", rowId)
        .select("*");
      assertPermissionDenied(
        adminReassignAttempt,
        `service_role reassignment on ${table}.institute_id`
      );
      const verifyRow = await admin
        .from(table)
        .select("institute_id")
        .eq("id", rowId)
        .single();
      assert.equal(verifyRow.error, null, verifyRow.error?.message);
      assert.equal(
        verifyRow.data.institute_id,
        instituteAId,
        `${table}.institute_id must remain unchanged after rejected reassignment`
      );
    }

    const feeSettingsReassign = await admin
      .from("institute_fee_settings")
      .update({ institute_id: instituteBId })
      .eq("id", initialSettingsA.data.id)
      .select("*");
    assertPermissionDenied(
      feeSettingsReassign,
      "service_role reassignment on institute_fee_settings.institute_id"
    );
    const verifySettingsInstitute = await admin
      .from("institute_fee_settings")
      .select("institute_id")
      .eq("id", initialSettingsA.data.id)
      .single();
    assert.equal(verifySettingsInstitute.error, null, verifySettingsInstitute.error?.message);
    assert.equal(
      verifySettingsInstitute.data.institute_id,
      instituteAId,
      "institute_fee_settings.institute_id must remain unchanged after rejected reassignment"
    );

    const seqReassign = await admin
      .from("institute_student_sequences")
      .update({ institute_id: instituteBId })
      .eq("institute_id", instituteAId)
      .select("*");
    assertPermissionDenied(
      seqReassign,
      "service_role reassignment on institute_student_sequences.institute_id"
    );
    const verifySeqInstitute = await admin
      .from("institute_student_sequences")
      .select("institute_id")
      .eq("institute_id", instituteAId)
      .single();
    assert.equal(verifySeqInstitute.error, null, verifySeqInstitute.error?.message);
    assert.equal(
      verifySeqInstitute.data.institute_id,
      instituteAId,
      "institute_student_sequences.institute_id must remain unchanged after rejected reassignment"
    );

    // 9. Cross-tenant isolation between separate authenticated institutes (Owner B vs Institute A)
    const bReadStudents = await ownerB.client
      .from("students")
      .select("*")
      .eq("institute_id", instituteAId);
    assert.equal(bReadStudents.error, null);
    assert.equal(bReadStudents.data.length, 0);

    const bReadBatches = await ownerB.client
      .from("batches")
      .select("*")
      .eq("institute_id", instituteAId);
    assert.equal(bReadBatches.data.length, 0);

    const bReadSettings = await ownerB.client
      .from("institute_fee_settings")
      .select("*")
      .eq("institute_id", instituteAId);
    assert.equal(bReadSettings.data.length, 0);

    const bInsertIntoA = await ownerB.client.from("students").insert({
      institute_id: instituteAId,
      student_code: "HACK-1",
      full_name: "Intruder",
      parent_name: "Intruder",
      parent_phone: "+919876543219",
    });
    assertPermissionDenied(bInsertIntoA, "Owner B insert into Institute A students");

    const bRpcQuotaA = await ownerB.client.rpc("get_institute_student_quota", {
      p_institute_id: instituteAId,
    });
    assertPermissionDenied(bRpcQuotaA, "Owner B quota RPC on Institute A");

    const anonQuota = await anonClient.rpc("get_institute_student_quota", {
      p_institute_id: instituteAId,
    });
    assertPermissionDenied(anonQuota, "Anon quota RPC execution");

    // Cross-tenant link check on student_batches:
    // PostgreSQL runs BEFORE INSERT triggers before FK checks, so trg_04_student_batches_validate_active
    // rejects cross-tenant/inactive batches with P0001 (BATCH_NOT_FOUND) before fk_student_batches_batch.
    const crossTenantLink = await admin.from("student_batches").insert({
      institute_id: instituteAId,
      student_id: studentA1.data.id,
      batch_id: batchB.data.id,
    });
    assert.equal(
      crossTenantLink.error?.code,
      "P0001",
      `Cross-tenant student_batches insert must be rejected by validate_student_batch_assignment() with P0001, got: ${crossTenantLink.error?.code} ${crossTenantLink.error?.message}`
    );
    assert.ok(
      (crossTenantLink.error?.message || "").includes("BATCH_NOT_FOUND"),
      `Expected BATCH_NOT_FOUND from validate_student_batch_assignment(), got: ${crossTenantLink.error?.message}`
    );

    // Schema-level composite FK check across tenants on fee_structures (no BEFORE INSERT validation trigger)
    const crossTenantFeeStructure = await admin.from("fee_structures").insert({
      institute_id: instituteAId,
      batch_id: batchB.data.id,
      name: `Cross-Tenant Composite FK ${runId}`,
      amount_paise: 10000,
    });
    assert.equal(
      crossTenantFeeStructure.error?.code,
      "23503",
      `Composite FK fk_fee_structures_batch must reject cross-tenant batch_id with SQLSTATE 23503, got: ${crossTenantFeeStructure.error?.code} ${crossTenantFeeStructure.error?.message}`
    );

    // 10. RBAC RLS checks
    const staffRead = await staffA.client.from("students").select("id");
    assert.equal(staffRead.error, null);
    assert.ok(staffRead.data.length >= 2);

    const staffInsert = await staffA.client.from("batches").insert({
      institute_id: instituteAId,
      name: "Unauthorized Batch",
      subject: "English",
    });
    assertPermissionDenied(staffInsert, "Staff batch insert");

    // 11. Archive timestamp lifecycle (INSERT archived, UPDATE preserve, unarchive clear)
    const directArchivedInsert = await ownerA.client
      .from("students")
      .insert({
        institute_id: instituteAId,
        student_code: "ARC-1",
        full_name: "Inserted Archived",
        parent_name: "Parent Arc",
        parent_phone: "+919876543212",
        status: "archived",
      })
      .select("*")
      .single();
    assert.equal(directArchivedInsert.error, null, directArchivedInsert.error?.message);
    assert.ok(directArchivedInsert.data.archived_at);

    const firstArchivedAt = directArchivedInsert.data.archived_at;
    const updateWhileArchived = await ownerA.client
      .from("students")
      .update({ full_name: "Still Archived", archived_at: FORGED_PAST })
      .eq("id", directArchivedInsert.data.id)
      .select("*")
      .single();
    assert.equal(updateWhileArchived.error, null);
    assert.equal(updateWhileArchived.data.archived_at, firstArchivedAt);

    const unarchiveStudent = await ownerA.client
      .from("students")
      .update({ status: "inactive" })
      .eq("id", directArchivedInsert.data.id)
      .select("*")
      .single();
    assert.equal(unarchiveStudent.error, null);
    assert.equal(unarchiveStudent.data.archived_at, null);

    // Hard DELETE must fail with permission error (or delete 0 rows under RLS) and leave row intact
    const hardDeleteStudent = await ownerA.client
      .from("students")
      .delete()
      .eq("id", studentA1.data.id)
      .select("id");

    const isDeletePermError =
      hardDeleteStudent.error?.code === "42501" ||
      /permission denied/i.test(hardDeleteStudent.error?.message || "");
    const isRlsEmptyDelete =
      hardDeleteStudent.error === null &&
      (hardDeleteStudent.data?.length ?? 0) === 0;

    assert.ok(
      isDeletePermError || isRlsEmptyDelete,
      `Hard DELETE on students must fail with SQLSTATE 42501 (permission denied) or delete 0 rows under RLS; got unexpected error: ${hardDeleteStudent.error?.code} ${hardDeleteStudent.error?.message}`
    );
    assert.equal(
      hardDeleteStudent.data?.length ?? 0,
      0,
      "Hard DELETE on students must never return deleted rows"
    );

    const verifyStudentStillExists = await ownerA.client
      .from("students")
      .select("id, institute_id, status")
      .eq("id", studentA1.data.id)
      .single();
    assert.equal(
      verifyStudentStillExists.error,
      null,
      `Student ${studentA1.data.id} must still exist after blocked hard DELETE: ${verifyStudentStillExists.error?.message}`
    );
    assert.equal(
      verifyStudentStillExists.data.id,
      studentA1.data.id,
      "Original student record must remain intact after blocked hard DELETE"
    );

    // 12. Inactive & missing subscription behavior on disposable Institute B
    const bActiveStudent = await ownerB.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteBId,
        p_full_name: "Student B1",
        p_parent_name: "Parent B1",
        p_parent_phone: "+919876543211",
      }
    );
    assert.equal(bActiveStudent.error, null, bActiveStudent.error?.message);

    const bInactiveStudent = await ownerB.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteBId,
        p_full_name: "Student B2",
        p_parent_name: "Parent B2",
        p_parent_phone: "+919876543211",
        p_status: "inactive",
      }
    );
    assert.equal(bInactiveStudent.error, null, bInactiveStudent.error?.message);

    for (const badStatus of ["past_due", "cancelled"]) {
      const setSub = await admin
        .from("subscriptions")
        .update({ status: badStatus })
        .eq("institute_id", instituteBId);
      assert.equal(setSub.error, null);

      const qRes = await ownerB.client.rpc("get_institute_student_quota", {
        p_institute_id: instituteBId,
      });
      assert.equal(qRes.error, null, qRes.error?.message);
      assert.equal(qRes.data[0].remaining_slots, 0);
      assert.equal(qRes.data[0].can_add_students, false);

      const directFail = await ownerB.client.from("students").insert({
        institute_id: instituteBId,
        student_code: `BAD-${badStatus}`,
        full_name: "Blocked Student",
        parent_name: "Parent B",
        parent_phone: "+919876543211",
        status: "inactive",
      });
      assert.ok((directFail.error?.message || "").includes("SUBSCRIPTION_INACTIVE"));

      const reactivateFail = await ownerB.client
        .from("students")
        .update({ status: "active" })
        .eq("id", bInactiveStudent.data.id);
      assert.ok((reactivateFail.error?.message || "").includes("SUBSCRIPTION_INACTIVE"));

      const editActiveOk = await ownerB.client
        .from("students")
        .update({ full_name: `Student B1 Edited (${badStatus})` })
        .eq("id", bActiveStudent.data.id)
        .select("*")
        .single();
      assert.equal(editActiveOk.error, null, editActiveOk.error?.message);
    }

    const deactivateUnderCancelled = await ownerB.client
      .from("students")
      .update({ status: "inactive" })
      .eq("id", bActiveStudent.data.id);
    assert.equal(deactivateUnderCancelled.error, null, deactivateUnderCancelled.error?.message);

    const archiveUnderCancelled = await ownerB.client
      .from("students")
      .update({ status: "archived" })
      .eq("id", bActiveStudent.data.id)
      .select("*")
      .single();
    assert.equal(archiveUnderCancelled.error, null, archiveUnderCancelled.error?.message);
    assert.ok(archiveUnderCancelled.data.archived_at);

    const deleteSubB = await admin
      .from("subscriptions")
      .delete()
      .eq("institute_id", instituteBId);
    assert.equal(deleteSubB.error, null);

    const missingSubRpc = await ownerB.client.rpc(
      "create_student_with_limit_check",
      {
        p_institute_id: instituteBId,
        p_full_name: "Missing Sub Student",
        p_parent_name: "Parent B",
        p_parent_phone: "+919876543211",
      }
    );
    assert.ok((missingSubRpc.error?.message || "").includes("SUBSCRIPTION_NOT_FOUND"));

    const missingSubQuota = await ownerB.client.rpc("get_institute_student_quota", {
      p_institute_id: instituteBId,
    });
    assert.ok((missingSubQuota.error?.message || "").includes("SUBSCRIPTION_NOT_FOUND"));

    // 13. Mixed-path concurrency test on disposable Institute A (currently 2 active: STU-0001 & STU-0003)
    for (let i = 4; i <= 19; i++) {
      const res = await ownerA.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteAId,
        p_full_name: `Student A${i}`,
        p_parent_name: `Parent A${i}`,
        p_parent_phone: "+919876543210",
      });
      assert.equal(res.error, null, res.error?.message);
    }

    const preConcurrencyQuota = await ownerA.client.rpc("get_institute_student_quota", {
      p_institute_id: instituteAId,
    });
    assert.equal(preConcurrencyQuota.error, null);
    assert.equal(preConcurrencyQuota.data[0].active_student_count, 18);

    // Fire 6 simultaneous mixed writes: 2 RPC inserts, 2 direct inserts, 2 reactivations -> exact 2 succeed!
    const mixedConcurrent = await Promise.all([
      ownerA.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteAId,
        p_full_name: "Mixed RPC 1",
        p_parent_name: "Parent M1",
        p_parent_phone: "+919876543210",
      }),
      ownerA.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteAId,
        p_full_name: "Mixed RPC 2",
        p_parent_name: "Parent M2",
        p_parent_phone: "+919876543210",
      }),
      ownerA.client.from("students").insert({
        institute_id: instituteAId,
        student_code: "MIX-DIR-1",
        full_name: "Mixed Direct 1",
        parent_name: "Parent D1",
        parent_phone: "+919876543210",
        status: "active",
      }),
      ownerA.client.from("students").insert({
        institute_id: instituteAId,
        student_code: "MIX-DIR-2",
        full_name: "Mixed Direct 2",
        parent_name: "Parent D2",
        parent_phone: "+919876543210",
        status: "active",
      }),
      ownerA.client
        .from("students")
        .update({ status: "active" })
        .eq("id", overflowCodeStudent.data.id),
      ownerA.client
        .from("students")
        .update({ status: "active" })
        .eq("id", customCollisionSeed.data.id),
    ]);

    const mixedSuccesses = mixedConcurrent.filter((r) => !r.error);
    const mixedLimitRejects = mixedConcurrent.filter((r) =>
      (r.error?.message || "").includes("STUDENT_LIMIT_REACHED")
    );
    assert.equal(mixedSuccesses.length, 2, "Exactly 2 of 6 mixed concurrent writes may succeed");
    assert.equal(mixedLimitRejects.length, 4, "Remaining 4 must fail with STUDENT_LIMIT_REACHED");

    const finalQuotaA = await ownerA.client.rpc("get_institute_student_quota", {
      p_institute_id: instituteAId,
    });
    assert.equal(finalQuotaA.error, null);
    assert.equal(finalQuotaA.data[0].active_student_count, 20);
    assert.equal(finalQuotaA.data[0].remaining_slots, 0);
    assert.equal(finalQuotaA.data[0].can_add_students, false);

    console.log(
      "PASS: All live Milestone 3 RLS, audit-timestamp, UPSERT, reassignment, sequence, archive, inactive-sub, and mixed concurrency tests passed."
    );
  } catch (err) {
    testError = err;
    throw err;
  } finally {
    // Dependency-aware cleanup strictly limited to disposable test institutes and users
    for (const instId of createdInstituteIds) {
      await runCleanupStep(`delete student_batches (${instId})`, () =>
        admin.from("student_batches").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete fee_structures (${instId})`, () =>
        admin.from("fee_structures").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete students (${instId})`, () =>
        admin.from("students").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete batches (${instId})`, () =>
        admin.from("batches").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete institute_fee_settings (${instId})`, () =>
        admin.from("institute_fee_settings").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete institute_student_sequences (${instId})`, () =>
        admin.from("institute_student_sequences").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete subscriptions (${instId})`, () =>
        admin.from("subscriptions").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete institute_members (${instId})`, () =>
        admin.from("institute_members").delete().eq("institute_id", instId)
      );
      await runCleanupStep(`delete institutes (${instId})`, () =>
        admin.from("institutes").delete().eq("id", instId)
      );
    }

    for (const uid of createdUserIds) {
      await runCleanupStep(`delete auth user (${uid})`, () =>
        admin.auth.admin.deleteUser(uid)
      );
    }

    if (cleanupErrors.length > 0 && !testError) {
      throw new Error(
        `Disposable test cleanup failed (${cleanupErrors.length} error(s)):\n- ${cleanupErrors.join("\n- ")}`
      );
    }
    if (cleanupErrors.length > 0 && testError) {
      console.error(
        `Additional cleanup failures (${cleanupErrors.length}) occurred alongside test failure.`
      );
    }
  }
}

run().catch((err) => {
  console.error("RLS_VERIFY_FAILED:", err);
  process.exit(1);
});
