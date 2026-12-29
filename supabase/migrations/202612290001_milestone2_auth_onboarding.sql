-- =============================================================================
-- FeeTrack Milestone 2 Migration: Auth Profiles & Institute Onboarding
-- =============================================================================
-- Scoped strictly to Milestone 2 requirements:
--   1. profiles
--   2. institutes
--   3. institute_members
--   4. subscriptions (initial plan assignment)
--   5. Atomic complete_institute_onboarding() RPC + baseline RLS
--
-- Milestone 3 will expand the full FeeTrack schema (batches, students,
-- fee_records, payments, adjustments, reminders, audit_logs) and comprehensive
-- cross-tenant RLS test coverage.
-- =============================================================================

create extension if not exists "pgcrypto";

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User profiles linked 1:1 with auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Tuition centres / institutes (tenants)
create table if not exists public.institutes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete restrict,
  owner_name text not null,
  phone text not null,
  email text not null,
  address text not null,
  state text not null,
  city text not null,
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'ta')),
  currency text not null default 'INR'
    check (currency in ('INR')),
  timezone text not null default 'Asia/Kolkata',
  fee_collection_cycle text not null default 'monthly'
    check (fee_collection_cycle in ('monthly', 'quarterly', 'annual')),
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Institute memberships (RBAC foundation)
create table if not exists public.institute_members (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'accountant', 'staff')),
  status text not null default 'active'
    check (status in ('active', 'invited', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (institute_id, user_id)
);

-- 4. Institute subscriptions (one active record per institute)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null unique references public.institutes(id) on delete cascade,
  plan_id text not null default 'free'
    check (plan_id in ('free', 'starter', 'growth', 'pro')),
  status text not null default 'active'
    check (status in ('trialing', 'active', 'past_due', 'cancelled')),
  student_limit integer check (student_limit is null or student_limit > 0),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null default (now() + interval '1 month'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists idx_institutes_owner_id
  on public.institutes(owner_id);

create index if not exists idx_institute_members_user_id
  on public.institute_members(user_id);

create index if not exists idx_institute_members_institute_id
  on public.institute_members(institute_id);

-- Updated-at triggers
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_institutes_updated_at on public.institutes;
create trigger trg_institutes_updated_at
  before update on public.institutes
  for each row execute function public.set_updated_at();

drop trigger if exists trg_institute_members_updated_at on public.institute_members;
create trigger trg_institute_members_updated_at
  before update on public.institute_members
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.institutes enable row level security;
alter table public.institute_members enable row level security;
alter table public.subscriptions enable row level security;

-- Explicit PostgreSQL table privileges (RLS is evaluated after GRANT checks)
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update on table public.profiles to authenticated;
grant select on table public.institute_members to authenticated;
grant select, update on table public.institutes to authenticated;
grant select on table public.subscriptions to authenticated;

grant all on table public.profiles to service_role;
grant all on table public.institutes to service_role;
grant all on table public.institute_members to service_role;
grant all on table public.subscriptions to service_role;

-- Baseline Milestone 2 RLS policies
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "institute_members_select_own" on public.institute_members;
create policy "institute_members_select_own"
  on public.institute_members for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "institutes_select_member" on public.institutes;
create policy "institutes_select_member"
  on public.institutes for select
  to authenticated
  using (
    exists (
      select 1
      from public.institute_members im
      where im.institute_id = institutes.id
        and im.user_id = auth.uid()
        and im.status = 'active'
    )
  );

drop policy if exists "institutes_update_owner" on public.institutes;
create policy "institutes_update_owner"
  on public.institutes for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "subscriptions_select_member" on public.subscriptions;
create policy "subscriptions_select_member"
  on public.subscriptions for select
  to authenticated
  using (
    exists (
      select 1
      from public.institute_members im
      where im.institute_id = subscriptions.institute_id
        and im.user_id = auth.uid()
        and im.status = 'active'
    )
  );

-- Atomic onboarding function: creates profile, institute, owner membership, and free subscription
create or replace function public.complete_institute_onboarding(
  p_institute_name text,
  p_owner_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_state text,
  p_city text,
  p_preferred_language text default 'en',
  p_currency text default 'INR',
  p_fee_collection_cycle text default 'monthly',
  p_logo_url text default null
)
returns table (
  institute_id uuid,
  membership_id uuid,
  subscription_id uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid;
  v_institute_id uuid;
  v_membership_id uuid;
  v_subscription_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;

  -- Prevent duplicate onboarding for a user who already has an active membership
  if exists (
    select 1
    from public.institute_members im
    where im.user_id = v_user_id
      and im.status = 'active'
  ) then
    raise exception 'ALREADY_ONBOARDED';
  end if;

  insert into public.profiles (id, full_name, email, phone)
  values (v_user_id, trim(p_owner_name), lower(trim(p_email)), trim(p_phone))
  on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email,
        phone = excluded.phone,
        updated_at = now();

  insert into public.institutes (
    name,
    owner_id,
    owner_name,
    phone,
    email,
    address,
    state,
    city,
    preferred_language,
    currency,
    timezone,
    fee_collection_cycle,
    logo_url
  )
  values (
    trim(p_institute_name),
    v_user_id,
    trim(p_owner_name),
    trim(p_phone),
    lower(trim(p_email)),
    trim(p_address),
    trim(p_state),
    trim(p_city),
    p_preferred_language,
    p_currency,
    'Asia/Kolkata',
    p_fee_collection_cycle,
    nullif(trim(coalesce(p_logo_url, '')), '')
  )
  returning id into v_institute_id;

  insert into public.institute_members (institute_id, user_id, role, status)
  values (v_institute_id, v_user_id, 'owner', 'active')
  returning id into v_membership_id;

  insert into public.subscriptions (
    institute_id,
    plan_id,
    status,
    student_limit
  )
  values (
    v_institute_id,
    'free',
    'active',
    20
  )
  returning id into v_subscription_id;

  return query select v_institute_id, v_membership_id, v_subscription_id;
end;
$$;

revoke all on function public.complete_institute_onboarding(
  text, text, text, text, text, text, text, text, text, text, text
) from public;

grant execute on function public.complete_institute_onboarding(
  text, text, text, text, text, text, text, text, text, text, text
) to authenticated;
