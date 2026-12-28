import type { NavigationIconKey } from "@/types";

export interface NavItem {
  title: string;
  tamilTitle: string;
  href: string;
  icon: NavigationIconKey;
  section: "core" | "operations" | "admin";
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
  },
  {
    title: "Batches",
    tamilTitle: "பிரிவுகள்",
    href: "/batches",
    icon: "batches",
    section: "core",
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

export const PUBLIC_NAV_LINKS = [
  { label: "Workflow", href: "#workflow" },
  { label: "Features", href: "#features" },
  { label: "Plans", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;
