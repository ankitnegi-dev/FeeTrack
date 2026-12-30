-- =============================================================================
-- FeeTrack Milestone 3 Migration: Core Business Schema, Multi-Tenant RLS & Quota
-- =============================================================================
-- Additive migration ONLY. Preserves Milestone 1 & 2 tables and migrations
-- (including public.set_updated_at() defined in 202612290001).
--
-- Tables added:
--   1. batches
--   2. students
--   3. student_batches (many-to-many student <-> batch within same institute)
--   4. institute_fee_settings (1:1 institute fee defaults & receipt prefix)
--   5. institute_student_sequences (internal bigint student code counter)
--   6. fee_structures (reusable institute/batch fee templates in integer paise)
--
-- Hardening guarantees:
--   - Subscription-first lock ordering across direct INSERT, RPC INSERT, and reactivation
--   - Bigint-safe, collision-safe per-institute student code sequence (client-inaccessible)
--   - Deterministic trigger ordering (trg_01_* .. trg_06_*) with set_updated_at() last
--   - Immutable tenant ownership (institute_id cannot change on UPDATE)
--   - Server-enforced audit columns and timestamps on INSERT & UPDATE
--     (created_at, updated_at, assigned_at, created_by, assigned_by)
--   - Explicit TG_OP handling in sync_archived_at()
--   - Fail-closed subscription quota checks (missing/inactive plans block inserts & reactivation
--     while preserving edit/deactivate/archive of existing active students)
--   - Strict SECURITY DEFINER search_path = pg_catalog, public + revoked PUBLIC/anon grants
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Multi-tenant membership, RBAC & integrity helper functions
-- -----------------------------------------------------------------------------

