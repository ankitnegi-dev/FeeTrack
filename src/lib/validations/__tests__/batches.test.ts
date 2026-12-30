import { describe, expect, it } from "vitest";
import {
  batchAssignmentSchema,
  createBatchSchema,
  updateBatchSchema,
} from "@/lib/validations/batches";
import {
  createFeeStructureSchema,
  instituteFeeSettingsSchema,
} from "@/lib/validations/fee-structures";

describe("batch and fee validation schemas", () => {
  it("validates batch creation and rejects negative fees", () => {
    const valid = createBatchSchema.safeParse({
      name: "Class 10 Maths",
      subject: "Mathematics",
      teacherName: "S. Ramanathan",
      monthlyFeePaise: 120000,
    });
    expect(valid.success).toBe(true);

    const invalid = createBatchSchema.safeParse({
      name: "Class 10 Maths",
      subject: "Mathematics",
      monthlyFeePaise: -50,
    });
    expect(invalid.success).toBe(false);
    expect(updateBatchSchema.safeParse({}).success).toBe(false);
    const partial = updateBatchSchema.parse({ name: "Renamed Batch" });
    expect(partial.teacherName).toBeUndefined();
    expect(partial.description).toBeUndefined();
  });

  it("validates UUIDs for batch assignments", () => {
    expect(
      batchAssignmentSchema.safeParse({
        studentId: "not-a-uuid",
        batchId: "550e8400-e29b-41d4-a716-446655440000",
      }).success
    ).toBe(false);

    expect(
      batchAssignmentSchema.safeParse({
        studentId: "550e8400-e29b-41d4-a716-446655440001",
        batchId: "550e8400-e29b-41d4-a716-446655440000",
      }).success
    ).toBe(true);
  });

  it("validates fee settings and fee structures", () => {
    const settings = instituteFeeSettingsSchema.safeParse({
      defaultMonthlyFeePaise: 100000,
      defaultDueDay: 5,
      lateFeeEnabled: true,
      lateFeePaise: 5000,
      lateFeeGraceDays: 3,
      receiptPrefix: "ft",
    });
    expect(settings.success).toBe(true);
    if (settings.success) {
      expect(settings.data.receiptPrefix).toBe("FT");
    }

    expect(
      instituteFeeSettingsSchema.safeParse({
        defaultMonthlyFeePaise: 100000,
        defaultDueDay: 31,
        lateFeeEnabled: false,
        lateFeePaise: 0,
        lateFeeGraceDays: 0,
        receiptPrefix: "FT",
      }).success
    ).toBe(false);

    expect(
      createFeeStructureSchema.safeParse({
        name: "Monthly Tuition",
        amountPaise: 150000,
        billingCycle: "monthly",
        dueDay: 10,
      }).success
    ).toBe(true);
  });
});
