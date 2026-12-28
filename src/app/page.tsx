import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  IndianRupee,
  Layers,
  Lock,
  MessageSquare,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { BilingualReminderPreview } from "@/components/landing/bilingual-reminder-preview";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SUBSCRIPTION_PLANS } from "@/config/plans";
import { siteConfig } from "@/config/site";
import { isSupabaseConfigured } from "@/lib/env";
import { formatInrFromPaise } from "@/lib/format/currency";
import { cn } from "@/lib/utils";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Organize Students & Batches",
    description:
      "Add students with parent WhatsApp numbers, assign them to class batches, and import existing lists via CSV.",
    icon: Users,
  },
  {
    step: "02",
    title: "Generate Monthly Fees",
    description:
      "Create recurring monthly fee records per billing period with duplicate prevention, discounts, and late-fee rules.",
    icon: Layers,
  },
  {
    step: "03",
    title: "Record Partial or Full Payments",
    description:
      "Log Cash, UPI, or Bank Transfer payments using integer paise math so pending balances are always exact.",
    icon: IndianRupee,
  },
  {
    step: "04",
    title: "Issue PDF Receipts & Remind Parents",
    description:
      "Generate sequential FT-YYYY-XXXX PDF receipts and open prefilled English or Tamil WhatsApp reminders in one tap.",
    icon: ReceiptText,
  },
] as const;

const CORE_GUARDS = [
  {
    title: "Integer Paise Accounting",
    description:
      "Every rupee is stored as integer paise in PostgreSQL—zero floating-point rounding drift and auditable reversals.",
    icon: IndianRupee,
  },
  {
    title: "Strict Tenant Isolation",
    description:
      "Every tuition centre is isolated by institute_id and Supabase Row Level Security with server-side membership checks.",
    icon: Lock,
  },
  {
    title: "English & தமிழ் Ready",
    description:
      "Designed for Tamil Nadu and Indian tuition centres with Unicode Tamil reminder templates and Asia/Kolkata dates.",
    icon: MessageSquare,
  },
  {
    title: "Mobile-First for Owners",
    description:
      "Check pending dues, record a UPI payment, and share a receipt directly from your phone between classes.",
    icon: Smartphone,
  },
  {
    title: "No School ERP Bloat",
    description:
      "No bus tracking, library, hostel, or timetable clutter. Built specifically for 30–150 student coaching centres.",
    icon: ShieldCheck,
  },
  {
    title: "Replaces Excel & Notebooks",
    description:
      "Stop digging through WhatsApp screenshots and paper registers to answer who paid and how much is still pending.",
    icon: FileSpreadsheet,
  },
] as const;

const FAQS = [
  {
    question: "Who is FeeTrack built for?",
    answer:
      "Independent tuition teachers, small tuition centres, and coaching institutes in India (typically 30–150 students) who currently track fees in Excel, paper registers, or WhatsApp chats.",
  },
  {
    question: "Does FeeTrack support partial payments?",
    answer:
      "Yes. If a student's monthly fee is ₹1,000 and they pay ₹400 first and ₹300 later, FeeTrack tracks each payment separately, updates the remaining ₹300 balance atomically, and marks the fee as Partially Paid until settled.",
  },
  {
    question: "How do WhatsApp reminders work?",
    answer:
      "FeeTrack prepares properly encoded English or Tamil messages using official WhatsApp click-to-chat links so you can review and send them directly from your phone—without needing expensive WhatsApp Business API setup on Day 1.",
  },
  {
    question: "What is included in Milestone 1 right now?",
    answer:
      "Milestone 1 establishes the Next.js 16 + TypeScript + Tailwind CSS v4 + shadcn/ui foundation, Supabase SSR client helpers, INR/IST utilities, reusable workspace shell, health API, and this public landing page. Authentication and database migrations follow in Milestones 2 and 3.",
  },
] as const;