create or replace function public.is_institute_member(p_institute_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and p_institute_id is not null
    and exists (
      select 1
      from public.institute_members im
      where im.institute_id = p_institute_id
        and im.user_id = auth.uid()
        and im.status = 'active'
    );
$$;

create or replace function public.has_institute_role(
  p_institute_id uuid,
  p_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select auth.uid() is not null
    and p_institute_id is not null
    and p_roles is not null
    and exists (
      select 1
      from public.institute_members im
      where im.institute_id = p_institute_id
        and im.user_id = auth.uid()
        and im.status = 'active'
        and im.role = any(p_roles)
    );
$$;

revoke all on function public.is_institute_member(uuid) from public, anon;
grant execute on function public.is_institute_member(uuid) to authenticated, service_role;

revoke all on function public.has_institute_role(uuid, text[]) from public, anon;
grant execute on function public.has_institute_role(uuid, text[]) to authenticated, service_role;

-- Trigger helper: explicit TG_OP handling for archived_at lifecycle
create or replace function public.sync_archived_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'archived' then
      new.archived_at := now();
    else
      new.archived_at := null;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.status = 'archived' then
      if old.status is distinct from 'archived' then
        new.archived_at := now();
      else
        new.archived_at := old.archived_at;
      end if;
    else
      new.archived_at := null;
    end if;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_archived_at() from public, anon, authenticated;

-- Trigger helper: prevent cross-tenant reassignment on UPDATE
create or replace function public.prevent_institute_reassignment()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.institute_id is distinct from old.institute_id then
    raise exception 'TENANT_REASSIGNMENT_FORBIDDEN'
      using errcode = '42501',
            detail = 'Changing institute_id on an existing record is prohibited.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_institute_reassignment() from public, anon, authenticated;

-- Trigger helper: enforce server-generated timestamps on INSERT and immutable created_at on UPDATE
create or replace function public.enforce_audit_timestamps()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    return new;
  elsif tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_audit_timestamps() from public, anon, authenticated;

-- Trigger helper: enforce server-derived created_by and immutability
create or replace function public.enforce_created_by_immutable()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.created_by := auth.uid();
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_created_by_immutable() from public, anon, authenticated;

-- Trigger helper: enforce server-derived assigned_by/assigned_at and immutability
create or replace function public.enforce_assigned_by_immutable()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.assigned_by := auth.uid();
    end if;
    new.assigned_at := now();
    return new;
  elsif tg_op = 'UPDATE' then
    new.assigned_by := old.assigned_by;
    new.assigned_at := old.assigned_at;
    return new;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_assigned_by_immutable() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Batches
-- -----------------------------------------------------------------------------

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  subject text not null check (length(trim(subject)) between 1 and 120),
  teacher_name text check (teacher_name is null or length(trim(teacher_name)) <= 120),
  description text check (description is null or length(trim(description)) <= 500),
  monthly_fee_paise integer check (monthly_fee_paise is null or monthly_fee_paise >= 0),
  status text not null default 'active' check (status in ('active', 'archived')),
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_batches_institute_id_id unique (institute_id, id)
);

create unique index if not exists idx_batches_unique_active_name
  on public.batches (institute_id, lower(trim(name)))
  where status = 'active';

create index if not exists idx_batches_institute_status
  on public.batches (institute_id, status, created_at desc);

drop trigger if exists trg_batches_updated_at on public.batches;
drop trigger if exists trg_batches_archived_at on public.batches;
drop trigger if exists trg_batches_prevent_reassignment on public.batches;
drop trigger if exists trg_batches_enforce_created_by on public.batches;
drop trigger if exists trg_01_batches_prevent_reassignment on public.batches;
drop trigger if exists trg_02_batches_audit_timestamps on public.batches;
drop trigger if exists trg_02_batches_archived_at on public.batches;
drop trigger if exists trg_03_batches_archived_at on public.batches;
drop trigger if exists trg_03_batches_enforce_created_by on public.batches;
drop trigger if exists trg_04_batches_enforce_created_by on public.batches;
drop trigger if exists trg_04_batches_updated_at on public.batches;
drop trigger if exists trg_05_batches_updated_at on public.batches;

create trigger trg_01_batches_prevent_reassignment
  before update on public.batches
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_batches_audit_timestamps
  before insert or update on public.batches
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_batches_archived_at
  before insert or update on public.batches
  for each row execute function public.sync_archived_at();

create trigger trg_04_batches_enforce_created_by
  before insert or update on public.batches
  for each row execute function public.enforce_created_by_immutable();

create trigger trg_05_batches_updated_at
  before update on public.batches
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Students
-- -----------------------------------------------------------------------------

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete cascade,
  student_code text not null check (length(trim(student_code)) between 1 and 32),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  parent_name text not null check (length(trim(parent_name)) between 2 and 120),
  parent_phone text not null check (length(trim(parent_phone)) between 10 and 20),
  parent_email text check (parent_email is null or length(trim(parent_email)) <= 254),
  student_phone text check (student_phone is null or length(trim(student_phone)) between 10 and 20),
  date_of_birth date,
  gender text check (
    gender is null
    or gender in ('male', 'female', 'other', 'prefer_not_to_say')
  ),
  address text check (address is null or length(trim(address)) <= 300),
  enrollment_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  monthly_fee_paise integer not null default 0 check (monthly_fee_paise >= 0),
  status text not null default 'active' check (status in ('active', 'inactive', 'archived')),
  notes text check (notes is null or length(trim(notes)) <= 1000),
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_students_institute_id_id unique (institute_id, id)
);

create unique index if not exists idx_students_unique_code
  on public.students (institute_id, lower(trim(student_code)));

create index if not exists idx_students_institute_status
  on public.students (institute_id, status, created_at desc);

create index if not exists idx_students_institute_parent_phone
  on public.students (institute_id, parent_phone);

create index if not exists idx_students_institute_name
  on public.students (institute_id, lower(full_name));

-- -----------------------------------------------------------------------------
-- 4. Student-Batch Join Table (Same-tenant composite FKs, append/remove only)
-- -----------------------------------------------------------------------------

create table if not exists public.student_batches (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete cascade,
  student_id uuid not null,
  batch_id uuid not null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fk_student_batches_student
    foreign key (institute_id, student_id)
    references public.students(institute_id, id)
    on delete cascade,
  constraint fk_student_batches_batch
    foreign key (institute_id, batch_id)
    references public.batches(institute_id, id)
    on delete cascade,
  constraint uq_student_batches_unique
    unique (institute_id, student_id, batch_id)
);

create index if not exists idx_student_batches_batch
  on public.student_batches (institute_id, batch_id);

create index if not exists idx_student_batches_student
  on public.student_batches (institute_id, student_id);

