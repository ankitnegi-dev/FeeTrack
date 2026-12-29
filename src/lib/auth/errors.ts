export type DatabaseErrorCategory =
  | "missing_schema"
  | "permission_denied"
  | "database_error";

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

/**
 * Distinguishes missing migration objects, PostgreSQL/RLS permission denials
 * (e.g. SQLSTATE 42501), and genuine database errors without collapsing them
 * into a single generic failure.
 */
export function classifySupabaseError(
  error: SupabaseErrorLike | null | undefined
): DatabaseErrorCategory {
  if (!error) {
    return "database_error";
  }

  const code = (error.code ?? "").toUpperCase();
  const message = (error.message ?? "").toLowerCase();

  if (
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42P01" ||
    code === "42883" ||
    message.includes("schema cache") ||
    message.includes("does not exist")
  ) {
    return "missing_schema";
  }

  if (
    code === "42501" ||
    message.includes("permission denied") ||
    message.includes("row-level security")
  ) {
    return "permission_denied";
  }

  return "database_error";
}
