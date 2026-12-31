import { describe, expect, it } from "vitest";
import {
  createStudentSchema,
  csvStudentRowFieldSchema,
  updateStudentSchema,
} from "@/lib/validations/students";

describe("student validation schemas", () => {
  it("validates and normalizes a valid student payload", () => {
    const result = createStudentSchema.safeParse({
      studentCode: "stu-01",
      fullName: "Arjun Karthik",
      parentName: "Karthik Raja",
      parentPhone: "9876543210",
      parentEmail: "Parent@Example.IN ",
      monthlyFeePaise: 150000,
      status: "active",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.studentCode).toBe("STU-01");
      expect(result.data.parentPhone).toBe("+919876543210");
      expect(result.data.parentEmail).toBe("parent@example.in");
      expect(result.data.monthlyFeePaise).toBe(150000);
    }
  });

  it("rejects negative or floating-point paise amounts", () => {
    const negative = createStudentSchema.safeParse({
      fullName: "Arjun Karthik",
      parentName: "Karthik Raja",
      parentPhone: "9876543210",
      monthlyFeePaise: -100,
    });
    expect(negative.success).toBe(false);

    const decimal = createStudentSchema.safeParse({
      fullName: "Arjun Karthik",
      parentName: "Karthik Raja",
      parentPhone: "9876543210",
      monthlyFeePaise: 150.5,
    });
    expect(decimal.success).toBe(false);
  });

  it("rejects empty update payloads, preserves omitted fields, and validates status transitions", () => {
    expect(updateStudentSchema.safeParse({}).success).toBe(false);

    const partial = updateStudentSchema.parse({ fullName: "Arjun Updated" });
    expect(partial.fullName).toBe("Arjun Updated");
    expect(partial.parentEmail).toBeUndefined();
    expect(partial.address).toBeUndefined();

    expect(
      updateStudentSchema.safeParse({ status: "archived" }).success
    ).toBe(true);
  });

  it("accepts 5+ digit student codes without truncation and rejects archived initial status", () => {
    for (const code of ["STU-9998", "STU-9999", "STU-10000", "STU-10001"]) {
      const parsed = createStudentSchema.safeParse({
        studentCode: code,
        fullName: "Boundary Student",
        parentName: "Boundary Parent",
        parentPhone: "9876543210",
        monthlyFeePaise: 100000,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.studentCode).toBe(code);
      }
    }

    const archivedCreate = createStudentSchema.safeParse({
      fullName: "Archived Create",
      parentName: "Parent",
      parentPhone: "9876543210",
      status: "archived",
    });
    expect(archivedCreate.success).toBe(false);
  });

  it("enforces whole-integer paise bounds and defaults cleanly across student create and CSV schemas", () => {
    // 1. Valid integer number & boundary max accepted in createStudentSchema
    expect(
      createStudentSchema.safeParse({
        fullName: "Arjun",
        parentName: "Karthik",
        parentPhone: "9876543210",
        monthlyFeePaise: 100_000_000,
      }).success
    ).toBe(true);

    // 2. Fractional number rejected
    expect(
      createStudentSchema.safeParse({
        fullName: "Arjun",
        parentName: "Karthik",
        parentPhone: "9876543210",
        monthlyFeePaise: 1500.5,
      }).success
    ).toBe(false);

    // 3. Value above maximum rejected
    expect(
      createStudentSchema.safeParse({
        fullName: "Arjun",
        parentName: "Karthik",
        parentPhone: "9876543210",
        monthlyFeePaise: 100_000_001,
      }).success
    ).toBe(false);

    // 4. CSV fee parsing: integer number, integer string, omitted/empty default, fractional/negative/over-max rejection
    const intNumCsv = csvStudentRowFieldSchema.safeParse({
      monthlyFeeInr: 1500,
    });
    expect(intNumCsv.success).toBe(true);
    if (intNumCsv.success) expect(intNumCsv.data.monthlyFeeInr).toBe(150_000);

    const intStrCsv = csvStudentRowFieldSchema.safeParse({
      monthlyFeeInr: "2000",
    });
    expect(intStrCsv.success).toBe(true);
    if (intStrCsv.success) expect(intStrCsv.data.monthlyFeeInr).toBe(200_000);

    const emptyDefaultCsv = csvStudentRowFieldSchema.safeParse({});
    expect(emptyDefaultCsv.success).toBe(true);
    if (emptyDefaultCsv.success) expect(emptyDefaultCsv.data.monthlyFeeInr).toBe(0);

    expect(
      csvStudentRowFieldSchema.safeParse({ monthlyFeeInr: "150.125" }).success
    ).toBe(false);
    expect(
      csvStudentRowFieldSchema.safeParse({ monthlyFeeInr: -50 }).success
    ).toBe(false);
    expect(
      csvStudentRowFieldSchema.safeParse({ monthlyFeeInr: "1000001" }).success
    ).toBe(false);
  });
});
