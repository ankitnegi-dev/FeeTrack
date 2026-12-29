"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAppUrl } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from "@/lib/validations/auth";

export type AuthActionResult =
  | {
      ok: true;
      redirectTo?: string;
      requiresEmailConfirmation?: boolean;
      email?: string;
      message?: string;
    }
  | {
      ok: false;
      message: string;
    };

function buildCallbackUrl(nextPath: string): string {
  const url = new URL("/auth/callback", getAppUrl());
  url.searchParams.set("next", nextPath);
  return url.toString();
}

export async function loginAction(
  input: LoginInput,
  nextPath?: string | null
): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Please check your credentials.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      if (error.message.toLowerCase().includes("email not confirmed")) {
        return {
          ok: false,
          message:
            "Please verify your email address using the confirmation link sent to your inbox before signing in.",
        };
      }

      return {
        ok: false,
        message: "Invalid email address or password.",
      };
    }
  } catch {
    return {
      ok: false,
      message: "Unable to reach authentication service. Please try again.",
    };
  }

  const safeNext = sanitizeRedirectPath(nextPath, "/dashboard");
  revalidatePath("/", "layout");
  redirect(safeNext);
}

export async function registerAction(
  input: RegisterInput
): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Please verify all required fields.",
    };
  }

  let hasSession = false;

  try {
    const supabase = await createSupabaseServerClient();

    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: buildCallbackUrl("/onboarding"),
        data: {
          full_name: parsed.data.fullName,
          pending_institute_name: parsed.data.instituteName,
        },
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("already registered")) {
        return {
          ok: false,
          message:
            "An account with this email already exists. Try signing in instead.",
        };
      }
      if (msg.includes("rate limit") || error.status === 429) {
        return {
          ok: false,
          message:
            "Too many confirmation emails requested. Please wait a minute and try again.",
        };
      }

      return {
        ok: false,
        message: "Unable to create your account right now. Please try again.",
      };
    }

    // Supabase returns an empty identities array when email confirmation is enabled
    // and the email is already registered (anti-enumeration behavior).
    if (data.user?.identities && data.user.identities.length === 0) {
      return {
        ok: false,
        message:
          "An account with this email already exists. Please sign in or reset your password.",
      };
    }

    hasSession = Boolean(data.session);
  } catch {
    return {
      ok: false,
      message: "Unable to reach authentication service. Please try again.",
    };
  }

  if (hasSession) {
    revalidatePath("/", "layout");
    redirect("/onboarding");
  }

  return {
    ok: true,
    requiresEmailConfirmation: true,
    email: parsed.data.email,
    message:
      "Account created. Please check your inbox and click the confirmation link to continue to institute onboarding.",
  };
}

export async function resendVerificationAction(
  email: string
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) {
    return {
      ok: false,
      message: "Enter a valid email address first.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();

    const { error } = await supabase.auth.resend({
      type: "signup",
      email: parsed.data.email,
      options: {
        emailRedirectTo: buildCallbackUrl("/onboarding"),
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("rate limit") || msg.includes("security purposes") || error.status === 429) {
        return {
          ok: false,
          message:
            "Please wait about 60 seconds before requesting another confirmation email.",
        };
      }
      return {
        ok: false,
        message:
          "Could not resend the confirmation email right now. Please try again shortly.",
      };
    }

    return {
      ok: true,
      message:
        "Confirmation email resent. Please check your inbox and spam folder.",
    };
  } catch {
    return {
      ok: false,
      message: "Unable to reach authentication service. Please try again.",
    };
  }
}

export async function forgotPasswordAction(
  input: ForgotPasswordInput
): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: buildCallbackUrl("/reset-password"),
    });
  } catch {
    return {
      ok: false,
      message: "Unable to send reset instructions right now. Please try again.",
    };
  }

  // Uniform response prevents email enumeration.
  return {
    ok: true,
    message:
      "If an account exists for that email address, a password reset link has been sent.",
  };
}

export async function resetPasswordAction(
  input: ResetPasswordInput
): Promise<AuthActionResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Please check your new password.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        ok: false,
        message:
          "Your password reset link is invalid or expired. Please request a new reset email.",
      };
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error) {
      return {
        ok: false,
        message:
          error.message || "Unable to update your password. Please try again.",
      };
    }
  } catch {
    return {
      ok: false,
      message: "Unable to update your password right now. Please try again.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function signOutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login?loggedOut=1");
}
