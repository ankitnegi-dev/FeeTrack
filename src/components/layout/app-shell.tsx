"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FileCheck2,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  Users,
} from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DASHBOARD_NAV_ITEMS,
  canAccessNavItem,
  resolveDashboardPageTitle,
  type NavItem,
} from "@/config/navigation";
import { cn } from "@/lib/utils";
import type { InstituteRole, NavigationIconKey } from "@/types";

const NAV_ICON_MAP: Record<
  NavigationIconKey,
  React.ComponentType<{ className?: string }>
> = {
  dashboard: LayoutDashboard,
  students: Users,
  batches: Layers,
  fees: ReceiptText,
  payments: IndianRupee,
  receipts: FileCheck2,
  reminders: MessageSquare,
  reports: BarChart3,
  settings: Settings,
};

interface AppShellProps {
  instituteName: string;
  userName: string;
  userEmail: string;
  userRole?: InstituteRole;
  planName: string;
  pageTitle?: string;
  children: React.ReactNode;
}

function SidebarNavLinks({
  items,
  pathname,
  collapsed,
  closeOnClick,
}: {
  items: readonly NavItem[];
  pathname: string;
  collapsed: boolean;
  closeOnClick?: boolean;
}) {
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = NAV_ICON_MAP[item.icon];
        const isActive =
          pathname === item.href ||
          (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));

        const linkContent = (
          <Link
            href={item.href}
            aria-label={item.title}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/75 hover:bg-muted hover:text-sidebar-foreground",
              collapsed && "justify-center px-2"
            )}
          >
            <Icon className="size-4 shrink-0" />
            {!collapsed && <span className="truncate">{item.title}</span>}
          </Link>
        );

        const wrappedItem = closeOnClick ? (
          <SheetClose render={linkContent} />
        ) : collapsed ? (
          <Tooltip>
            <TooltipTrigger render={linkContent} />
            <TooltipContent side="right">{item.title}</TooltipContent>
          </Tooltip>
        ) : (
          linkContent
        );

        return <li key={item.href}>{wrappedItem}</li>;
      })}
    </ul>
  );
}

/**
 * Reusable authenticated SaaS shell with collapsible desktop sidebar and
 * dedicated mobile navigation drawer. Wired into `(dashboard)` routes in Milestone 2.
 */
export function AppShell({
  instituteName,
  userName,
  userEmail,
  userRole,
  planName,
  pageTitle,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const visibleNavItems = React.useMemo(
    () => DASHBOARD_NAV_ITEMS.filter((item) => canAccessNavItem(userRole, item)),
    [userRole]
  );
  const resolvedPageTitle =
    pageTitle ?? resolveDashboardPageTitle(pathname, instituteName);

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={cn(
          "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-64"
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-sidebar-border px-3",
            collapsed ? "justify-center" : "justify-between px-4"
          )}
        >
          <BrandLogo href="/dashboard" compact={collapsed} />
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose className="size-4" />
            </Button>
          )}
        </div>

        {!collapsed && (
          <div className="px-4 py-3">
            <div className="rounded-lg border border-sidebar-border bg-background px-3 py-2">
              <p className="truncate text-xs font-semibold text-foreground">
                {instituteName}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">Plan</span>
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  {planName}
                </Badge>
              </div>
            </div>
          </div>
        )}

        <nav aria-label="Dashboard navigation" className="flex-1 px-2.5 py-2">
          <SidebarNavLinks
            items={visibleNavItems}
            pathname={pathname}
            collapsed={collapsed}
          />
        </nav>

        <div className="border-t border-sidebar-border p-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeftOpen className="size-4" />
              </Button>
              <form action={signOutAction}>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Sign out"
                      />
                    }
                  >
                    <LogOut className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent side="right">Sign out</TooltipContent>
                </Tooltip>
              </form>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {userName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">
                    {userName}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {userEmail}
                  </p>
                </div>
              </div>
              <form action={signOutAction}>
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </Button>
              </form>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Mobile + Context Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur-sm md:h-16 md:px-6">
          <div className="flex items-center gap-3">
            <Sheet>
              <SheetTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    className="md:hidden"
                    aria-label="Open navigation menu"
                  />
                }
              >
                <Menu className="size-4" />
              </SheetTrigger>
              <SheetContent side="left" className="w-[82vw] max-w-xs p-0">
                <SheetHeader className="border-b px-4 py-3 text-left">
                  <SheetTitle>
                    <BrandLogo href="/dashboard" />
                  </SheetTitle>
                </SheetHeader>
                <div className="px-4 pt-3">
                  <div className="rounded-lg border bg-muted/40 px-3 py-2">
                    <p className="truncate text-xs font-semibold">
                      {instituteName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {planName} Plan
                    </p>
                  </div>
                </div>
                <nav
                  aria-label="Mobile dashboard navigation"
                  className="flex-1 overflow-y-auto px-3 py-3"
                >
                  <SidebarNavLinks
                    items={visibleNavItems}
                    pathname={pathname}
                    collapsed={false}
                    closeOnClick
                  />
                </nav>
                <Separator />
                <div className="space-y-3 p-4">
                  <div>
                    <p className="truncate text-xs font-medium text-foreground">
                      {userName}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {userEmail}
                    </p>
                  </div>
                  <form action={signOutAction}>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      className="w-full justify-start"
                    >
                      <LogOut className="size-3.5" />
                      Sign out
                    </Button>
                  </form>
                </div>
              </SheetContent>
            </Sheet>

            <div className="flex items-center gap-2">
              <h1 className="font-heading text-sm font-semibold text-foreground sm:text-base">
                {resolvedPageTitle}
              </h1>
              {userRole && (
                <Badge variant="outline" className="hidden capitalize sm:inline-flex">
                  {userRole}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-[11px]">
              INR · IST
            </Badge>
            <form action={signOutAction} className="hidden sm:block">
              <Button type="submit" variant="ghost" size="sm">
                <LogOut className="size-3.5" />
                Sign out
              </Button>
            </form>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