export default function HomePage() {
  const supabaseConfigured = isSupabaseConfigured();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader supabaseConfigured={supabaseConfigured} />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-border/70 bg-card/50">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="space-y-6 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="px-2.5 py-1">
                  Built for Indian Tuition Centres · INR (₹)
                </Badge>
                <Badge variant="outline" className="px-2.5 py-1 font-mono text-[11px]">
                  Milestone 1 Foundation
                </Badge>
              </div>

              <div className="space-y-4">
                <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-[2.65rem] lg:leading-[1.14]">
                  {siteConfig.tagline}
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                  {siteConfig.valueProposition}
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="#workflow"
                  className={cn(
                    buttonVariants({ variant: "default", size: "lg" }),
                    "h-10 px-5"
                  )}
                >
                  See the 4-Step Workflow
                  <ArrowRight className="size-4" />
                </Link>
                <Link
                  href="#pricing"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "h-10 px-5"
                  )}
                >
                  View Proposed Plans
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
                <div className="rounded-lg border border-border/80 bg-background px-3 py-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Accounting
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground">
                    Integer Paise
                  </p>
                </div>
                <div className="rounded-lg border border-border/80 bg-background px-3 py-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Languages
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground">
                    English &amp; தமிழ்
                  </p>
                </div>
                <div className="col-span-2 rounded-lg border border-border/80 bg-background px-3 py-2.5 sm:col-span-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Target Size
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground">
                    30–150 Students
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <BilingualReminderPreview />
            </div>
          </div>
        </section>

        {/* Core Workflow Section */}
        <section id="workflow" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
          <div className="max-w-2xl space-y-2">
            <Badge variant="outline">Focused MVP Workflow</Badge>
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              From student list to receipt in four simple steps
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              No complex ERP training required. Every workflow is structured
              around how small tuition centres actually collect monthly fees.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.step} className="border-border/90 bg-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                        <Icon className="size-4.5" />
                      </span>
                      <span className="font-mono text-xs font-semibold text-muted-foreground">
                        {item.step}
                      </span>
                    </div>
                    <CardTitle className="pt-3 text-base font-semibold">
                      {item.title}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Financial Accuracy & Focused Scope */}
        <section
          id="features"
          className="border-y border-border/70 bg-muted/30"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
            <div className="max-w-2xl space-y-2">
              <Badge variant="outline">Engineering &amp; Product Principles</Badge>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Financial reliability first, zero unnecessary bloat
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Built with real PostgreSQL tenant isolation, auditable payment
                history, and mobile-friendly layouts for busy institute owners.
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CORE_GUARDS.map((feature) => {
                const Icon = feature.icon;
                return (
                  <Card key={feature.title} className="border-border/90 bg-card">
                    <CardHeader className="pb-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 items-center justify-center rounded-md border border-border bg-background text-primary">
                          <Icon className="size-4" />
                        </span>
                        <CardTitle className="text-base font-semibold">
                          {feature.title}
                        </CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {feature.description}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Proposed Pricing Plans */}
        <section id="pricing" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl space-y-2">
              <Badge variant="outline">Proposed MVP Plans</Badge>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Simple plans scaled by student capacity
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Initial proposed tiers configured in{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  src/config/plans.ts
                </code>{" "}
                for owner validation before payment gateway billing.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SUBSCRIPTION_PLANS.map((plan) => (
              <Card
                key={plan.id}
                className={cn(
                  "flex flex-col border-border/90 bg-card",
                  plan.id === "starter" && "border-primary/50 ring-1 ring-primary/20"
                )}
              >
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base font-semibold">
                      {plan.name}
                    </CardTitle>
                    {plan.badge && (
                      <Badge variant="default" className="text-[11px]">
                        {plan.badge}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono text-2xl font-bold text-foreground">
                      {plan.monthlyPricePaise === null
                        ? "Custom"
                        : formatInrFromPaise(plan.monthlyPricePaise)}
                    </span>
                    {plan.monthlyPricePaise !== null && (
                      <span className="text-xs text-muted-foreground">
                        / month
                      </span>
                    )}
                  </div>
                  <CardDescription className="text-xs leading-relaxed">
                    {plan.summary}
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex-1 space-y-2.5 border-t pt-4">
                  <p className="font-mono text-xs font-medium text-foreground">
                    {plan.studentLimit !== null
                      ? `Limit: ${plan.studentLimit} students`
                      : "Limit: Higher / Custom"}
                  </p>
                  <ul className="space-y-2">
                    {plan.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"
                      >
                        <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* FAQ & Environment Foundation Status */}
        <section
          id="faq"
          className="border-t border-border/70 bg-muted/25"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-4">
                <Badge variant="outline">FAQ &amp; Build Status</Badge>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                  Common questions
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Developing FeeTrack step-by-step from Milestone 1 through a
                  verified multi-tenant launch.
                </p>
                <div className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <CheckCircle2
                      className={cn(
                        "size-4",
                        supabaseConfigured
                          ? "text-emerald-600"
                          : "text-amber-600"
                      )}
                    />
                    <span>
                      Supabase env:{" "}
                      {supabaseConfigured
                        ? "Configured"
                        : "Pending .env.local setup"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    Copy{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      .env.example
                    </code>{" "}
                    to{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      .env.local
                    </code>{" "}
                    with your Supabase URL and anon key before Milestone 2.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
                {FAQS.map((item) => (
                  <Card key={item.question} className="border-border/90 bg-card">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-semibold">
                        {item.question}
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {item.answer}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
