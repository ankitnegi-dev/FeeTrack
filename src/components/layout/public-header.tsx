"use client";

import Link from "next/link";
import { Menu, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { PUBLIC_NAV_LINKS } from "@/config/navigation";
import { cn } from "@/lib/utils";

interface PublicHeaderProps {
  supabaseConfigured: boolean;
}

export function PublicHeader({ supabaseConfigured }: PublicHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <BrandLogo href="/" />
          <Badge variant="outline" className="hidden sm:inline-flex">
            INR · தமிழ் &amp; EN
          </Badge>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 md:flex"
        >
          {PUBLIC_NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Link
            href="/api/health"
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "text-xs text-muted-foreground"
            )}
          >
            <CheckCircle2
              className={cn(
                "size-3.5",
                supabaseConfigured ? "text-emerald-600" : "text-amber-600"
              )}
            />
            API Health
            <ArrowUpRight className="size-3" />
          </Link>
          <Link
            href="#workflow"
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            Explore Workflow
          </Link>
        </div>

        <div className="flex items-center md:hidden">
          <Sheet>
            <SheetTrigger
              render={
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Open menu"
                />
              }
            >
              <Menu className="size-4" />
            </SheetTrigger>
            <SheetContent side="right" className="w-[82vw] max-w-xs p-0">
              <SheetHeader className="border-b px-5 py-4 text-left">
                <SheetTitle>
                  <BrandLogo href="" />
                </SheetTitle>
                <SheetDescription>
                  Focused fee management for Indian tuition centres.
                </SheetDescription>
              </SheetHeader>
              <nav
                aria-label="Mobile navigation"
                className="flex flex-col gap-1 p-4"
              >
                {PUBLIC_NAV_LINKS.map((item) => (
                  <SheetClose
                    key={item.href}
                    render={
                      <Link
                        href={item.href}
                        className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                      />
                    }
                  >
                    <span>{item.label}</span>
                  </SheetClose>
                ))}
                <div className="mt-4 border-t pt-4">
                  <Link
                    href="/api/health"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "default" }),
                      "w-full justify-between"
                    )}
                  >
                    <span>Check /api/health</span>
                    <ArrowUpRight className="size-4" />
                  </Link>
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
