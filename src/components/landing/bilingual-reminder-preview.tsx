"use client";

import * as React from "react";
import { CheckCircle2, FileText, MessageSquare, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatInrFromPaise } from "@/lib/format/currency";
import { cn } from "@/lib/utils";
import type { AppLocale } from "@/types";

interface SampleScenario {
  id: string;
  labelEn: string;
  labelTa: string;
  studentName: string;
  parentName: string;
  batchName: string;
  instituteName: string;
  totalFeePaise: number;
  paidPaise: number;
  dueDateLabelEn: string;
  dueDateLabelTa: string;
  receiptNumber: string;
  statusLabelEn: string;
  statusLabelTa: string;
}

const PREVIEW_SCENARIOS: readonly SampleScenario[] = [
  {
    id: "partial",
    labelEn: "Partial Payment",
    labelTa: "பகுதி கட்டணம்",
    studentName: "Karthik Subramanian",
    parentName: "Subramanian R.",
    batchName: "Class 10 Maths · Evening",
    instituteName: "Sri Bharathi Tuition Centre",
    totalFeePaise: 150000,
    paidPaise: 100000,
    dueDateLabelEn: "05 Jan 2027",
    dueDateLabelTa: "05 ஜனவரி 2027",
    receiptNumber: "FT-2026-0142",
    statusLabelEn: "Partially Paid",
    statusLabelTa: "பகுதி செலுத்தப்பட்டது",
  },
  {
    id: "overdue",
    labelEn: "Overdue Reminder",
    labelTa: "நிலுவை நினைவூட்டல்",
    studentName: "Divya Krishnan",
    parentName: "Krishnan M.",
    batchName: "Class 12 Physics · Morning",
    instituteName: "Sri Bharathi Tuition Centre",
    totalFeePaise: 200000,
    paidPaise: 0,
    dueDateLabelEn: "25 Dec 2026",
    dueDateLabelTa: "25 டிசம்பர் 2026",
    receiptNumber: "Pending Receipt",
    statusLabelEn: "Overdue",
    statusLabelTa: "தாமதமானது",
  },
] as const;

export function BilingualReminderPreview() {
  const [locale, setLocale] = React.useState<AppLocale>("en");
  const [scenarioIndex, setScenarioIndex] = React.useState(0);

  const scenario = PREVIEW_SCENARIOS[scenarioIndex];
  const outstandingPaise = scenario.totalFeePaise - scenario.paidPaise;
  const formattedOutstanding = formatInrFromPaise(outstandingPaise);

  const messagePreview =
    locale === "en"
      ? `Hello ${scenario.parentName},\n\nThis is a friendly reminder that the balance fee of ${formattedOutstanding} for ${scenario.studentName} (${scenario.batchName}) is due on ${scenario.dueDateLabelEn}.\n\nPlease contact us if you have already completed the payment.\n\nThank you,\n${scenario.instituteName}`
      : `வணக்கம் ${scenario.parentName},\n\n${scenario.studentName} (${scenario.batchName}) அவர்களின் ${formattedOutstanding} கட்டணம் ${scenario.dueDateLabelTa} அன்று செலுத்த வேண்டியுள்ளது.\n\nஏற்கனவே பணம் செலுத்தியிருந்தால், இந்தச் செய்தியைப் பொருட்படுத்த வேண்டாம்.\n\nநன்றி,\n${scenario.instituteName}`;

  return (
    <Card className="border-border/90 bg-card shadow-sm">
      <CardHeader className="gap-3 border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="font-mono text-[11px]">
              Sample Ledger Preview
            </Badge>
            <span className="text-xs text-muted-foreground">
              Demo values only
            </span>
          </div>
          <div
            role="group"
            aria-label="Preview language"
            className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5"
          >
            <Button
              type="button"
              size="xs"
              variant={locale === "en" ? "default" : "ghost"}
              onClick={() => setLocale("en")}
            >
              English
            </Button>
            <Button
              type="button"
              size="xs"
              variant={locale === "ta" ? "default" : "ghost"}
              onClick={() => setLocale("ta")}
            >
              தமிழ்
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base font-semibold">
            {scenario.studentName}
          </CardTitle>
          <div className="flex gap-1.5">
            {PREVIEW_SCENARIOS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScenarioIndex(idx)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                  idx === scenarioIndex
                    ? "border-primary/40 bg-accent text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {locale === "en" ? item.labelEn : item.labelTa}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-border/80 bg-muted/35 p-3">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              {locale === "en" ? "Total Fee" : "மொத்த கட்டணம்"}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-foreground">
              {formatInrFromPaise(scenario.totalFeePaise)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              {locale === "en" ? "Paid" : "செலுத்தியது"}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {formatInrFromPaise(scenario.paidPaise)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">
              {locale === "en" ? "Outstanding" : "நிலுவை"}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-amber-700 dark:text-amber-400">
              {formattedOutstanding}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <FileText className="size-3.5 text-primary" />
            <span className="font-mono">{scenario.receiptNumber}</span>
          </div>
          <Badge
            variant="outline"
            className={cn(
              scenario.id === "overdue"
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            )}
          >
            {locale === "en" ? scenario.statusLabelEn : scenario.statusLabelTa}
          </Badge>
        </div>

        <Separator />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
              <MessageSquare className="size-3.5 text-primary" />
              {locale === "en"
                ? "WhatsApp Click-to-Chat Preview"
                : "வாட்ஸ்அப் நினைவூட்டல் மாதிரி"}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3.5 text-primary" />
              Paise-accurate
            </span>
          </div>
          <pre className="whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-3 font-sans text-xs leading-relaxed text-foreground/90">
            {messagePreview}
          </pre>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
            Opens WhatsApp with UTF-8 encoded English or Tamil message; owner
            reviews and sends manually.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
