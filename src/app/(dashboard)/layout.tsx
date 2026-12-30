import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AlertCircle, LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { AppShell } from "@/components/layout/app-shell";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { SUBSCRIPTION_PLANS } from "@/config/plans";
import { getCurrentInstituteContext } from "@/lib/auth/session";

async function DashboardShellGate({
  children,
}: {
  children: React.ReactNode;
}) {
  // Prevent Next.js 16 partial-prefetch prerendering from hitting Date.now() inside Supabase SSR
  await connection();

  const context = await getCurrentInstituteContext();

  if (context.status === "unauthenticated") {
    redirect("/login?next=/dashboard");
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
        <main className="mx-auto flex w-full max-w-xl flex-1 items-center px-4 py-12">
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Unable to load your institute workspace</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{context.message}</p>
              <Link
                href="/dashboard"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Try again
              </Link>
            </AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  const { user, institute, membership, subscription } = context;
  const planId = subscription?.plan_id ?? "free";
  const planName =
    SUBSCRIPTION_PLANS.find((p) => p.id === planId)?.name ?? "Free";

  return (
    <AppShell
      instituteName={institute.name}
      userName={institute.owner_name}
      userEmail={user.email ?? institute.email}
      userRole={membership.role}
      planName={planName}
    >
      {children}
    </AppShell>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
          Loading workspace...
        </div>
      }
    >
      <DashboardShellGate>{children}</DashboardShellGate>
    </Suspense>
  );
}
