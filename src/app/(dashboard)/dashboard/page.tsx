import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Building2, CheckCircle2, Globe2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SUBSCRIPTION_PLANS } from "@/config/plans";
import { requireInstituteContext } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Dashboard",
};

async function DashboardContent() {
  await connection();

  const { institute, membership, subscription } =
    await requireInstituteContext();

  const plan =
    SUBSCRIPTION_PLANS.find((p) => p.id === (subscription?.plan_id ?? "free")) ??
    SUBSCRIPTION_PLANS[0];

  const studentLimitText =
    subscription?.student_limit !== null &&
    subscription?.student_limit !== undefined
      ? `${subscription.student_limit} students`
      : "Custom limit";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Welcome, {institute.owner_name}
          </h2>
          <p className="text-sm text-muted-foreground">
            Your tuition centre workspace for{" "}
            <span className="font-medium text-foreground">
              {institute.name}
            </span>{" "}
            is active and isolated.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="capitalize">
            Role: {membership.role}
          </Badge>
          <Badge variant="outline">
            {plan.name} Plan ({studentLimitText})
          </Badge>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="border-border/90">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2 text-primary">
              <Building2 className="size-4" />
              <CardTitle className="text-sm font-semibold">
                Institute Profile
              </CardTitle>
            </div>
            <CardDescription>{institute.city}, {institute.state}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">{institute.address}</p>
            <p>{institute.phone}</p>
            <p>{institute.email}</p>
          </CardContent>
        </Card>

        <Card className="border-border/90">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2 text-primary">
              <Globe2 className="size-4" />
              <CardTitle className="text-sm font-semibold">
                Regional &amp; Fee Defaults
              </CardTitle>
            </div>
            <CardDescription>Configured during onboarding</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Language</span>
              <span className="font-medium">
                {institute.preferred_language === "ta"
                  ? "தமிழ் (Tamil)"
                  : "English"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Currency</span>
              <span className="font-mono font-medium">
                {institute.currency} (₹)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Collection cycle</span>
              <span className="font-medium capitalize">
                {institute.fee_collection_cycle}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Timezone</span>
              <span className="font-mono font-medium">{institute.timezone}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/90 sm:col-span-2 lg:col-span-1">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2 text-primary">
              <ShieldCheck className="size-4" />
              <CardTitle className="text-sm font-semibold">
                Milestone Status
              </CardTitle>
            </div>
            <CardDescription>Authentication &amp; Onboarding Ready</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 text-foreground">
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              Authenticated session &amp; owner membership verified
            </p>
            <p>
              Core student, batch, fee, payment, and receipt modules will appear
              here as Milestones 3–7 are completed.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="py-10 text-sm text-muted-foreground">
          Loading institute details...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
