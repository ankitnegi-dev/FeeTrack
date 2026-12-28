import { connection } from "next/server";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { siteConfig } from "@/config/site";

export async function GET() {
  await connection();

  return NextResponse.json({
    ok: true,
    app: siteConfig.name,
    milestone: 1,
    supabaseConfigured: isSupabaseConfigured(),
    currency: siteConfig.defaults.currency,
    timezone: siteConfig.defaults.timezone,
    timestamp: new Date().toISOString(),
  });
}
