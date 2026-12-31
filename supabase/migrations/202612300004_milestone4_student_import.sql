-- =============================================================================
-- FeeTrack Milestone 4 Migration: Atomic Bulk Student CSV Import RPC
-- =============================================================================
-- Additive migration ONLY. Preserves Milestone 1, 2 & 3 tables, triggers,
-- RLS policies, sequences, and functions.
--
-- Adds:
--   - public.import_students_batch(p_institute_id uuid, p_rows jsonb)
--
-- Guarantees:
--   - Owner and Accountant authorization enforced inside PostgreSQL
--   - Subscription-first row lock (subscriptions FOR UPDATE) shared across
--     direct INSERT, single-create RPC, reactivation, and bulk import
--   - Atomic single-transaction batch insertion (all rows succeed or all roll back)
--   - Overflow-safe, collision-safe student_code allocation via next_student_code()
--   - Rejects duplicate student codes without overwriting existing records
--   - Validates same-institute active batches and enforces student quotas
--   - Preserves all BEFORE/AFTER triggers on students and student_batches
-- =============================================================================

create or replace function public.import_students_batch(
  p_institute_id uuid,
  p_rows jsonb
)
returns table (
  imported_count integer,
  active_imported_count integer,
  inactive_imported_count integer,
  active_student_count_after integer,
  student_limit integer,
  imported_students jsonb
)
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
  v_existing_active integer;
  v_incoming_active integer := 0;
  v_total_rows integer;
  v_row_idx integer;
  v_row_num integer;
  v_elem jsonb;
  v_text_key text;

  v_student_code text;
  v_full_name text;
  v_parent_name text;
  v_parent_phone text;
  v_parent_email text;
  v_student_phone text;
  v_dob_raw text;
  v_date_of_birth date;
  v_gender text;
  v_address text;
  v_enroll_raw text;
  v_enrollment_date date;
  v_fee_raw text;
  v_fee_num numeric;
  v_monthly_fee_paise integer;
  v_status text;
  v_notes text;
  v_batch_raw text;
  v_batch_id uuid;

  v_created public.students;
  v_imported_list jsonb := '[]'::jsonb;
  v_active_imported integer := 0;
  v_inactive_imported integer := 0;
  v_active_after integer := 0;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  if p_institute_id is null
     or not public.has_institute_role(p_institute_id, array['owner', 'accountant']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'INVALID_IMPORT_PAYLOAD'
      using errcode = 'P0001',
            detail = 'Import rows must be a JSON array.';
  end if;

  v_total_rows := jsonb_array_length(p_rows);

  if v_total_rows < 1 then
    raise exception 'EMPTY_IMPORT_BATCH'
      using errcode = 'P0001',
            detail = 'At least one student row is required.';
  end if;

  if v_total_rows > 300 then
    raise exception 'IMPORT_BATCH_TOO_LARGE'
      using errcode = 'P0001',
            detail = 'A maximum of 300 students can be imported in a single transaction.';
  end if;

  -- Lock subscription row FIRST to preserve strict lock ordering across all student writes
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
            detail = format('Subscription status "%s" does not permit importing students.', v_sub_status);
  end if;

  -- Count incoming active students up front and verify against effective quota
  for v_row_idx in 0 .. (v_total_rows - 1) loop
    v_row_num := v_row_idx + 1;
    v_elem := p_rows -> v_row_idx;

    if v_elem is null or jsonb_typeof(v_elem) <> 'object' then
      raise exception 'INVALID_IMPORT_ROW:Row % must be a JSON object.', v_row_num
        using errcode = 'P0001';
    end if;

    if (v_elem ? 'status')
       and jsonb_typeof(v_elem -> 'status') not in ('string', 'null') then
      raise exception 'INVALID_IMPORT_ROW:Row % field "status" must be a text value.', v_row_num
        using errcode = 'P0001';
    end if;

    v_status := coalesce(nullif(lower(trim(coalesce(v_elem ->> 'status', ''))), ''), 'active');
    if v_status not in ('active', 'inactive') then
      raise exception 'INVALID_STUDENT_STATUS:Row % has unsupported initial status "%". Use active or inactive.', v_row_num, v_status
        using errcode = 'P0001';
    end if;

    if v_status = 'active' then
      v_incoming_active := v_incoming_active + 1;
    end if;
  end loop;

  v_effective_limit := public.resolve_effective_student_limit(v_plan_id, v_raw_limit);

  if v_effective_limit is not null and v_incoming_active > 0 then
    select count(*)::integer
    into v_existing_active
    from public.students st
    where st.institute_id = p_institute_id
      and st.status = 'active';

    if (v_existing_active + v_incoming_active) > v_effective_limit then
      raise exception 'STUDENT_LIMIT_REACHED'
        using errcode = 'P0001',
              detail = format(
                'Importing %s active students would exceed your plan limit of %s (currently %s active).',
                v_incoming_active,
                v_effective_limit,
                v_existing_active
              );
    end if;
  end if;

  -- Validate and insert every row atomically within this transaction
  for v_row_idx in 0 .. (v_total_rows - 1) loop
    v_row_num := v_row_idx + 1;
    v_elem := p_rows -> v_row_idx;

    foreach v_text_key in array array[
      'student_code', 'full_name', 'parent_name', 'parent_phone',
      'parent_email', 'student_phone', 'date_of_birth', 'enrollment_date',
      'gender', 'address', 'notes', 'batch_id', 'status'
    ] loop
      if (v_elem ? v_text_key)
         and jsonb_typeof(v_elem -> v_text_key) not in ('string', 'null') then
        raise exception 'INVALID_IMPORT_ROW:Row % field "%" must be a text value.', v_row_num, v_text_key
          using errcode = 'P0001';
      end if;
    end loop;

    if (v_elem ? 'monthly_fee_paise')
       and jsonb_typeof(v_elem -> 'monthly_fee_paise') not in ('number', 'string', 'null') then
      raise exception 'INVALID_IMPORT_ROW:Row % field "monthly_fee_paise" must be an integer or numeric string.', v_row_num
        using errcode = 'P0001';
    end if;

    v_full_name := trim(coalesce(v_elem ->> 'full_name', ''));
    if length(v_full_name) < 2 or length(v_full_name) > 120 then
      raise exception 'INVALID_IMPORT_ROW:Row % full_name must be between 2 and 120 characters.', v_row_num
        using errcode = 'P0001';
    end if;

    v_parent_name := trim(coalesce(v_elem ->> 'parent_name', ''));
    if length(v_parent_name) < 2 or length(v_parent_name) > 120 then
      raise exception 'INVALID_IMPORT_ROW:Row % parent_name must be between 2 and 120 characters.', v_row_num
        using errcode = 'P0001';
    end if;

    v_parent_phone := regexp_replace(trim(coalesce(v_elem ->> 'parent_phone', '')), '[\s()-]+', '', 'g');
    if v_parent_phone ~ '^[6-9][0-9]{9}$' then
      v_parent_phone := '+91' || v_parent_phone;
    elsif v_parent_phone ~ '^91[6-9][0-9]{9}$' then
      v_parent_phone := '+' || v_parent_phone;
    end if;
    if not (v_parent_phone ~ '^(\+91[6-9][0-9]{9}|\+[0-9]{10,15})$')
       or length(v_parent_phone) < 10
       or length(v_parent_phone) > 20 then
      raise exception 'INVALID_IMPORT_ROW:Row % has an invalid parent_phone.', v_row_num
        using errcode = 'P0001';
    end if;

    v_parent_email := nullif(lower(trim(coalesce(v_elem ->> 'parent_email', ''))), '');
    if v_parent_email is not null then
      if length(v_parent_email) > 254 or not (v_parent_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
        raise exception 'INVALID_IMPORT_ROW:Row % has an invalid parent_email.', v_row_num
          using errcode = 'P0001';
      end if;
    end if;

    v_student_phone := nullif(
      regexp_replace(trim(coalesce(v_elem ->> 'student_phone', '')), '[\s()-]+', '', 'g'),
      ''
    );
    if v_student_phone is not null then
      if v_student_phone ~ '^[6-9][0-9]{9}$' then
        v_student_phone := '+91' || v_student_phone;
      elsif v_student_phone ~ '^91[6-9][0-9]{9}$' then
        v_student_phone := '+' || v_student_phone;
      end if;
      if not (v_student_phone ~ '^(\+91[6-9][0-9]{9}|\+[0-9]{10,15})$')
         or length(v_student_phone) < 10
         or length(v_student_phone) > 20 then
        raise exception 'INVALID_IMPORT_ROW:Row % has an invalid student_phone.', v_row_num
          using errcode = 'P0001';
      end if;
    end if;

    v_dob_raw := nullif(trim(coalesce(v_elem ->> 'date_of_birth', '')), '');
    v_date_of_birth := null;
    if v_dob_raw is not null then
      if not (v_dob_raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
        raise exception 'INVALID_IMPORT_ROW:Row % date_of_birth must be YYYY-MM-DD.', v_row_num
          using errcode = 'P0001';
      end if;
      begin
        v_date_of_birth := v_dob_raw::date;
      exception when others then
        raise exception 'INVALID_IMPORT_ROW:Row % has an invalid calendar date_of_birth.', v_row_num
          using errcode = 'P0001';
      end;
    end if;

    v_enroll_raw := nullif(trim(coalesce(v_elem ->> 'enrollment_date', '')), '');
    if v_enroll_raw is not null then
      if not (v_enroll_raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
        raise exception 'INVALID_IMPORT_ROW:Row % enrollment_date must be YYYY-MM-DD.', v_row_num
          using errcode = 'P0001';
      end if;
      begin
        v_enrollment_date := v_enroll_raw::date;
      exception when others then
        raise exception 'INVALID_IMPORT_ROW:Row % has an invalid calendar enrollment_date.', v_row_num
          using errcode = 'P0001';
      end;
    else
      v_enrollment_date := (now() at time zone 'Asia/Kolkata')::date;
    end if;

    v_gender := nullif(lower(trim(coalesce(v_elem ->> 'gender', ''))), '');
    if v_gender is not null and v_gender not in ('male', 'female', 'other', 'prefer_not_to_say') then
      raise exception 'INVALID_IMPORT_ROW:Row % has invalid gender "%".', v_row_num, v_gender
        using errcode = 'P0001';
    end if;

    v_address := nullif(trim(coalesce(v_elem ->> 'address', '')), '');
    if v_address is not null and length(v_address) > 300 then
      raise exception 'INVALID_IMPORT_ROW:Row % address exceeds 300 characters.', v_row_num
        using errcode = 'P0001';
    end if;

    v_fee_raw := nullif(trim(coalesce(v_elem ->> 'monthly_fee_paise', '')), '');
    if v_fee_raw is not null then
      if v_fee_raw ~* '^(nan|[+-]?infinity)$' then
        raise exception 'INVALID_IMPORT_ROW:Row % monthly_fee_paise must be a finite whole integer.', v_row_num
          using errcode = 'P0001';
      end if;

      begin
        v_fee_num := v_fee_raw::numeric;
      exception when others then
        raise exception 'INVALID_IMPORT_ROW:Row % monthly_fee_paise must be an integer.', v_row_num
          using errcode = 'P0001';
      end;

      if v_fee_num <> trunc(v_fee_num) then
        raise exception 'INVALID_IMPORT_ROW:Row % monthly_fee_paise must be a whole integer without fractional decimals.', v_row_num
          using errcode = 'P0001';
      end if;

      if not (v_fee_num >= 0 and v_fee_num <= 100000000) then
        raise exception 'INVALID_IMPORT_ROW:Row % monthly_fee_paise is out of valid range.', v_row_num
          using errcode = 'P0001';
      end if;

      v_monthly_fee_paise := v_fee_num::integer;
    else
      v_monthly_fee_paise := 0;
    end if;

    v_status := coalesce(nullif(lower(trim(coalesce(v_elem ->> 'status', ''))), ''), 'active');

    v_notes := nullif(trim(coalesce(v_elem ->> 'notes', '')), '');
    if v_notes is not null and length(v_notes) > 1000 then
      raise exception 'INVALID_IMPORT_ROW:Row % notes exceed 1000 characters.', v_row_num
        using errcode = 'P0001';
    end if;

    v_batch_raw := nullif(trim(coalesce(v_elem ->> 'batch_id', '')), '');
    v_batch_id := null;
    if v_batch_raw is not null then
      begin
        v_batch_id := v_batch_raw::uuid;
      exception when others then
        raise exception 'BATCH_NOT_FOUND:Row % batch_id is not a valid UUID.', v_row_num
          using errcode = 'P0001';
      end;

      if not exists (
        select 1
        from public.batches b
        where b.id = v_batch_id
          and b.institute_id = p_institute_id
          and b.status = 'active'
      ) then
        raise exception 'BATCH_NOT_FOUND:Row % references an unknown, archived, or cross-institute batch.', v_row_num
          using errcode = 'P0001';
      end if;
    end if;

    v_student_code := nullif(upper(trim(coalesce(v_elem ->> 'student_code', ''))), '');
    if v_student_code is not null then
      if not (v_student_code ~ '^[A-Z0-9_-]{2,32}$') then
        raise exception 'INVALID_IMPORT_ROW:Row % student_code may contain only letters, numbers, hyphens, and underscores (2-32 chars).', v_row_num
          using errcode = 'P0001';
      end if;

      if exists (
        select 1
        from public.students st
        where st.institute_id = p_institute_id
          and lower(trim(st.student_code)) = lower(v_student_code)
      ) then
        raise exception 'DUPLICATE_STUDENT_CODE:Row % student_code "%" already exists in this institute.', v_row_num, v_student_code
          using errcode = 'P0001';
      end if;
    else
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
      v_full_name,
      v_parent_name,
      v_parent_phone,
      v_parent_email,
      v_student_phone,
      v_date_of_birth,
      v_gender,
      v_address,
      v_enrollment_date,
      v_monthly_fee_paise,
      v_status,
      v_notes,
      v_user_id
    )
    returning * into v_created;

    if v_batch_id is not null then
      insert into public.student_batches (
        institute_id,
        student_id,
        batch_id,
        assigned_by
      )
      values (
        p_institute_id,
        v_created.id,
        v_batch_id,
        v_user_id
      );
    end if;

    if v_status = 'active' then
      v_active_imported := v_active_imported + 1;
    else
      v_inactive_imported := v_inactive_imported + 1;
    end if;

    v_imported_list := v_imported_list || jsonb_build_array(
      jsonb_build_object(
        'id', v_created.id,
        'student_code', v_created.student_code,
        'full_name', v_created.full_name,
        'status', v_created.status,
        'batch_id', v_batch_id
      )
    );
  end loop;

  select count(*)::integer
  into v_active_after
  from public.students st
  where st.institute_id = p_institute_id
    and st.status = 'active';

  return query select
    v_total_rows,
    v_active_imported,
    v_inactive_imported,
    v_active_after,
    v_effective_limit,
    v_imported_list;
end;
$$;

revoke all on function public.import_students_batch(uuid, jsonb) from public, anon;
grant execute on function public.import_students_batch(uuid, jsonb) to authenticated;
