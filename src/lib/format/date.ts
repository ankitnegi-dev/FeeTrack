import type { AppLocale } from "@/types";

const IST_TIMEZONE = "Asia/Kolkata";

export function formatIstDate(
  dateInput: Date | string | number,
  locale: AppLocale = "en"
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date value: ${String(dateInput)}`);
  }

  return new Intl.DateTimeFormat(locale === "ta" ? "ta-IN" : "en-IN", {
    timeZone: IST_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Returns a calendar date formatted as `YYYY-MM-DD` in the `Asia/Kolkata` timezone.
 */
export function getIstDateString(
  dateInput: Date | string | number = new Date()
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date value: ${String(dateInput)}`);
  }

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
