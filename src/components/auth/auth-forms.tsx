"use client";

import * as React from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
} from "lucide-react";
import { useForm } from "react-hook-form";
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resendVerificationAction,
  resetPasswordAction,
} from "@/app/actions/auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from "@/lib/validations/auth";
import { cn } from "@/lib/utils";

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

export function LoginForm({
  nextPath,
  bannerError,
  loggedOut,
}: {
  nextPath?: string;
  bannerError?: string;
  loggedOut?: boolean;
}) {
  const [serverError, setServerError] = React.useState<string | null>(
    bannerError ?? null
  );
  const [showPassword, setShowPassword] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    try {
      const result = await loginAction(values, nextPath);
      if (result && !result.ok) {
        setServerError(result.message);
      }
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setServerError(
        "Could not complete sign in right now. Please refresh and try again."
      );
    }
  }

  return (
    <Card className="border-border/90 shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-xl font-semibold">
          Sign in to FeeTrack
        </CardTitle>
        <CardDescription>
          Access your tuition centre ledger, students, and receipts.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {loggedOut && (
          <Alert>
            <CheckCircle2 className="size-4 text-primary" />
            <AlertTitle>Signed out</AlertTitle>
            <AlertDescription>
              You have been safely signed out of your FeeTrack session.
            </AlertDescription>
          </Alert>
        )}

        {serverError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Sign-in issue</AlertTitle>
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email address</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="owner@tuitioncentre.in"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
            <FieldError message={errors.email?.message} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="login-password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-primary hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                className="pr-9"
                aria-invalid={Boolean(errors.password)}
                {...register("password")}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
            <FieldError message={errors.password?.message} />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="justify-center border-t py-4 text-xs text-muted-foreground">
        New tuition centre owner?{" "}
        <Link
          href="/register"
          className="ml-1 font-semibold text-primary hover:underline"
        >
          Create an account
        </Link>
      </CardFooter>
    </Card>
  );
}

