import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "@/lib/env";
import { sanitizeRedirectPath } from "@/lib/validations/auth";
import type { Database } from "@/types/database";

function getSafeRedirectOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";

  if (
    process.env.VERCEL &&
    forwardedHost &&
    /^[a-zA-Z0-9.-]+(:\d+)?$/.test(forwardedHost)
  ) {
    return `${forwardedProto}://${forwardedHost}`;
  }

  const host = request.headers.get("host");
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    return `${request.nextUrl.protocol}//${host}`;
  }

  return request.nextUrl.origin;
}

function classifyAuthCallbackError(params: {
  errorCode?: string | null;
  errorMessage?: string | null;
}): "link_expired" | "pkce_verifier_missing" | "auth_callback_failed" {
  const code = (params.errorCode ?? "").toLowerCase();
  const message = (params.errorMessage ?? "").toLowerCase();

  if (
    code.includes("otp_expired") ||
    message.includes("expired") ||
    message.includes("otp_expired")
  ) {
    return "link_expired";
  }

  if (
    message.includes("code verifier") ||
    message.includes("code_verifier") ||
    code.includes("flow_state")
  ) {
    return "pkce_verifier_missing";
  }

  return "auth_callback_failed";
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = getSafeRedirectOrigin(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const providerError = searchParams.get("error");
  const providerErrorCode = searchParams.get("error_code");
  const providerErrorDesc = searchParams.get("error_description");
  const nextPath = sanitizeRedirectPath(
    searchParams.get("next"),
    "/dashboard"
  );

  if (providerError || providerErrorCode) {
    const errorKey = classifyAuthCallbackError({
      errorCode: providerErrorCode ?? providerError,
      errorMessage: providerErrorDesc,
    });
    const targetPath =
      errorKey === "link_expired" && nextPath === "/reset-password"
        ? "/forgot-password?error=link_expired"
        : `/login?error=${errorKey}`;
    return NextResponse.redirect(`${origin}${targetPath}`);
  }

  const { url, anonKey } = getSupabasePublicConfig();
  const cookiesToApply: Array<{
    name: string;
    value: string;
    options?: Parameters<NextResponse["cookies"]["set"]>[2];
  }> = [];

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookies) {
        cookies.forEach((cookie) => {
          cookiesToApply.push(cookie);
        });
      },
    },
  });

  const redirectWithCookies = (path: string) => {
    const response = NextResponse.redirect(`${origin}${path}`);
    cookiesToApply.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    return response;
  };

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return redirectWithCookies(nextPath);
    }

    const errorKey = classifyAuthCallbackError({
      errorCode: error.code,
      errorMessage: error.message,
    });
    const targetPath =
      errorKey === "link_expired" && nextPath === "/reset-password"
        ? "/forgot-password?error=link_expired"
        : `/login?error=${errorKey}`;
    return redirectWithCookies(targetPath);
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      return redirectWithCookies(nextPath);
    }

    const errorKey = classifyAuthCallbackError({
      errorCode: error.code,
      errorMessage: error.message,
    });
    const targetPath =
      errorKey === "link_expired" && nextPath === "/reset-password"
        ? "/forgot-password?error=link_expired"
        : `/login?error=${errorKey}`;
    return redirectWithCookies(targetPath);
  }

  return redirectWithCookies("/login?error=auth_callback_failed");
}
