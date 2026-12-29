"use client";

import * as React from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  Building2,
  Database,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { completeOnboardingAction } from "@/app/actions/onboarding";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  onboardingSchema,
  type OnboardingFormValues,
} from "@/lib/validations/onboarding";

const INDIAN_STATES = [
  "Tamil Nadu",
  "Andhra Pradesh",
  "Karnataka",
  "Kerala",
  "Maharashtra",
  "Telangana",
  "Delhi",
  "Gujarat",
  "Rajasthan",
  "Uttar Pradesh",
  "West Bengal",
  "Puducherry",
  "Other",
] as const;

export type OnboardingSetupStatus =
  | "ready_for_input"
  | "schema_not_ready"
  | "permission_denied"
  | "database_error";

interface OnboardingFormProps {
  defaultInstituteName: string;
  defaultOwnerName: string;
  defaultEmail: string;
  setupStatus?: OnboardingSetupStatus;
  setupMessage?: string;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-xs font-medium text-destructive">
      {message}
    </p>
  );
}

function isNextRedirectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export function OnboardingForm({
  defaultInstituteName,
  defaultOwnerName,
  defaultEmail,
  setupStatus = "ready_for_input",
  setupMessage,
}: OnboardingFormProps) {
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      instituteName: defaultInstituteName,
      ownerName: defaultOwnerName,
      phone: "",
      email: defaultEmail,
      address: "",
      state: "Tamil Nadu",
      city: "",
      preferredLanguage: "en",
      currency: "INR",
      feeCollectionCycle: "monthly",
      logoUrl: "",
    },
  });

  async function onSubmit(values: OnboardingFormValues) {
    setServerError(null);
    try {
      const result = await completeOnboardingAction(values);
      if (result && !result.ok) {
        setServerError(result.message);
      }
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setServerError(
        "Unable to complete institute setup right now. Please refresh and try again."
      );
    }
  }

  return (
    <div className="space-y-6">
      {setupStatus === "schema_not_ready" && (
        <Alert>
          <Database className="size-4 text-amber-600" />
          <AlertTitle>Database migration required before saving</AlertTitle>
          <AlertDescription className="space-y-1">
            <p>
              Your account is authenticated, but the onboarding tables (
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                profiles
              </code>
              ,{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                institutes
              </code>
              ,{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                institute_members
              </code>
              ,{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                subscriptions
              </code>
              ) are not created in Supabase yet.
            </p>
            <p>
              Run{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                supabase/migrations/202612290001_milestone2_auth_onboarding.sql
              </code>{" "}
              in your Supabase Dashboard → SQL Editor, then submit this form.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {setupStatus === "permission_denied" && (
        <Alert variant="destructive">
          <ShieldAlert className="size-4" />
          <AlertTitle>Database table permissions (GRANTs) needed</AlertTitle>
          <AlertDescription className="space-y-1">
            <p>
              Your Supabase tables exist, but PostgreSQL rejected reading
              membership due to missing table/schema privileges (SQLSTATE
              42501).
            </p>
            <p>
              Run{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                supabase/migrations/202612290002_milestone2_table_grants.sql
              </code>{" "}
              in your Supabase Dashboard → SQL Editor, then refresh this page.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {setupStatus === "database_error" && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Could not verify existing institute</AlertTitle>
          <AlertDescription>
            {setupMessage ??
              "A database error occurred while checking your membership. Please refresh and try again."}
          </AlertDescription>
        </Alert>
      )}

      <Card className="border-border/90 shadow-sm">
        <CardHeader className="space-y-1.5 border-b pb-4">
          <div className="flex items-center gap-2 text-primary">
            <Building2 className="size-4.5" />
            <span className="text-xs font-semibold tracking-wide uppercase">
              Institute Setup
            </span>
          </div>
          <CardTitle className="font-heading text-xl font-semibold">
            Set up your tuition centre
          </CardTitle>
          <CardDescription>
            This creates your institute workspace, assigns you as Owner, and
            starts your Free plan (up to 20 students).
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          {serverError && (
            <Alert variant="destructive" className="mb-5">
              <AlertCircle className="size-4" />
              <AlertTitle>Unable to complete setup</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-5"
            noValidate
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="onb-institute-name">Institute name</Label>
                <Input
                  id="onb-institute-name"
                  placeholder="e.g., Sri Bharathi Tuition Centre"
                  aria-invalid={Boolean(errors.instituteName)}
                  {...register("instituteName")}
                />
                <FieldError message={errors.instituteName?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-owner-name">Owner name</Label>
                <Input
                  id="onb-owner-name"
                  placeholder="e.g., Meenakshi Sundaram"
                  aria-invalid={Boolean(errors.ownerName)}
                  {...register("ownerName")}
                />
                <FieldError message={errors.ownerName?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-phone">Mobile number (WhatsApp)</Label>
                <Input
                  id="onb-phone"
                  type="tel"
                  placeholder="e.g., 9876543210"
                  aria-invalid={Boolean(errors.phone)}
                  {...register("phone")}
                />
                <FieldError message={errors.phone?.message} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="onb-email">Institute contact email</Label>
                <Input
                  id="onb-email"
                  type="email"
                  placeholder="centre@example.in"
                  aria-invalid={Boolean(errors.email)}
                  {...register("email")}
                />
                <FieldError message={errors.email?.message} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="onb-address">Address</Label>
                <Input
                  id="onb-address"
                  placeholder="Door No., Street, Landmark"
                  aria-invalid={Boolean(errors.address)}
                  {...register("address")}
                />
                <FieldError message={errors.address?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-city">City / Town</Label>
                <Input
                  id="onb-city"
                  placeholder="e.g., Chennai"
                  aria-invalid={Boolean(errors.city)}
                  {...register("city")}
                />
                <FieldError message={errors.city?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-state">State</Label>
                <Controller
                  name="state"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(value) => field.onChange(value ?? "")}
                    >
                      <SelectTrigger id="onb-state" className="w-full">
                        <SelectValue placeholder="Select state" />
                      </SelectTrigger>
                      <SelectContent>
                        {INDIAN_STATES.map((stateName) => (
                          <SelectItem key={stateName} value={stateName}>
                            {stateName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError message={errors.state?.message} />
              </div>
            </div>

            <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="onb-language">Preferred language</Label>
                <Controller
                  name="preferredLanguage"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(value) => field.onChange(value ?? "en")}
                    >
                      <SelectTrigger id="onb-language" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="ta">தமிழ் (Tamil)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError message={errors.preferredLanguage?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-currency">Currency</Label>
                <Input
                  id="onb-currency"
                  readOnly
                  className="bg-muted/50 font-mono"
                  {...register("currency")}
                />
                <FieldError message={errors.currency?.message} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="onb-cycle">Fee collection cycle</Label>
                <Controller
                  name="feeCollectionCycle"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(value) =>
                        field.onChange(value ?? "monthly")
                      }
                    >
                      <SelectTrigger id="onb-cycle" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="monthly">Monthly</SelectItem>
                        <SelectItem value="quarterly">Quarterly</SelectItem>
                        <SelectItem value="annual">Annual</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError message={errors.feeCollectionCycle?.message} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="onb-logo">
                Institute logo URL{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Input
                id="onb-logo"
                type="url"
                placeholder="https://example.com/logo.png"
                aria-invalid={Boolean(errors.logoUrl)}
                {...register("logoUrl")}
              />
              <FieldError message={errors.logoUrl?.message} />
            </div>

            <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Timezone defaults to{" "}
                <span className="font-mono">Asia/Kolkata</span>.
              </p>
              <Button type="submit" size="lg" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                {isSubmitting
                  ? "Creating workspace..."
                  : "Complete Setup & Go to Dashboard"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
