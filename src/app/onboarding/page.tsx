import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/layout/brand-logo";
import {
  OnboardingForm,
  type OnboardingSetupStatus,
} from "@/components/onboarding/onboarding-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentInstituteContext } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Institute Onboarding",
};

async function OnboardingGate({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  // Wait for an incoming request before Supabase SSR reads cookies / Date.now()
  await connection();

  const [context, params] = await Promise.all([
    getCurrentInstituteContext(),
    searchParams,
  ]);

  if (context.status === "unauthenticated") {
    redirect("/login?next=/onboarding");
  }

  if (context.status === "ready") {
    redirect("/dashboard");
  }

  const user = context.user;
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const defaultOwnerName =
    typeof metadata.full_name === "string" ? metadata.full_name : "";
  const defaultInstituteName =
    typeof metadata.pending_institute_name === "string"
      ? metadata.pending_institute_name
      : "";

  let setupStatus: OnboardingSetupStatus = "ready_for_input";
  let setupMessage: string | undefined;

  if (context.status === "schema_not_ready" || params.setup === "pending") {
    setupStatus = "schema_not_ready";
  } else if (
    context.status === "permission_denied" ||
    params.setup === "permissions"
  ) {
    setupStatus = "permission_denied";
  } else if (context.status === "database_error") {
    setupStatus = "database_error";
    setupMessage = context.message;
  }

  return (
    <OnboardingForm
      defaultInstituteName={defaultInstituteName}
      defaultOwnerName={defaultOwnerName}
      defaultEmail={user.email ?? ""}
      setupStatus={setupStatus}
      setupMessage={setupMessage}
    />
  );
}

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border/80 bg-card/60">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <BrandLogo href="/" />
          <form action={signOutAction}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut className="size-4" />
              Sign out
            </Button>
          </form>
        </div>
      </header>

      <main className="flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-2xl">
          <Suspense
            fallback={
              <Card className="border-border/90 shadow-sm">
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  Loading your onboarding profile...
                </CardContent>
              </Card>
            }
          >
            <OnboardingGate searchParams={searchParams} />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