-- Prevent assigning archived students or archived batches via direct PostgREST INSERT
create or replace function public.validate_student_batch_assignment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1
    from public.students st
    where st.id = new.student_id
      and st.institute_id = new.institute_id
      and st.status <> 'archived'
  ) then
    raise exception 'STUDENT_ARCHIVED_OR_NOT_FOUND'
      using errcode = 'P0001';
  end if;

  if not exists (
    select 1
    from public.batches b
    where b.id = new.batch_id
      and b.institute_id = new.institute_id
      and b.status = 'active'
  ) then
    raise exception 'BATCH_NOT_FOUND'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_student_batch_assignment() from public, anon, authenticated;

drop trigger if exists trg_student_batches_updated_at on public.student_batches;
drop trigger if exists trg_student_batches_prevent_reassignment on public.student_batches;
drop trigger if exists trg_student_batches_enforce_assigned_by on public.student_batches;
drop trigger if exists trg_student_batches_validate_active on public.student_batches;
drop trigger if exists trg_01_student_batches_prevent_reassignment on public.student_batches;
drop trigger if exists trg_02_student_batches_audit_timestamps on public.student_batches;
drop trigger if exists trg_02_student_batches_enforce_assigned_by on public.student_batches;
drop trigger if exists trg_03_student_batches_enforce_assigned_by on public.student_batches;
drop trigger if exists trg_03_student_batches_validate_active on public.student_batches;
drop trigger if exists trg_04_student_batches_validate_active on public.student_batches;
drop trigger if exists trg_04_student_batches_updated_at on public.student_batches;
drop trigger if exists trg_05_student_batches_updated_at on public.student_batches;

create trigger trg_01_student_batches_prevent_reassignment
  before update on public.student_batches
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_student_batches_audit_timestamps
  before insert or update on public.student_batches
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_student_batches_enforce_assigned_by
  before insert or update on public.student_batches
  for each row execute function public.enforce_assigned_by_immutable();

create trigger trg_04_student_batches_validate_active
  before insert on public.student_batches
  for each row execute function public.validate_student_batch_assignment();

create trigger trg_05_student_batches_updated_at
  before update on public.student_batches
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Institute Fee Settings, Student Code Sequences & Fee Structures
-- -----------------------------------------------------------------------------

