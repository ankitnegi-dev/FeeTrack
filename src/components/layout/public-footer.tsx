import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { PUBLIC_NAV_LINKS } from "@/config/navigation";
import { siteConfig } from "@/config/site";

export function PublicFooter() {
  return (
    <footer className="border-t border-border/80 bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2.5">
          <BrandLogo href="/" />
          <p className="max-w-md text-sm text-muted-foreground">
            {siteConfig.tagline} Built for independent tuition teachers and
            coaching institutes across Tamil Nadu &amp; India.
          </p>
          <p className="text-xs text-muted-foreground">
            Defaults: {siteConfig.defaults.currency} (paise-accurate) ·{" "}
            {siteConfig.defaults.timezone} · English &amp; தமிழ்
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {PUBLIC_NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/api/health"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            System Health
          </Link>
        </div>
      </div>
    </footer>
  );
}
