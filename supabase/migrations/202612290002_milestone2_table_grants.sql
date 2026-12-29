-- =============================================================================
-- FeeTrack Milestone 2 Follow-up Grants Migration
-- =============================================================================
-- Safe, idempotent privilege grants for existing databases where
-- 202612290001_milestone2_auth_onboarding.sql was applied before explicit GRANTs
-- were included. Does NOT drop, recreate, or alter any tables or user data,
-- and keeps Row Level Security enabled.
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update on table public.profiles to authenticated;
grant select on table public.institute_members to authenticated;
grant select, update on table public.institutes to authenticated;
grant select on table public.subscriptions to authenticated;

grant all on table public.profiles to service_role;
grant all on table public.institutes to service_role;
grant all on table public.institute_members to service_role;
grant all on table public.subscriptions to service_role;

revoke all on function public.complete_institute_onboarding(
  text, text, text, text, text, text, text, text, text, text, text
) from public;

grant execute on function public.complete_institute_onboarding(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated;
