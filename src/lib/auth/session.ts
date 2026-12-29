import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  classifySupabaseError,
  type SupabaseErrorLike,
} from "@/lib/auth/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type InstituteRow = Database["public"]["Tables"]["institutes"]["Row"];
type MembershipRow = Database["public"]["Tables"]["institute_members"]["Row"];
type SubscriptionRow = Database["public"]["Tables"]["subscriptions"]["Row"];

export type InstituteContextResult =
  | { status: "unauthenticated" }
  | { status: "schema_not_ready"; user: User; errorCode?: string }
  | { status: "permission_denied"; user: User; errorCode?: string; table: string }
  | { status: "database_error"; user: User; errorCode?: string; message: string }
  | { status: "no_institute"; user: User }
  | {
      status: "ready";
      user: User;
      membership: MembershipRow;
      institute: InstituteRow;
      subscription: SubscriptionRow | null;
    };

/**
 * Detects PostgREST/PostgreSQL missing-table or missing-RPC errors when the
 * Milestone 2 SQL migration has not yet been applied to the Supabase database.
 */
export function isMissingOnboardingSchemaError(
  error: SupabaseErrorLike | null | undefined
): boolean {
  return classifySupabaseError(error) === "missing_schema";
}

function mapTableQueryError(
  user: User,
  table: string,
  error: SupabaseErrorLike
): InstituteContextResult {
  const category = classifySupabaseError(error);
  const errorCode = error.code ?? undefined;

  if (category === "missing_schema") {
    return { status: "schema_not_ready", user, errorCode };
  }

  if (category === "permission_denied") {
    return { status: "permission_denied", user, errorCode, table };
  }

  return {
    status: "database_error",
    user,
    errorCode,
    message: `Database error while reading ${table}.`,
  };
}

/**
 * Reads the authenticated user directly from Supabase Auth on the server.
 * Always uses `getUser()` (server-verified JWT) rather than `getSession()`.
 */
export async function getAuthenticatedUser(): Promise<User | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return user;
}

/**
 * Enforces an authenticated session inside Server Components and Server Actions.
 */
export async function requireAuthenticatedUser(
  nextPath?: string
): Promise<User> {
  const user = await getAuthenticatedUser();

  if (!user) {
    const target = nextPath
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : "/login";
    redirect(target);
  }

  return user;
}

/**
 * Loads the authenticated user's active institute membership and subscription.
 * Never trusts an institute ID supplied by the client, and cleanly separates
 * missing schema, permission/RLS denial, missing membership, and DB errors.
 */
export async function getCurrentInstituteContext(): Promise<InstituteContextResult> {
  const user = await getAuthenticatedUser();

  if (!user) {
    return { status: "unauthenticated" };
  }

  const supabase = await createSupabaseServerClient();

  const { data: membership, error: memberError } = await supabase
    .from("institute_members")
    .select("*")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (memberError) {
    return mapTableQueryError(user, "institute_members", memberError);
  }

  if (!membership) {
    return { status: "no_institute", user };
  }

  const [
    { data: institute, error: instituteError },
    { data: subscription, error: subscriptionError },
  ] = await Promise.all([
    supabase
      .from("institutes")
      .select("*")
      .eq("id", membership.institute_id)
      .maybeSingle(),
    supabase
      .from("subscriptions")
      .select("*")
      .eq("institute_id", membership.institute_id)
      .maybeSingle(),
  ]);

  if (instituteError) {
    return mapTableQueryError(user, "institutes", instituteError);
  }

  if (!institute) {
    return {
      status: "database_error",
      user,
      message: "Membership references an institute that could not be loaded.",
    };
  }

  if (subscriptionError) {
    const mapped = mapTableQueryError(user, "subscriptions", subscriptionError);
    if (mapped.status === "permission_denied" || mapped.status === "schema_not_ready") {
      return mapped;
    }
  }

  return {
    status: "ready",
    user,
    membership,
    institute,
    subscription: subscription ?? null,
  };
}

/**
 * Enforces both authentication and completed institute onboarding before
 * rendering protected `(dashboard)` routes.
 */
export async function requireInstituteContext() {
  const context = await getCurrentInstituteContext();

  if (context.status === "unauthenticated") {
    redirect("/login");
  }

  if (context.status === "schema_not_ready") {
    redirect("/onboarding?setup=pending");
  }

  if (context.status === "permission_denied") {
    redirect("/onboarding?setup=permissions");
  }

  if (context.status === "no_institute") {
    redirect("/onboarding");
  }

  if (context.status === "database_error") {
    throw new Error(
      context.errorCode
        ? `${context.message} (code: ${context.errorCode})`
        : context.message
    );
  }

  return context;
}
