import { hasInstitutePermission, type InstitutePermission } from "@/lib/permissions/rbac";
import type { InstituteRole, NavigationIconKey } from "@/types";

export interface NavItem {
  title: string;
  tamilTitle: string;
  href: string;
  icon: NavigationIconKey;
  section: "core" | "operations" | "admin";
  requiredPermission?: InstitutePermission;
}

export const DASHBOARD_NAV_ITEMS: readonly NavItem[] = [
  {
    title: "Dashboard",
    tamilTitle: "முகப்பு",
    href: "/dashboard",
    icon: "dashboard",
    section: "core",
  },
  {
    title: "Students",
    tamilTitle: "மாணவர்கள்",
    href: "/students",
    icon: "students",
    section: "core",
    requiredPermission: "students:read",
  },
  {
    title: "Batches",
    tamilTitle: "பிரிவுகள்",
    href: "/batches",
    icon: "batches",
    section: "core",
    requiredPermission: "batches:read",
  },
  {
    title: "Fees",
    tamilTitle: "கட்டணங்கள்",
    href: "/fees",
    icon: "fees",
    section: "operations",
  },
  {
    title: "Payments",
    tamilTitle: "செலுத்தல்கள்",
    href: "/payments",
    icon: "payments",
    section: "operations",
  },
  {
    title: "Receipts",
    tamilTitle: "ரசீதுகள்",
    href: "/receipts",
    icon: "receipts",
    section: "operations",
  },
  {
    title: "Reminders",
    tamilTitle: "நினைவூட்டல்கள்",
    href: "/reminders",
    icon: "reminders",
    section: "operations",
  },
  {
    title: "Reports",
    tamilTitle: "அறிக்கைகள்",
    href: "/reports",
    icon: "reports",
    section: "admin",
  },
  {
    title: "Settings",
    tamilTitle: "அமைப்புகள்",
    href: "/settings",
    icon: "settings",
    section: "admin",
  },
] as const;

export function canAccessNavItem(
  role: InstituteRole | undefined,
  item: NavItem
): boolean {
  if (!item.requiredPermission || !role) {
    return true;
  }
  return hasInstitutePermission(role, item.requiredPermission);
}

const ROUTE_SUBTITLE_PATTERNS: ReadonlyArray<{
  match: (pathname: string) => boolean;
  title: string;
}> = [
  { match: (p) => p === "/students/new", title: "Add Student" },
  { match: (p) => /^\/students\/[^/]+$/.test(p), title: "Student Details" },
  { match: (p) => /^\/batches\/[^/]+$/.test(p), title: "Batch Details" },
];

export function resolveDashboardPageTitle(
  pathname: string,
  fallback = "Dashboard"
): string {
  const exactSubroute = ROUTE_SUBTITLE_PATTERNS.find((entry) =>
    entry.match(pathname)
  );
  if (exactSubroute) {
    return exactSubroute.title;
  }

  const navMatch = DASHBOARD_NAV_ITEMS.find(
    (item) =>
      pathname === item.href ||
      (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`))
  );

  return navMatch?.title ?? fallback;
}

export const PUBLIC_NAV_LINKS = [
  { label: "Workflow", href: "#workflow" },
  { label: "Features", href: "#features" },
  { label: "Plans", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;
