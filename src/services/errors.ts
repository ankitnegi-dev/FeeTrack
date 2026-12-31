import "server-only";

import {
  classifySupabaseError,
  type SupabaseErrorLike,
} from "@/lib/auth/errors";
import {
  getCurrentInstituteContext,
  type InstituteContextResult,
} from "@/lib/auth/session";
import {
  assertInstitutePermission,
  type InstitutePermission,
} from "@/lib/permissions/rbac";

export type ServiceErrorCode =
  | "UNAUTHENTICATED"
  | "NO_INSTITUTE"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "STUDENT_LIMIT_REACHED"
  | "SUBSCRIPTION_NOT_FOUND"
  | "SUBSCRIPTION_INACTIVE"
  | "SCHEMA_NOT_READY"
  | "PERMISSION_DENIED"
  | "DATABASE_ERROR";

export interface ValidationRowError {
  rowNumber: number;
  message: string;
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ServiceErrorCode;
      message: string;
      rowErrors?: ValidationRowError[];
    };

export type VerifiedInstituteContext = Extract<
  InstituteContextResult,
  { status: "ready" }
>;

/**
 * Resolves and authorizes the caller's server-verified institute membership and role.
 * Never trusts any client-provided `instituteId`.
 */
export async function authorizeInstituteAction(
  requiredPermission: InstitutePermission
): Promise<
  | { ok: true; context: VerifiedInstituteContext }
  | { ok: false; code: ServiceErrorCode; message: string }
> {
  const context = await getCurrentInstituteContext();

  if (context.status === "unauthenticated") {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  if (context.status === "schema_not_ready") {
    return {
      ok: false,
      code: "SCHEMA_NOT_READY",
      message:
        "Database migrations are not fully applied yet. Apply Milestone 2 and Milestone 3 migrations first.",
    };
  }

  if (context.status === "permission_denied") {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      message:
        "Database permissions prevented reading institute membership (SQLSTATE 42501).",
    };
  }

  if (context.status === "database_error") {
    return {
      ok: false,
      code: "DATABASE_ERROR",
      message: context.message,
    };
  }

  if (context.status === "no_institute") {
    return {
      ok: false,
      code: "NO_INSTITUTE",
      message: "Complete institute onboarding before managing records.",
    };
  }

  const permissionCheck = assertInstitutePermission(
    context.membership.role,
    requiredPermission
  );

  if (!permissionCheck.allowed) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: permissionCheck.message,
    };
  }

  return { ok: true, context };
}

/**
 * Uniformly translates Supabase/PostgreSQL errors into typed domain service failures.
 */
export function mapDatabaseError<T>(
  error: SupabaseErrorLike,
  fallbackMessage: string
): ServiceResult<T> {
  const msg = error.message ?? "";

  if (msg.includes("STUDENT_LIMIT_REACHED")) {
    return {
      ok: false,
      code: "STUDENT_LIMIT_REACHED",
      message:
        "Active student limit reached for your current subscription plan. Upgrade your plan or archive inactive students.",
    };
  }

  if (msg.includes("SUBSCRIPTION_NOT_FOUND")) {
    return {
      ok: false,
      code: "SUBSCRIPTION_NOT_FOUND",
      message:
        "No subscription record was found for this institute. Please contact support or complete billing setup.",
    };
  }

  if (msg.includes("SUBSCRIPTION_INACTIVE")) {
    return {
      ok: false,
      code: "SUBSCRIPTION_INACTIVE",
      message:
        "Your institute subscription is not active. Please review billing settings.",
    };
  }

  if (msg.includes("TENANT_REASSIGNMENT_FORBIDDEN")) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Moving records across institutes is prohibited.",
    };
  }

  if (msg.includes("INVALID_STUDENT_STATUS")) {
    const suffix = msg.split("INVALID_STUDENT_STATUS:")[1]?.trim();
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: suffix || "Invalid initial student status.",
    };
  }

  if (msg.includes("INVALID_IMPORT_ROW:")) {
    const detail = msg.split("INVALID_IMPORT_ROW:")[1]?.trim();
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: detail || "One or more CSV rows contain invalid student fields.",
    };
  }

  if (
    msg.includes("INVALID_IMPORT_PAYLOAD") ||
    msg.includes("EMPTY_IMPORT_BATCH") ||
    msg.includes("IMPORT_BATCH_TOO_LARGE")
  ) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: msg.includes("IMPORT_BATCH_TOO_LARGE")
        ? "A maximum of 300 students can be imported in one transaction."
        : msg.includes("EMPTY_IMPORT_BATCH")
          ? "At least one valid student row is required."
          : "Invalid student import payload.",
    };
  }

  if (msg.includes("DUPLICATE_STUDENT_CODE")) {
    const detail = msg.split("DUPLICATE_STUDENT_CODE:")[1]?.trim();
    return {
      ok: false,
      code: "CONFLICT",
      message:
        detail ||
        "One or more student IDs already exist in this institute.",
    };
  }

  if (msg.includes("STUDENT_ARCHIVED_OR_NOT_FOUND") || msg.includes("BATCH_NOT_FOUND")) {
    const detail = msg.split("BATCH_NOT_FOUND:")[1]?.trim();
    return {
      ok: false,
      code: "NOT_FOUND",
      message:
        detail ||
        "Selected active student or batch was not found in this institute.",
    };
  }

  if (msg.includes("FORBIDDEN")) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action.",
    };
  }

  if (msg.includes("AUTHENTICATION_REQUIRED")) {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  if (error.code === "23505") {
    return {
      ok: false,
      code: "CONFLICT",
      message: "A record with the same unique identifier or name already exists.",
    };
  }

  if (error.code === "23503") {
    return {
      ok: false,
      code: "NOT_FOUND",
      message: "Referenced student, batch, or institute record does not exist.",
    };
  }

  const category = classifySupabaseError(error);
  if (category === "missing_schema") {
    return {
      ok: false,
      code: "SCHEMA_NOT_READY",
      message:
        "Required database tables or RPCs are not applied yet. Run supabase/migrations/202612290003_milestone3_core_business_tables.sql and supabase/migrations/202612300004_milestone4_student_import.sql in Supabase SQL Editor.",
    };
  }

  if (category === "permission_denied") {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      message:
        "Operation denied by database security policy or missing table privileges.",
    };
  }

  return {
    ok: false,
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}
