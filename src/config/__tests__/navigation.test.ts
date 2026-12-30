import { describe, expect, it } from "vitest";
import {
  DASHBOARD_NAV_ITEMS,
  canAccessNavItem,
  resolveDashboardPageTitle,
} from "@/config/navigation";

describe("dashboard navigation helpers", () => {
  it("resolves dynamic titles for dashboard, student, and batch routes", () => {
    expect(resolveDashboardPageTitle("/dashboard")).toBe("Dashboard");
    expect(resolveDashboardPageTitle("/students")).toBe("Students");
    expect(resolveDashboardPageTitle("/students/new")).toBe("Add Student");
    expect(resolveDashboardPageTitle("/students/550e8400")).toBe(
      "Student Details"
    );
    expect(resolveDashboardPageTitle("/batches")).toBe("Batches");
    expect(resolveDashboardPageTitle("/batches/550e8400")).toBe(
      "Batch Details"
    );
    expect(resolveDashboardPageTitle("/unknown", "FeeTrack")).toBe("FeeTrack");
  });

  it("keeps Students and Batches navigation accessible across owner, accountant, and staff roles", () => {
    const studentsNav = DASHBOARD_NAV_ITEMS.find((i) => i.href === "/students")!;
    const batchesNav = DASHBOARD_NAV_ITEMS.find((i) => i.href === "/batches")!;

    for (const role of ["owner", "accountant", "staff"] as const) {
      expect(canAccessNavItem(role, studentsNav)).toBe(true);
      expect(canAccessNavItem(role, batchesNav)).toBe(true);
    }
  });
});