export function RegisterForm() {
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = React.useState<string | null>(null);
  const [resendStatus, setResendStatus] = React.useState<string | null>(null);
  const [isResending, setIsResending] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      instituteName: "",
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: RegisterInput) {
    setServerError(null);
    try {
      const result = await registerAction(values);
      if (!result.ok) {
        setServerError(result.message);
        return;
      }

      if (result.requiresEmailConfirmation && result.email) {
        setPendingEmail(result.email);
      }
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setServerError(
        "Could not complete registration right now. Please refresh the page and try again."
      );
    }
  }

  async function handleResend() {
    if (!pendingEmail) return;
    setIsResending(true);
    setResendStatus(null);
    try {
      const result = await resendVerificationAction(pendingEmail);
      setResendStatus(result.message ?? null);
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setResendStatus(
        "Could not resend confirmation email. If you already confirmed your email in another tab, click Go to Sign in below."
      );
    } finally {
      setIsResending(false);
    }
  }

  if (pendingEmail) {
    return (
      <Card className="border-border/90 shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
            <MailCheck className="size-5" />
          </div>
          <CardTitle className="font-heading text-xl font-semibold">
            Confirm your email address
          </CardTitle>
          <CardDescription>
            We sent a confirmation link to{" "}
            <span className="font-medium text-foreground">{pendingEmail}</span>.
            Click that link to verify your account and continue to institute
            onboarding.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {resendStatus && (
            <Alert>
              <CheckCircle2 className="size-4 text-primary" />
              <AlertDescription>{resendStatus}</AlertDescription>
            </Alert>
          )}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleResend}
            disabled={isResending}
          >
            {isResending && <Loader2 className="size-4 animate-spin" />}
            Resend confirmation email
          </Button>
          <Link
            href="/login"
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "w-full"
            )}
          >
            Go to Sign in
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/90 shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-xl font-semibold">
          Create your FeeTrack account
        </CardTitle>
        <CardDescription>
          Register as a centre owner, then set up your tuition institute in one
          minute.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {serverError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Registration failed</AlertTitle>
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="reg-full-name">Owner&apos;s full name</Label>
            <Input
              id="reg-full-name"
              type="text"
              autoComplete="name"
              placeholder="e.g., Meenakshi Sundaram"
              aria-invalid={Boolean(errors.fullName)}
              {...register("fullName")}
            />
            <FieldError message={errors.fullName?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-institute-name">Institute / Tuition name</Label>
            <Input
              id="reg-institute-name"
              type="text"
              placeholder="e.g., Sri Bharathi Tuition Centre"
              aria-invalid={Boolean(errors.instituteName)}
              {...register("instituteName")}
            />
            <FieldError message={errors.instituteName?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email address</Label>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="owner@tuitioncentre.in"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
            <FieldError message={errors.email?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">Password</Label>
            <div className="relative">
              <Input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                className="pr-9"
                aria-invalid={Boolean(errors.password)}
                {...register("password")}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
            <FieldError message={errors.password?.message} />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Creating account..." : "Create account"}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="justify-center border-t py-4 text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/login"
          className="ml-1 font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

export function ForgotPasswordForm({
  bannerError,
}: {
  bannerError?: string;
}) {
  const [serverError, setServerError] = React.useState<string | null>(
    bannerError ?? null
  );
  const [successMessage, setSuccessMessage] = React.useState<string | null>(
    null
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setServerError(null);
    setSuccessMessage(null);
    try {
      const result = await forgotPasswordAction(values);
      if (!result.ok) {
        setServerError(result.message);
        return;
      }
      setSuccessMessage(
        result.message ??
          "If an account exists for that email, a reset link has been sent."
      );
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setServerError(
        "Unable to request a password reset right now. Please try again."
      );
    }
  }

  return (
    <Card className="border-border/90 shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-xl font-semibold">
          Reset your password
        </CardTitle>
        <CardDescription>
          Enter the email registered with your FeeTrack account and we&apos;ll
          send a secure reset link.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {serverError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}

        {successMessage && (
          <Alert>
            <CheckCircle2 className="size-4 text-primary" />
            <AlertTitle>Check your email</AlertTitle>
            <AlertDescription>{successMessage}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="owner@tuitioncentre.in"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
            <FieldError message={errors.email?.message} />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Sending reset link..." : "Send reset link"}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="justify-center border-t py-4 text-xs text-muted-foreground">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="ml-1 font-semibold text-primary hover:underline"
        >
          Back to Sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

export function ResetPasswordForm({
  hasValidSession,
}: {
  hasValidSession: boolean;
}) {
  const [serverError, setServerError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  async function onSubmit(values: ResetPasswordInput) {
    setServerError(null);
    try {
      const result = await resetPasswordAction(values);
      if (result && !result.ok) {
        setServerError(result.message);
      }
    } catch (err) {
      if (isNextRedirectError(err)) throw err;
      setServerError(
        "Could not update your password right now. Please try again."
      );
    }
  }

  if (!hasValidSession) {
    return (
      <Card className="border-border/90 shadow-sm">
        <CardHeader className="space-y-1">
          <CardTitle className="font-heading text-xl font-semibold">
            Reset link required
          </CardTitle>
          <CardDescription>
            Your password recovery session is missing or has expired. Request a
            fresh reset email to continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/forgot-password"
            className={cn(
              buttonVariants({ variant: "default", size: "lg" }),
              "w-full"
            )}
          >
            Request new reset link
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/90 shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-xl font-semibold">
          Choose a new password
        </CardTitle>
        <CardDescription>
          Set a strong password (at least 8 characters) for your FeeTrack
          account.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {serverError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="reset-password">New password</Label>
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              aria-invalid={Boolean(errors.password)}
              {...register("password")}
            />
            <FieldError message={errors.password?.message} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm">Confirm new password</Label>
            <Input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              aria-invalid={Boolean(errors.confirmPassword)}
              {...register("confirmPassword")}
            />
            <FieldError message={errors.confirmPassword?.message} />
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Updating password..." : "Update password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
