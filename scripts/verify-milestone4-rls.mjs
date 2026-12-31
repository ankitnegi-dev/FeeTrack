/**
 * Live Milestone 4 Atomic CSV Import RPC, RBAC, Validation, Cross-Tenant Batch,
 * Subscription & Concurrency Verification
 *
 * Run via: node scripts/verify-milestone4-rls.mjs
 * Requires Milestone 4 migration `202612300004_milestone4_student_import.sql`
 * to be applied in Supabase. If not yet applied, reports SKIPPED cleanly (exit 0).
 *
 * Safety guarantees:
 * - Never touches, reads, updates, or deletes any pre-existing real institute,
 *   student, batch, user, or subscription.
 * - Creates strictly isolated disposable test users/institutes scoped by runId
 *   and performs dependency-ordered cleanup ONLY for those disposable IDs in
 *   `finally`, surfacing any Supabase cleanup `{ error }` as a failure.
 * - Never logs sensitive credentials or student/parent PII.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(path.resolve("package.json"));
const { createClient } = require("@supabase/supabase-js");

function loadEnvLocal() {
  if (!fs.existsSync(".env.local")) {
    throw new Error(".env.local is required to run live Milestone 4 verification.");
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
  const anonClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const runId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const password = `FeeTrackM4!${crypto.randomUUID().slice(0, 12)}`;
  const createdUserIds = [];
  const createdInstituteIds = [];
  const cleanupErrors = [];
  let testError = null;

  async function runCleanupStep(label, fn) {
    try {
      const result = await fn();
      if (result?.error) {
        cleanupErrors.push(`${label}: ${result.error.message}`);
      }
    } catch (err) {
      cleanupErrors.push(`${label}: ${err?.message ?? String(err)}`);
    }
  }

  async function createVerifiedDisposableUser(email, fullName) {
    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    assert.equal(created.error, null, `Failed creating user: ${created.error?.message}`);
    const userId = created.data.user.id;
    createdUserIds.push(userId);

    const client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null, `Failed signing in disposable user`);
    return { userId, client };
  }

  function extractOnboardingInstituteId(rpcResult, label) {
    assert.equal(
      rpcResult.error,
      null,
      `${label} failed: ${rpcResult.error?.message}`
    );
    assert.ok(
      Array.isArray(rpcResult.data) && rpcResult.data.length === 1,
      `${label} must return an array with exactly 1 row`
    );
    const instituteId = rpcResult.data[0]?.institute_id;
    assert.ok(
      typeof instituteId === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          instituteId
        ),
      `${label} first row must contain a valid UUID institute_id, got ${String(
        instituteId
      )}`
    );
    return instituteId;
  }

  try {
    // Fast pre-flight probe before creating any disposable Auth users/institutes
    const preflightProbe = await anonClient.rpc("import_students_batch", {
      p_institute_id: "00000000-0000-0000-0000-000000000000",
      p_rows: [],
    });
    const probeCode = preflightProbe.error?.code ?? "";
    const probeMsg = preflightProbe.error?.message ?? "";
    if (
      probeCode === "PGRST202" ||
      probeCode === "42883" ||
      /Could not find the function public\.import_students_batch/i.test(probeMsg)
    ) {
      console.log("SKIPPED — Milestone 4 migration has not yet been applied.");
      return;
    }

    const ownerA = await createVerifiedDisposableUser(
      `m4-owner-a-${runId}@example.com`,
      "M4 Owner A"
    );
    const accountantA = await createVerifiedDisposableUser(
      `m4-accountant-a-${runId}@example.com`,
      "M4 Accountant A"
    );
    const staffA = await createVerifiedDisposableUser(
      `m4-staff-a-${runId}@example.com`,
      "M4 Staff A"
    );
    const ownerB = await createVerifiedDisposableUser(
      `m4-owner-b-${runId}@example.com`,
      "M4 Owner B"
    );

    const onboardA = await ownerA.client.rpc("complete_institute_onboarding", {
      p_institute_name: `M4 Disposable A ${runId}`,
      p_owner_name: "M4 Owner A",
      p_phone: "+919876500101",
      p_email: `m4-inst-a-${runId}@example.com`,
      p_address: "Chennai",
      p_city: "Chennai",
      p_state: "Tamil Nadu",
      p_preferred_language: "en",
      p_currency: "INR",
      p_fee_collection_cycle: "monthly",
    });
    const instituteAId = extractOnboardingInstituteId(onboardA, "Onboard A");
    createdInstituteIds.push(instituteAId);

    const ownerProbe = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [],
    });
    assert.ok(
      (ownerProbe.error?.message ?? "").includes("EMPTY_IMPORT_BATCH"),
      `Expected EMPTY_IMPORT_BATCH from empty RPC probe, got ${ownerProbe.error?.code}: ${ownerProbe.error?.message}`
    );

    const onboardB = await ownerB.client.rpc("complete_institute_onboarding", {
      p_institute_name: `M4 Disposable B ${runId}`,
      p_owner_name: "M4 Owner B",
      p_phone: "+919876500202",
      p_email: `m4-inst-b-${runId}@example.com`,
      p_address: "Madurai",
      p_city: "Madurai",
      p_state: "Tamil Nadu",
      p_preferred_language: "ta",
      p_currency: "INR",
      p_fee_collection_cycle: "monthly",
    });
    const instituteBId = extractOnboardingInstituteId(onboardB, "Onboard B");
    createdInstituteIds.push(instituteBId);

    // Add accountant + staff memberships in disposable Institute A
    const { error: memErr } = await admin.from("institute_members").insert([
      {
        institute_id: instituteAId,
        user_id: accountantA.userId,
        role: "accountant",
        status: "active",
      },
      {
        institute_id: instituteAId,
        user_id: staffA.userId,
        role: "staff",
        status: "active",
      },
    ]);
    assert.equal(memErr, null, `Failed adding institute A members: ${memErr?.message}`);

    // Create disposable batches in Institute A and Institute B
    const batchARes = await ownerA.client
      .from("batches")
      .insert({
        institute_id: instituteAId,
        name: "Class 10 Maths",
        subject: "Mathematics",
        status: "active",
      })
      .select("id")
      .single();
    assert.equal(batchARes.error, null);
    const batchAId = batchARes.data.id;

    const batchBRes = await ownerB.client
      .from("batches")
      .insert({
        institute_id: instituteBId,
        name: "Class 10 Foreign",
        subject: "Science",
        status: "active",
      })
      .select("id")
      .single();
    assert.equal(batchBRes.error, null);
    const batchBId = batchBRes.data.id;

    // 1. Unauthenticated / anon call blocked
    const anonImport = await anonClient.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Anon Test",
          parent_name: "Anon Parent",
          parent_phone: "+919876543210",
        },
      ],
    });
    assert.ok(anonImport.error, "Anonymous import_students_batch must be rejected");

    // 2. Cross-tenant call blocked (Owner B -> Institute A)
    const crossTenantImport = await ownerB.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Cross Tenant",
          parent_name: "Parent",
          parent_phone: "+919876543210",
        },
      ],
    });
    assert.ok(
      crossTenantImport.error?.message.includes("FORBIDDEN") ||
        crossTenantImport.error?.code === "42501",
      "Cross-tenant owner call must be rejected with FORBIDDEN"
    );

    // 3. Staff call blocked (Staff A -> Institute A)
    const staffImport = await staffA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Staff Import",
          parent_name: "Parent",
          parent_phone: "+919876543210",
        },
      ],
    });
    assert.ok(
      staffImport.error?.message.includes("FORBIDDEN") ||
        staffImport.error?.code === "42501",
      "Staff role must not be permitted to import students"
    );

    // 4. Atomic rollback on invalid row after a valid first row
    const atomicFailRes = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Valid First Row",
          parent_name: "Parent One",
          parent_phone: "+919876543210",
        },
        {
          full_name: "Invalid Second Row",
          parent_name: "Parent Two",
          parent_phone: "12345",
        },
      ],
    });
    assert.ok(
      atomicFailRes.error?.message.includes("INVALID_IMPORT_ROW:"),
      "Invalid phone row must raise INVALID_IMPORT_ROW"
    );
    const afterRollbackCount = await ownerA.client
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("institute_id", instituteAId);
    assert.equal(afterRollbackCount.count, 0, "Entire batch must roll back cleanly");

    // 5. Cross-institute batch assignment blocked + rolled back
    const crossBatchImport = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Cross Batch Student",
          parent_name: "Parent CB",
          parent_phone: "+919876543210",
          batch_id: batchBId,
        },
      ],
    });
    assert.ok(
      crossBatchImport.error?.message.includes("BATCH_NOT_FOUND:"),
      "Foreign institute batch_id must be rejected"
    );

    // 6. Inactive & missing subscription checks (fail closed)
    const { data: savedSub } = await admin
      .from("subscriptions")
      .select("*")
      .eq("institute_id", instituteAId)
      .single();

    await admin
      .from("subscriptions")
      .update({ status: "cancelled" })
      .eq("institute_id", instituteAId);
    const cancelledRes = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Cancelled Sub",
          parent_name: "Parent",
          parent_phone: "+919876543210",
        },
      ],
    });
    assert.ok(
      cancelledRes.error?.message.includes("SUBSCRIPTION_INACTIVE"),
      "Cancelled subscription must reject import"
    );

    await admin
      .from("subscriptions")
      .delete()
      .eq("institute_id", instituteAId);
    const missingSubRes = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Missing Sub",
          parent_name: "Parent",
          parent_phone: "+919876543210",
        },
      ],
    });
    assert.ok(
      missingSubRes.error?.message.includes("SUBSCRIPTION_NOT_FOUND"),
      "Missing subscription must fail closed"
    );

    await admin.from("subscriptions").insert({
      id: savedSub.id,
      institute_id: savedSub.institute_id,
      plan_id: savedSub.plan_id,
      status: savedSub.status,
      student_limit: savedSub.student_limit,
    });

    // 7. Valid Owner import (Tamil name + batch link + auto student code + explicit code + inactive status)
    const ownerImport = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "அர்ஜுன் கார்த்திக்",
          parent_name: "கார்த்திக்",
          parent_phone: "+919876543210",
          monthly_fee_paise: 150000,
          status: "active",
          batch_id: batchAId,
        },
        {
          student_code: "M4-CUSTOM-01",
          full_name: "Divya Priya",
          parent_name: "Meena",
          parent_phone: "+919876543211",
          status: "inactive",
        },
      ],
    });
    assert.equal(ownerImport.error, null, `Owner import failed: ${ownerImport.error?.message}`);
    assert.equal(ownerImport.data[0].imported_count, 2);
    assert.equal(ownerImport.data[0].active_imported_count, 1);
    assert.equal(ownerImport.data[0].inactive_imported_count, 1);

    // 8. Duplicate existing student_code must reject without overwriting existing student
    const dupCodeImport = await ownerA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          student_code: "M4-CUSTOM-01",
          full_name: "Should Never Overwrite",
          parent_name: "Parent X",
          parent_phone: "+919876543219",
        },
      ],
    });
    assert.ok(
      dupCodeImport.error?.message.includes("DUPLICATE_STUDENT_CODE:"),
      "Duplicate student_code must be rejected cleanly without overwriting"
    );

    // 8b. Fractional, negative, and oversized monthly_fee_paise must reject atomically
    for (const invalidFeePayload of [1500.5, "1500.25", -1, 100000001, "999999999999"]) {
      const badFeeRes = await ownerA.client.rpc("import_students_batch", {
        p_institute_id: instituteAId,
        p_rows: [
          {
            full_name: "Bad Fee Row",
            parent_name: "Parent Fee",
            parent_phone: "+919876543218",
            monthly_fee_paise: invalidFeePayload,
            status: "inactive",
          },
        ],
      });
      assert.ok(
        badFeeRes.error?.message.includes("INVALID_IMPORT_ROW:"),
        `Expected INVALID_IMPORT_ROW for monthly_fee_paise=${String(invalidFeePayload)}, got ${badFeeRes.error?.message}`
      );
    }

    // Integer string + null monthly_fee_paise accepted cleanly
    const feeVariantsImport = await accountantA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: [
        {
          full_name: "Int String Fee",
          parent_name: "Parent S1",
          parent_phone: "+919876543217",
          monthly_fee_paise: "250000",
          status: "inactive",
        },
        {
          full_name: "Default Null Fee",
          parent_name: "Parent S2",
          parent_phone: "+919876543217",
          monthly_fee_paise: null,
          status: "inactive",
        },
      ],
    });
    assert.equal(
      feeVariantsImport.error,
      null,
      `Integer string & null monthly_fee_paise should succeed: ${feeVariantsImport.error?.message}`
    );

    // 9. Accountant import works cleanly
    const accImport = await accountantA.client.rpc("import_students_batch", {
      p_institute_id: instituteAId,
      p_rows: Array.from({ length: 17 }, (_, i) => ({
        full_name: `Accountant Seed ${i + 1}`,
        parent_name: `Parent ${i + 1}`,
        parent_phone: "+919876543212",
        status: "active",
      })),
    });
    assert.equal(accImport.error, null, `Accountant import failed: ${accImport.error?.message}`);
    // Now active students in Institute A = 1 + 17 = 18 (Free plan limit = 20 -> 2 slots left)
    assert.equal(accImport.data[0].active_student_count_after, 18);

    // 10a. Parallel import_students_batch concurrency near Free plan quota (18/20 active -> 2 slots left)
    const concurrentBatchWrites = await Promise.all([
      ownerA.client.rpc("import_students_batch", {
        p_institute_id: instituteAId,
        p_rows: [
          {
            full_name: "Concurrent Batch 1A",
            parent_name: "Parent C1",
            parent_phone: "+919876543213",
            status: "active",
          },
          {
            full_name: "Concurrent Batch 1B",
            parent_name: "Parent C2",
            parent_phone: "+919876543214",
            status: "active",
          },
        ],
      }),
      accountantA.client.rpc("import_students_batch", {
        p_institute_id: instituteAId,
        p_rows: [
          {
            full_name: "Concurrent Batch 2A",
            parent_name: "Parent C3",
            parent_phone: "+919876543215",
            status: "active",
          },
          {
            full_name: "Concurrent Batch 2B",
            parent_name: "Parent C4",
            parent_phone: "+919876543216",
            status: "active",
          },
        ],
      }),
    ]);

    const okBatchCount = concurrentBatchWrites.filter((r) => !r.error).length;
    const limitBatchErrCount = concurrentBatchWrites.filter((r) =>
      (r.error?.message ?? "").includes("STUDENT_LIMIT_REACHED")
    ).length;
    assert.equal(
      okBatchCount,
      1,
      "Exactly one 2-student batch may succeed at 18/20 quota"
    );
    assert.equal(
      limitBatchErrCount,
      1,
      "Competing concurrent batch must fail with STUDENT_LIMIT_REACHED"
    );

    const midCountRes = await ownerA.client
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("institute_id", instituteAId)
      .eq("status", "active");
    assert.equal(
      midCountRes.count,
      20,
      "Active student count must reach exactly 20 after first concurrency stage"
    );

    // 10b. Mixed-path concurrency: deactivate 1 student (19/20 active -> 1 slot left)
    // and race import_students_batch against create_student_with_limit_check
    const oneActiveRes = await ownerA.client
      .from("students")
      .select("id")
      .eq("institute_id", instituteAId)
      .eq("status", "active")
      .limit(1)
      .single();
    assert.equal(oneActiveRes.error, null, oneActiveRes.error?.message);

    const deactivateRes = await ownerA.client
      .from("students")
      .update({ status: "inactive" })
      .eq("id", oneActiveRes.data.id)
      .select("id, status")
      .single();
    assert.equal(deactivateRes.error, null, deactivateRes.error?.message);
    assert.equal(deactivateRes.data.status, "inactive");

    const mixedConcurrent = await Promise.all([
      ownerA.client.rpc("import_students_batch", {
        p_institute_id: instituteAId,
        p_rows: [
          {
            full_name: "Mixed Import 1 Slot",
            parent_name: "Parent M1",
            parent_phone: "+919876543221",
            status: "active",
          },
        ],
      }),
      accountantA.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteAId,
        p_full_name: "Mixed Create 1 Slot",
        p_parent_name: "Parent M2",
        p_parent_phone: "+919876543222",
        p_status: "active",
      }),
      ownerA.client.rpc("import_students_batch", {
        p_institute_id: instituteAId,
        p_rows: [
          {
            full_name: "Mixed OverCap A",
            parent_name: "Parent M3",
            parent_phone: "+919876543223",
            status: "active",
          },
          {
            full_name: "Mixed OverCap B",
            parent_name: "Parent M4",
            parent_phone: "+919876543224",
            status: "active",
          },
        ],
      }),
      accountantA.client.rpc("create_student_with_limit_check", {
        p_institute_id: instituteAId,
        p_full_name: "Mixed Create Competing",
        p_parent_name: "Parent M5",
        p_parent_phone: "+919876543225",
        p_status: "active",
      }),
    ]);

    const mixedOkCount = mixedConcurrent.filter((r) => !r.error).length;
    const mixedLimitErrCount = mixedConcurrent.filter((r) =>
      (r.error?.message ?? "").includes("STUDENT_LIMIT_REACHED")
    ).length;
    assert.equal(
      mixedOkCount,
      1,
      "Exactly one 1-student write across import_students_batch / create_student_with_limit_check may succeed for the final slot"
    );
    assert.equal(
      mixedLimitErrCount,
      3,
      "All 3 losing mixed-path writes must fail cleanly with STUDENT_LIMIT_REACHED"
    );

    // Rejected multi-row batch must leave zero partial rows
    const partialOverCapCheck = await ownerA.client
      .from("students")
      .select("id")
      .eq("institute_id", instituteAId)
      .in("full_name", ["Mixed OverCap A", "Mixed OverCap B"]);
    assert.equal(partialOverCapCheck.error, null);
    assert.equal(
      partialOverCapCheck.data?.length ?? 0,
      0,
      "Rejected over-capacity import_students_batch must leave zero partial rows"
    );

    const finalStudentsRes = await ownerA.client
      .from("students")
      .select("id, student_code, status")
      .eq("institute_id", instituteAId);
    assert.equal(finalStudentsRes.error, null, finalStudentsRes.error?.message);

    const allStudents = finalStudentsRes.data ?? [];
    const activeStudents = allStudents.filter((s) => s.status === "active");
    assert.equal(
      activeStudents.length,
      20,
      "Active student count must never exceed the Free plan quota of 20"
    );

    const uniqueCodes = new Set(
      allStudents.map((s) => s.student_code.trim().toLowerCase())
    );
    assert.equal(
      uniqueCodes.size,
      allStudents.length,
      "All generated and explicit student_code values must remain unique"
    );

    console.log(
      "PASS: All live Milestone 4 atomic import RPC, RBAC, rollback, cross-tenant, and mixed-path concurrency tests passed."
    );
  } catch (err) {
    testError = err;
    throw err;
  } finally {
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

    if (cleanupErrors.length > 0) {
      const cleanupSummary = `Disposable test cleanup failed (${cleanupErrors.length} error(s)):\n- ${cleanupErrors.join("\n- ")}`;
      console.error(cleanupSummary);
      if (testError) {
        const primaryMessage =
          testError instanceof Error ? testError.message : String(testError);
        throw new Error(
          `Verification failed AND disposable cleanup failed.\nOriginal verification error: ${primaryMessage}\n${cleanupSummary}`,
          { cause: testError }
        );
      }
      throw new Error(cleanupSummary);
    }
  }
}

run().catch((err) => {
  console.error("M4_VERIFY_FAILED:", err);
  process.exit(1);
});
