import { Suspense } from "react";
import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Forgot Password",
};

async function ForgotPasswordContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const bannerError =
    params.error === "link_expired"
      ? "Your password reset link has expired. Request a new reset email below."
      : undefined;

  return <ForgotPasswordForm bannerError={bannerError} />;
}

export default function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <Card className="border-border/90 shadow-sm">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading reset request form...
          </CardContent>
        </Card>
      }
    >
      <ForgotPasswordContent searchParams={searchParams} />
    </Suspense>
  );
}
