import { describe, expect, it } from "vitest";
import { formatIstDate, getIstDateString } from "@/lib/format/date";

describe("Asia/Kolkata date utilities", () => {
  it("converts UTC boundary instants to exact IST YYYY-MM-DD strings", () => {
    // 2026-12-30 19:00 UTC === 2026-12-31 00:30 IST
    const utcEvening = new Date("2026-12-30T19:00:00.000Z");
    expect(getIstDateString(utcEvening)).toBe("2026-12-31");
    expect(() => getIstDateString("not-a-date")).toThrow();
  });

  it("formats IST dates cleanly for English and Tamil locales", () => {
    const dt = new Date("2026-12-30T19:00:00.000Z");
    expect(formatIstDate(dt, "en")).toContain("2026");
    expect(formatIstDate(dt, "ta")).toContain("2026");
  });
});
