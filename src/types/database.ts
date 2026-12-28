/**
 * Supabase PostgreSQL database type definitions.
 *
 * Milestone 1 starts with an empty placeholder schema that compiles cleanly
 * with `@supabase/supabase-js` and `@supabase/ssr`.
 * Milestone 3 migrations will populate and/or regenerate full table definitions.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: Record<string, never>;
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
