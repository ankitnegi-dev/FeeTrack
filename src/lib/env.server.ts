import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

const PLACEHOLDER_SERVICE_KEY = "your-supabase-service-role-key";

/**
 * Server-only access to the Supabase service role key.
 * Protected with `server-only` so importing it from a Client Component fails at build time.
 */
export function getSupabaseServiceRoleKey(): string {
  const raw = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!raw || raw === PLACEHOLDER_SERVICE_KEY) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing or still set to a placeholder in .env.local."
    );
  }

  return serverEnvSchema.parse({ SUPABASE_SERVICE_ROLE_KEY: raw })
    .SUPABASE_SERVICE_ROLE_KEY;
}
