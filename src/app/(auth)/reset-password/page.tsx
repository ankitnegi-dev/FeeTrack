import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { Card, CardContent } from "@/components/ui/card";
import { getAuthenticatedUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Reset Password",
};

async function ResetPasswordGate() {
  await connection();
  const user = await getAuthenticatedUser();
  return <ResetPasswordForm hasValidSession={Boolean(user)} />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <Card className="border-border/90 shadow-sm">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Verifying recovery session...
          </CardContent>
        </Card>
      }
    >
      <ResetPasswordGate />
    </Suspense>
  );
}
