import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig, isSupabaseConfigured } from "@/lib/env";
import { sanitizeRedirectPath } from "@/lib/validations/auth";
import type { Database } from "@/types/database";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/students",
  "/batches",
  "/fees",
  "/payments",
  "/receipts",
  "/reminders",
  "/reports",
  "/settings",
  "/billing",
] as const;

const GUEST_ONLY_AUTH_ROUTES = [
  "/login",
  "/register",
  "/forgot-password",
] as const;

function matchesRoutePrefix(pathname: string, prefixes: readonly string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function createRedirectWithCookies(
  targetUrl: URL,
  sourceResponse: NextResponse
): NextResponse {
  const redirectResponse = NextResponse.redirect(targetUrl);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

/**
 * Refreshes the Supabase auth session on incoming requests inside `src/proxy.ts`
 * and enforces coarse route-level redirects at the network boundary.
 *
 * All protected Server Components and Server Actions also validate auth and
 * institute membership independently via `src/lib/auth/session.ts`.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  if (!isSupabaseConfigured()) {
    return supabaseResponse;
  }

  const { url, anonKey } = getSupabasePublicConfig();

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );

        supabaseResponse = NextResponse.next({
          request,
        });

        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  const isProtectedRoute = matchesRoutePrefix(pathname, PROTECTED_PREFIXES);
  const isGuestAuthRoute = matchesRoutePrefix(pathname, GUEST_ONLY_AUTH_ROUTES);
  const isPageNavigation =
    (request.method === "GET" || request.method === "HEAD") &&
    !request.headers.has("next-action");

  if (!user && isProtectedRoute) {
    if (!isPageNavigation) {
      return supabaseResponse;
    }

    const loginUrl = new URL("/login", request.url);
    const requestedPath = sanitizeRedirectPath(
      `${pathname}${search}`,
      "/dashboard"
    );
    loginUrl.searchParams.set("next", requestedPath);
    return createRedirectWithCookies(loginUrl, supabaseResponse);
  }

  // Never intercept POST / Server Action requests on auth pages (e.g. resend confirmation),
  // otherwise fetchServerAction follows a 307 to HTML and throws "unexpected response".
  if (user && isGuestAuthRoute && isPageNavigation) {
    const nextParam = sanitizeRedirectPath(
      request.nextUrl.searchParams.get("next"),
      "/dashboard"
    );
    const destination = new URL(nextParam, request.url);
    return createRedirectWithCookies(destination, supabaseResponse);
  }

  return supabaseResponse;
}
