import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/auth-forms";
import { Card, CardContent } from "@/components/ui/card";
import { sanitizeRedirectPath } from "@/lib/validations/auth";

export const metadata: Metadata = {
  title: "Sign In",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; loggedOut?: string }>;
}) {
  const params = await searchParams;
  const safeNext = params.next
    ? sanitizeRedirectPath(params.next, "/dashboard")
    : undefined;
  const bannerError =
    params.error === "link_expired"
      ? "That verification or reset link has expired. Please request a fresh link or sign in to resend verification."
      : params.error === "pkce_verifier_missing"
        ? "Please open the confirmation link in the same browser where you registered, or try signing in with your email and password."
        : params.error === "auth_callback_failed"
          ? "The verification or reset link could not be validated or has expired. Please try again."
          : undefined;

  return (
    <LoginForm
      nextPath={safeNext}
      bannerError={bannerError}
      loggedOut={params.loggedOut === "1"}
    />
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; loggedOut?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <Card className="border-border/90 shadow-sm">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading sign-in form...
          </CardContent>
        </Card>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
