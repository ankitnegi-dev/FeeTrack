import { describe, expect, it } from "vitest";
import {
  assertInstitutePermission,
  hasInstitutePermission,
} from "@/lib/permissions/rbac";

describe("RBAC role permissions", () => {
  it("grants owner full permissions across students, batches, fee settings, exports, and billing", () => {
    expect(hasInstitutePermission("owner", "students:write")).toBe(true);
    expect(hasInstitutePermission("owner", "students:archive")).toBe(true);
    expect(hasInstitutePermission("owner", "students:export")).toBe(true);
    expect(hasInstitutePermission("owner", "fee_settings:write")).toBe(true);
    expect(hasInstitutePermission("owner", "billing:manage")).toBe(true);
  });

  it("allows accountant student/batch/fee-structure writes and CSV exports, but denies fee_settings:write and billing", () => {
    expect(hasInstitutePermission("accountant", "students:write")).toBe(true);
    expect(hasInstitutePermission("accountant", "students:export")).toBe(true);
    expect(hasInstitutePermission("accountant", "batches:write")).toBe(true);
    expect(hasInstitutePermission("accountant", "fee_structures:write")).toBe(
      true
    );
    expect(hasInstitutePermission("accountant", "fee_settings:write")).toBe(
      false
    );
    expect(hasInstitutePermission("accountant", "billing:manage")).toBe(false);
  });

  it("restricts staff to read-only access on core entities and blocks bulk CSV export", () => {
    expect(hasInstitutePermission("staff", "students:read")).toBe(true);
    expect(hasInstitutePermission("staff", "batches:read")).toBe(true);
    expect(hasInstitutePermission("staff", "students:export")).toBe(false);
    expect(assertInstitutePermission("staff", "students:export").allowed).toBe(
      false
    );
    expect(assertInstitutePermission("staff", "students:write").allowed).toBe(
      false
    );
    expect(assertInstitutePermission("staff", "batches:archive").allowed).toBe(
      false
    );
  });
});