create table if not exists public.institute_fee_settings (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null unique references public.institutes(id) on delete cascade,
  default_monthly_fee_paise integer not null default 0 check (default_monthly_fee_paise >= 0),
  default_due_day smallint not null default 5 check (default_due_day between 1 and 28),
  late_fee_enabled boolean not null default false,
  late_fee_paise integer not null default 0 check (late_fee_paise >= 0),
  late_fee_grace_days smallint not null default 5 check (late_fee_grace_days between 0 and 30),
  receipt_prefix text not null default 'FT' check (receipt_prefix ~ '^[A-Z0-9-]{2,10}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_institute_fee_settings_updated_at on public.institute_fee_settings;
drop trigger if exists trg_institute_fee_settings_prevent_reassignment on public.institute_fee_settings;
drop trigger if exists trg_01_institute_fee_settings_prevent_reassignment on public.institute_fee_settings;
drop trigger if exists trg_02_institute_fee_settings_audit_timestamps on public.institute_fee_settings;
drop trigger if exists trg_02_institute_fee_settings_updated_at on public.institute_fee_settings;
drop trigger if exists trg_03_institute_fee_settings_updated_at on public.institute_fee_settings;

create trigger trg_01_institute_fee_settings_prevent_reassignment
  before update on public.institute_fee_settings
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_institute_fee_settings_audit_timestamps
  before insert or update on public.institute_fee_settings
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_institute_fee_settings_updated_at
  before update on public.institute_fee_settings
  for each row execute function public.set_updated_at();

-- Internal per-institute monotonic student code sequence (client-inaccessible)
create table if not exists public.institute_student_sequences (
  institute_id uuid primary key references public.institutes(id) on delete cascade,
  last_number bigint not null default 0 check (last_number >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_01_institute_student_sequences_prevent_reassignment on public.institute_student_sequences;
drop trigger if exists trg_02_institute_student_sequences_audit_timestamps on public.institute_student_sequences;
drop trigger if exists trg_02_institute_student_sequences_updated_at on public.institute_student_sequences;
drop trigger if exists trg_03_institute_student_sequences_updated_at on public.institute_student_sequences;

create trigger trg_01_institute_student_sequences_prevent_reassignment
  before update on public.institute_student_sequences
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_institute_student_sequences_audit_timestamps
  before insert or update on public.institute_student_sequences
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_institute_student_sequences_updated_at
  before update on public.institute_student_sequences
  for each row execute function public.set_updated_at();

-- Auto-create default fee settings & student sequence for newly onboarded institutes
-- without altering Milestone 2 migration 0001
create or replace function public.initialize_institute_milestone3_defaults()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.institute_fee_settings (institute_id)
  values (new.id)
  on conflict (institute_id) do nothing;

  insert into public.institute_student_sequences (institute_id, last_number)
  values (new.id, 0)
  on conflict (institute_id) do nothing;

  return new;
end;
$$;

revoke all on function public.initialize_institute_milestone3_defaults() from public, anon, authenticated;

drop trigger if exists trg_institutes_default_fee_settings on public.institutes;
drop trigger if exists trg_institutes_milestone3_defaults on public.institutes;
create trigger trg_institutes_milestone3_defaults
  after insert on public.institutes
  for each row execute function public.initialize_institute_milestone3_defaults();

-- Backfill fee settings & overflow-safe student sequences for existing institutes
insert into public.institute_fee_settings (institute_id)
select i.id
from public.institutes i
on conflict (institute_id) do nothing;

insert into public.institute_student_sequences (institute_id, last_number)
select
  i.id,
  coalesce(
    max(
      case
        when st.student_code ~ '^STU-[0-9]{1,12}$'
          then substring(st.student_code from 5)::bigint
        else 0::bigint
      end
    ),
    0::bigint
  )
from public.institutes i
left join public.students st on st.institute_id = i.id
group by i.id
on conflict (institute_id) do nothing;

-- Internal collision-safe, bigint-safe student code generator.
-- Must only be called after the caller locks public.subscriptions FOR UPDATE.
create or replace function public.next_student_code(p_institute_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_next bigint;
  v_candidate text;
begin
  loop
    insert into public.institute_student_sequences (institute_id, last_number)
    values (p_institute_id, 1)
    on conflict (institute_id) do update
      set last_number = public.institute_student_sequences.last_number + 1
    returning last_number into v_next;

    v_candidate := 'STU-' ||
      case
        when v_next < 10000 then lpad(v_next::text, 4, '0')
        else v_next::text
      end;

    exit when not exists (
      select 1
      from public.students st
      where st.institute_id = p_institute_id
        and lower(trim(st.student_code)) = lower(v_candidate)
    );
  end loop;

  return v_candidate;
end;
$$;

revoke all on function public.next_student_code(uuid) from public, anon, authenticated;

create table if not exists public.fee_structures (
  id uuid primary key default gen_random_uuid(),
  institute_id uuid not null references public.institutes(id) on delete cascade,
  batch_id uuid,
  name text not null check (length(trim(name)) between 2 and 120),
  description text check (description is null or length(trim(description)) <= 500),
  amount_paise integer not null check (amount_paise >= 0),
  billing_cycle text not null default 'monthly'
    check (billing_cycle in ('monthly', 'quarterly', 'annual', 'one_time')),
  due_day smallint check (due_day is null or (due_day between 1 and 28)),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fk_fee_structures_batch
    foreign key (institute_id, batch_id)
    references public.batches(institute_id, id)
    on delete set null (batch_id)
);

create unique index if not exists idx_fee_structures_unique_active_name
  on public.fee_structures (institute_id, lower(trim(name)))
  where is_active = true;

create index if not exists idx_fee_structures_institute_batch
  on public.fee_structures (institute_id, batch_id, is_active);

drop trigger if exists trg_fee_structures_updated_at on public.fee_structures;
drop trigger if exists trg_fee_structures_prevent_reassignment on public.fee_structures;
drop trigger if exists trg_fee_structures_enforce_created_by on public.fee_structures;
drop trigger if exists trg_01_fee_structures_prevent_reassignment on public.fee_structures;
drop trigger if exists trg_02_fee_structures_audit_timestamps on public.fee_structures;
drop trigger if exists trg_02_fee_structures_enforce_created_by on public.fee_structures;
drop trigger if exists trg_03_fee_structures_enforce_created_by on public.fee_structures;
drop trigger if exists trg_03_fee_structures_updated_at on public.fee_structures;
drop trigger if exists trg_04_fee_structures_updated_at on public.fee_structures;

create trigger trg_01_fee_structures_prevent_reassignment
  before update on public.fee_structures
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_fee_structures_audit_timestamps
  before insert or update on public.fee_structures
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_fee_structures_enforce_created_by
  before insert or update on public.fee_structures
  for each row execute function public.enforce_created_by_immutable();

create trigger trg_04_fee_structures_updated_at
  before update on public.fee_structures
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Fail-Closed, Subscription-First Concurrency-Safe Quota Enforcement
-- -----------------------------------------------------------------------------

create or replace function public.resolve_effective_student_limit(
  p_plan_id text,
  p_student_limit integer
)
returns integer
language sql
immutable
set search_path = pg_catalog, public
as $$
  select case
    when p_student_limit is not null then p_student_limit
    when p_plan_id = 'free' then 20
    when p_plan_id = 'starter' then 100
    when p_plan_id = 'growth' then 250
    when p_plan_id = 'pro' then null
    else 0
  end;
$$;

revoke all on function public.resolve_effective_student_limit(text, integer) from public, anon, authenticated;

-- Behavior matrix for enforce_student_limit_on_write():
--   1. UPDATE keeping active -> active: ALLOWED (editing existing active student details
--      never fails even if subscription is cancelled, past_due, or missing).
--   2. UPDATE transitioning to inactive or archived: ALLOWED (deactivation and archiving
--      never fail even if subscription is cancelled, past_due, missing, or over limit).
--   3. UPDATE reactivating inactive/archived -> active: FAILS CLOSED if subscription is
--      missing or inactive, and rejects STUDENT_LIMIT_REACHED when active_count >= limit.
--   4. INSERT (any status): FAILS CLOSED if subscription is missing or inactive, and
--      rejects STUDENT_LIMIT_REACHED when new.status = 'active' and active_count >= limit.
--
-- Lock ordering: EVERY write path (direct INSERT, RPC INSERT, reactivation UPDATE) locks
-- public.subscriptions FOR UPDATE first, preventing deadlocks and mixed-path races.
create or replace function public.enforce_student_limit_on_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_plan_id text;
  v_sub_status text;
  v_raw_limit integer;
  v_effective_limit integer;
  v_active_count integer;
begin
  if tg_op = 'UPDATE' then
    if new.status <> 'active' or old.status = 'active' then
      return new;
    end if;
  end if;

  -- Subscription-first row lock per institute
  select s.plan_id, s.status, s.student_limit
  into v_plan_id, v_sub_status, v_raw_limit
  from public.subscriptions s
  where s.institute_id = new.institute_id
  for update;

  if not found then
    raise exception 'SUBSCRIPTION_NOT_FOUND'
      using errcode = 'P0001',
            detail = 'No subscription record found for this institute.';
  end if;

  if v_sub_status not in ('trialing', 'active') then
    raise exception 'SUBSCRIPTION_INACTIVE'
      using errcode = 'P0001',
            detail = format('Subscription status "%s" does not permit adding or activating students.', v_sub_status);
  end if;

  if new.status <> 'active' then
    return new;
  end if;

  v_effective_limit := public.resolve_effective_student_limit(v_plan_id, v_raw_limit);

  if v_effective_limit is not null then
    select count(*)::integer
    into v_active_count
    from public.students st
    where st.institute_id = new.institute_id
      and st.status = 'active'
      and (tg_op = 'INSERT' or st.id <> new.id);

    if v_active_count >= v_effective_limit then
      raise exception 'STUDENT_LIMIT_REACHED'
        using errcode = 'P0001',
              detail = format(
                'Active student limit (%s) reached for your current plan.',
                v_effective_limit
              );
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_student_limit_on_write() from public, anon, authenticated;

-- Deterministic trigger firing order on public.students:
--   01 prevent_reassignment -> 02 audit_timestamps -> 03 archived_at
--   -> 04 created_by -> 05 limit -> 06 updated_at
drop trigger if exists trg_students_updated_at on public.students;
drop trigger if exists trg_students_archived_at on public.students;
drop trigger if exists trg_students_prevent_reassignment on public.students;
drop trigger if exists trg_students_enforce_created_by on public.students;
drop trigger if exists trg_students_enforce_limit on public.students;
drop trigger if exists trg_01_students_prevent_reassignment on public.students;
drop trigger if exists trg_02_students_audit_timestamps on public.students;
drop trigger if exists trg_02_students_archived_at on public.students;
drop trigger if exists trg_03_students_archived_at on public.students;
drop trigger if exists trg_03_students_enforce_created_by on public.students;
drop trigger if exists trg_04_students_enforce_created_by on public.students;
drop trigger if exists trg_04_students_enforce_limit on public.students;
drop trigger if exists trg_05_students_enforce_limit on public.students;
drop trigger if exists trg_05_students_updated_at on public.students;
drop trigger if exists trg_06_students_updated_at on public.students;

create trigger trg_01_students_prevent_reassignment
  before update on public.students
  for each row execute function public.prevent_institute_reassignment();

create trigger trg_02_students_audit_timestamps
  before insert or update on public.students
  for each row execute function public.enforce_audit_timestamps();

create trigger trg_03_students_archived_at
  before insert or update on public.students
  for each row execute function public.sync_archived_at();

create trigger trg_04_students_enforce_created_by
  before insert or update on public.students
  for each row execute function public.enforce_created_by_immutable();

create trigger trg_05_students_enforce_limit
  before insert or update on public.students
  for each row execute function public.enforce_student_limit_on_write();

create trigger trg_06_students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- Atomic RPC for server-side student creation + optional batch enrollment.
-- Lock order:
--   1. Authorize caller role
--   2. Lock public.subscriptions FOR UPDATE
--   3. Verify subscription status & quota
--   4. Validate batch ownership
--   5. Generate student_code via next_student_code() (locks sequence row after subscription)
--   6. Insert student (+ optional student_batches row)
create or replace function public.create_student_with_limit_check(
  p_institute_id uuid,
  p_full_name text,
  p_parent_name text,
  p_parent_phone text,
  p_student_code text default null,
  p_parent_email text default null,
  p_student_phone text default null,
  p_date_of_birth date default null,
  p_gender text default null,
  p_address text default null,
  p_enrollment_date date default null,
  p_monthly_fee_paise integer default 0,
  p_status text default 'active',
  p_notes text default null,
  p_batch_id uuid default null
)
returns public.students
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_plan_id text;
  v_sub_status text;
  v_raw_limit integer;
  v_effective_limit integer;
  v_active_count integer;
  v_student_code text;
  v_status text;
  v_created public.students;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  if not public.has_institute_role(p_institute_id, array['owner', 'accountant']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_status := coalesce(nullif(trim(p_status), ''), 'active');
  if v_status not in ('active', 'inactive') then
    raise exception 'INVALID_STUDENT_STATUS'
      using errcode = 'P0001',
            detail = 'Students must be created with status active or inactive.';
  end if;

  -- Step 1 of write path: lock subscription row FIRST before code generation or insert
  select s.plan_id, s.status, s.student_limit
  into v_plan_id, v_sub_status, v_raw_limit
  from public.subscriptions s
  where s.institute_id = p_institute_id
  for update;

  if not found then
    raise exception 'SUBSCRIPTION_NOT_FOUND'
      using errcode = 'P0001',
            detail = 'No subscription record found for this institute.';
  end if;

  if v_sub_status not in ('trialing', 'active') then
    raise exception 'SUBSCRIPTION_INACTIVE'
      using errcode = 'P0001',
            detail = format('Subscription status "%s" does not permit adding students.', v_sub_status);
  end if;

  if v_status = 'active' then
    v_effective_limit := public.resolve_effective_student_limit(v_plan_id, v_raw_limit);

    if v_effective_limit is not null then
      select count(*)::integer
      into v_active_count
      from public.students st
      where st.institute_id = p_institute_id
        and st.status = 'active';

      if v_active_count >= v_effective_limit then
        raise exception 'STUDENT_LIMIT_REACHED'
          using errcode = 'P0001',
                detail = format(
                  'Active student limit (%s) reached for your current plan.',
                  v_effective_limit
                );
      end if;
    end if;
  end if;

  if p_batch_id is not null then
    if not exists (
      select 1
      from public.batches b
      where b.id = p_batch_id
        and b.institute_id = p_institute_id
        and b.status = 'active'
    ) then
      raise exception 'BATCH_NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  -- Generate code AFTER subscription lock & quota verification
  v_student_code := nullif(trim(coalesce(p_student_code, '')), '');
  if v_student_code is null then
    v_student_code := public.next_student_code(p_institute_id);
  end if;

  insert into public.students (
    institute_id,
    student_code,
    full_name,
    parent_name,
    parent_phone,
    parent_email,
    student_phone,
    date_of_birth,
    gender,
    address,
    enrollment_date,
    monthly_fee_paise,
    status,
    notes,
    created_by
  )
  values (
    p_institute_id,
    v_student_code,
    trim(p_full_name),
    trim(p_parent_name),
    trim(p_parent_phone),
    nullif(lower(trim(coalesce(p_parent_email, ''))), ''),
    nullif(trim(coalesce(p_student_phone, '')), ''),
    p_date_of_birth,
    nullif(trim(coalesce(p_gender, '')), ''),
    nullif(trim(coalesce(p_address, '')), ''),
    coalesce(p_enrollment_date, ((now() at time zone 'Asia/Kolkata')::date)),
    coalesce(p_monthly_fee_paise, 0),
    v_status,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_user_id
  )
  returning * into v_created;

  if p_batch_id is not null then
    insert into public.student_batches (
      institute_id,
      student_id,
      batch_id,
      assigned_by
    )
    values (
      p_institute_id,
      v_created.id,
      p_batch_id,
      v_user_id
    );
  end if;

  return v_created;
end;
$$;

revoke all on function public.create_student_with_limit_check(
  uuid, text, text, text, text, text, text, date, text, text, date, integer, text, text, uuid
) from public, anon;

grant execute on function public.create_student_with_limit_check(
  uuid, text, text, text, text, text, text, date, text, text, date, integer, text, text, uuid
) to authenticated;

-- Quota summary helper for authenticated institute members:
--   - Fails closed if no subscription exists (SUBSCRIPTION_NOT_FOUND)
--   - Reports remaining_slots = 0 and can_add_students = false for cancelled/past_due plans
drop function if exists public.get_institute_student_quota(uuid);
create or replace function public.get_institute_student_quota(p_institute_id uuid)
returns table (
  plan_id text,
  subscription_status text,
  active_student_count integer,
  student_limit integer,
  remaining_slots integer,
  can_add_students boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_plan_id text;
  v_sub_status text;
  v_raw_limit integer;
  v_effective_limit integer;
  v_active_count integer;
  v_is_active_sub boolean;
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  if not public.is_institute_member(p_institute_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select s.plan_id, s.status, s.student_limit
  into v_plan_id, v_sub_status, v_raw_limit
  from public.subscriptions s
  where s.institute_id = p_institute_id;

  if not found then
    raise exception 'SUBSCRIPTION_NOT_FOUND'
      using errcode = 'P0001',
            detail = 'No subscription record found for this institute.';
  end if;

  v_effective_limit := public.resolve_effective_student_limit(v_plan_id, v_raw_limit);
  v_is_active_sub := v_sub_status in ('trialing', 'active');

  select count(*)::integer
  into v_active_count
  from public.students st
  where st.institute_id = p_institute_id
    and st.status = 'active';

  return query select
    v_plan_id,
    v_sub_status,
    v_active_count,
    v_effective_limit,
    case
      when not v_is_active_sub then 0
      when v_effective_limit is null then null
      else greatest(v_effective_limit - v_active_count, 0)
    end,
    v_is_active_sub and (v_effective_limit is null or v_active_count < v_effective_limit);
end;
$$;

revoke all on function public.get_institute_student_quota(uuid) from public, anon;
grant execute on function public.get_institute_student_quota(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Enable Row Level Security & Multi-Tenant Policies
-- -----------------------------------------------------------------------------

alter table public.batches enable row level security;
alter table public.students enable row level security;
alter table public.student_batches enable row level security;
alter table public.institute_fee_settings enable row level security;
alter table public.institute_student_sequences enable row level security;
alter table public.fee_structures enable row level security;

-- Batches RLS
drop policy if exists "batches_select_member" on public.batches;
create policy "batches_select_member"
  on public.batches for select
  to authenticated
  using (public.is_institute_member(institute_id));

drop policy if exists "batches_insert_manager" on public.batches;
create policy "batches_insert_manager"
  on public.batches for insert
  to authenticated
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

drop policy if exists "batches_update_manager" on public.batches;
create policy "batches_update_manager"
  on public.batches for update
  to authenticated
  using (public.has_institute_role(institute_id, array['owner', 'accountant']))
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

-- Students RLS
drop policy if exists "students_select_member" on public.students;
create policy "students_select_member"
  on public.students for select
  to authenticated
  using (public.is_institute_member(institute_id));

drop policy if exists "students_insert_manager" on public.students;
create policy "students_insert_manager"
  on public.students for insert
  to authenticated
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

drop policy if exists "students_update_manager" on public.students;
create policy "students_update_manager"
  on public.students for update
  to authenticated
  using (public.has_institute_role(institute_id, array['owner', 'accountant']))
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

-- Student-Batch Join RLS (append/remove only; no arbitrary UPDATE)
drop policy if exists "student_batches_select_member" on public.student_batches;
create policy "student_batches_select_member"
  on public.student_batches for select
  to authenticated
  using (public.is_institute_member(institute_id));

drop policy if exists "student_batches_insert_manager" on public.student_batches;
create policy "student_batches_insert_manager"
  on public.student_batches for insert
  to authenticated
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

drop policy if exists "student_batches_update_manager" on public.student_batches;

drop policy if exists "student_batches_delete_manager" on public.student_batches;
create policy "student_batches_delete_manager"
  on public.student_batches for delete
  to authenticated
  using (public.has_institute_role(institute_id, array['owner', 'accountant']));

-- Institute Fee Settings RLS (read by members, modified only by owner)
drop policy if exists "institute_fee_settings_select_member" on public.institute_fee_settings;
create policy "institute_fee_settings_select_member"
  on public.institute_fee_settings for select
  to authenticated
  using (public.is_institute_member(institute_id));

drop policy if exists "institute_fee_settings_insert_owner" on public.institute_fee_settings;
create policy "institute_fee_settings_insert_owner"
  on public.institute_fee_settings for insert
  to authenticated
  with check (public.has_institute_role(institute_id, array['owner']));

drop policy if exists "institute_fee_settings_update_owner" on public.institute_fee_settings;
create policy "institute_fee_settings_update_owner"
  on public.institute_fee_settings for update
  to authenticated
  using (public.has_institute_role(institute_id, array['owner']))
  with check (public.has_institute_role(institute_id, array['owner']));

-- Fee Structures RLS
drop policy if exists "fee_structures_select_member" on public.fee_structures;
create policy "fee_structures_select_member"
  on public.fee_structures for select
  to authenticated
  using (public.is_institute_member(institute_id));

drop policy if exists "fee_structures_insert_manager" on public.fee_structures;
create policy "fee_structures_insert_manager"
  on public.fee_structures for insert
  to authenticated
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

drop policy if exists "fee_structures_update_manager" on public.fee_structures;
create policy "fee_structures_update_manager"
  on public.fee_structures for update
  to authenticated
  using (public.has_institute_role(institute_id, array['owner', 'accountant']))
  with check (public.has_institute_role(institute_id, array['owner', 'accountant']));

-- -----------------------------------------------------------------------------
-- 8. Explicit PostgreSQL Privileges (Required before RLS evaluation)
-- -----------------------------------------------------------------------------

-- Reset default privileges across all Milestone 3 tables before explicit grants
revoke all on table
  public.batches,
  public.students,
  public.student_batches,
  public.institute_fee_settings,
  public.institute_student_sequences,
  public.fee_structures
from public, anon, authenticated;

grant select, insert, update on table public.batches to authenticated;
grant select, insert, update on table public.students to authenticated;
grant select, insert, delete on table public.student_batches to authenticated;
grant select, insert, update on table public.institute_fee_settings to authenticated;
grant select, insert, update on table public.fee_structures to authenticated;

grant all on table public.batches to service_role;
grant all on table public.students to service_role;
grant all on table public.student_batches to service_role;
grant all on table public.institute_fee_settings to service_role;
grant all on table public.institute_student_sequences to service_role;
grant all on table public.fee_structures to service_role;
