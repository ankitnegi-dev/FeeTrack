import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Next.js 16 network boundary (`proxy.ts` replaces deprecated `middleware.ts`).
 * Refreshes Supabase session cookies before Server Components render.
 */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Run on all paths except Next.js internals and common static assets:
     * - _next/static, _next/image
     * - favicon.ico, sitemap.xml, robots.txt
     * - common image/font extensions
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
