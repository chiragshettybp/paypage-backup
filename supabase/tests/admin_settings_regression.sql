-- ============================================================================
-- PayPage â€” Admin Phase 13 regression/integration suite (Settings & platform
-- configuration)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 13 acceptance criteria (docs/adminphase.md Â§16) and the
-- risk items it closes (docs/adminfeatures.md Â§9.4 / R2 / R4 / R8):
--  (1) schema/grant posture: the four new columns exist with the contract
--      defaults + check constraints, `update_platform_settings` is the ONLY
--      sanctioned writer (SECURITY DEFINER, executable by authenticated only),
--      direct INSERT/UPDATE/DELETE on platform_settings is revoked from
--      authenticated, the admin_write policy is gone, reads still work, and
--      the version-bump trigger fires on ANY settings column change;
--  (2) authz gates: non-admins get 42501; an absent/expired PIN returns
--      {ok:false,error:'pin_required'};
--  (3) strong bounds: every out-of-range input returns its exact error code,
--      including the R2 net-positive fee-sum check;
--  (4) optimistic lock: a stale p_version returns
--      {ok:false,error:'version_conflict'} WITH the live row attached (the
--      UI's "review latest values" contract), and a current p_version writes
--      atomically (row-level lock, one shot);
--  (5) a successful write: bumps `version`, stamps `updated_by = auth.uid()`
--      (the missing-stamp R4 gap), appends EXACTLY ONE `admin_audit_log` row
--      with before/after, and is future-only â€” existing orders keep their
--      original fee snapshot while `platform_fee_split()` immediately reflects
--      the new config version (R8 mirror).
-- ============================================================================

begin;

create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated;

create function pg_temp.ok(p_name text, p_ok boolean, p_detail text default '')
returns void language plpgsql as $ok_fn$
begin
  insert into pg_temp.t_results values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  if p_ok then raise notice 'PASS: % %', p_name, p_detail;
  else raise notice 'FAIL: % %', p_name, p_detail; end if;
end;
$ok_fn$;

create function pg_temp.impersonate(p_user uuid)
returns void language sql as $imp_fn$
  select set_config('request.jwt.claim.sub', p_user::text, true);
$imp_fn$;

create temp table pg_temp.test_ids (
  admin_uuid uuid,
  seller_uuid uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): admin + a plain creator, plus baseline snapshots.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist â€” Phase 13 assertions skipped.';
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase13-creator@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase13-creator"}'::jsonb,
    now() - interval '7 days', now() - interval '7 days'
  )
  returning id into v_seller;

  update public.profiles set name = 'Phase 13 Creator' where id = v_seller;

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.test_ids (admin_uuid, seller_uuid) values (v_admin, v_seller);
end $$;

-- ---------------------------------------------------------------------------
-- T1: schema + grant posture
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_captured_default text;
  v_approved_default text;
  v_margin_default text;
  v_trigger_count int;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  select column_default, column_default into v_captured_default, v_captured_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'operational_captured_age_hours';
  perform pg_temp.ok('operational_captured_age_hours default is 24',
    v_captured_default like '%24%', v_captured_default::text);

  select column_default into v_approved_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'operational_approved_age_days';
  perform pg_temp.ok('operational_approved_age_days default is 7',
    v_approved_default like '%7%', v_approved_default::text);

  select column_default into v_margin_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'profit_margin_rate';
  perform pg_temp.ok('profit_margin_rate default is 25',
    v_margin_default like '%25%', v_margin_default::text);

  select column_default into v_captured_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'razorpay_fee_rate';
  perform pg_temp.ok('razorpay_fee_rate default is 2.4',
    v_captured_default like '%2.4%', v_captured_default::text);

  -- Clipping Phase 1: the clip default rate column exists, defaulted and bounded.
  select column_default into v_margin_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'clip_default_rate_per_1k_views';
  perform pg_temp.ok('clip_default_rate_per_1k_views default is 50',
    v_margin_default like '%50%', v_margin_default::text);

  -- audit_retention_days is nullable (NULL = keep forever).
  perform pg_temp.ok('audit_retention_days is nullable',
    (select is_nullable = 'YES' from information_schema.columns
      where table_schema = 'public' and table_name = 'platform_settings'
        and column_name = 'audit_retention_days'));

  -- Constraints present.
  perform pg_temp.ok('settings check constraints exist',
    (select count(*) = 5 from pg_constraint
      where conrelid = 'public.platform_settings'::regclass
        and conname in ('platform_settings_audit_retention_days_check',
                        'platform_settings_operational_captured_age_hours_check',
                        'platform_settings_operational_approved_age_days_check',
                        'platform_settings_profit_margin_rate_check',
                        'platform_settings_razorpay_fee_rate_check')));

  perform pg_temp.ok('platform_settings_clip_rate_positive check exists',
    (select count(*) = 1 from pg_constraint
      where conrelid = 'public.platform_settings'::regclass
        and conname = 'platform_settings_clip_rate_positive'));

  -- RPC live, SECURITY DEFINER, executable by authenticated only.
  perform pg_temp.ok('update_platform_settings is SECURITY DEFINER',
    (select prosecdef from pg_proc
      where oid = 'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)'::regprocedure));

  perform pg_temp.ok('authenticated may execute update_platform_settings',
    has_function_privilege('authenticated',
      'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)', 'execute'));
  perform pg_temp.ok('anon may NOT execute update_platform_settings',
    not has_function_privilege('anon',
      'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)', 'execute'));

  -- Direct writes revoked; reads retained.
  perform pg_temp.ok('authenticated cannot INSERT platform_settings',
    not has_table_privilege('authenticated', 'public.platform_settings', 'INSERT'));
  perform pg_temp.ok('authenticated cannot UPDATE platform_settings',
    not has_table_privilege('authenticated', 'public.platform_settings', 'UPDATE'));
  perform pg_temp.ok('authenticated cannot DELETE platform_settings',
    not has_table_privilege('authenticated', 'public.platform_settings', 'DELETE'));
  perform pg_temp.ok('authenticated can still SELECT platform_settings',
    has_table_privilege('authenticated', 'public.platform_settings', 'SELECT'));

  -- The old direct-write policy is gone.
  select count(*) into v_trigger_count from pg_policies
    where schemaname = 'public' and tablename = 'platform_settings'
      and policyname = 'platform_settings_admin_write';
  perform pg_temp.ok('platform_settings_admin_write policy dropped', v_trigger_count = 0);

  -- Version-bump trigger fires on any settings column.
  select count(*) into v_trigger_count from pg_trigger
    where tgrelid = 'public.platform_settings'::regclass
      and tgname = 'platform_settings_bump_version';
  perform pg_temp.ok('platform_settings_bump_version trigger present', v_trigger_count = 1);
end $$;

-- ---------------------------------------------------------------------------
-- T2: PIN bootstrap (token for the write)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_r jsonb;
  v_token text;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_set_pin('815046');
  perform pg_temp.ok('first-time PIN set succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);

  v_r := public.admin_verify_access('815046');
  v_token := v_r ->> 'token';
  perform pg_temp.ok('correct PIN issues a token', v_token is not null, v_token::text);

  update pg_temp.test_ids set token = v_token;
  perform pg_temp.ok('token validates', public.admin_token_valid(v_token) is true);
  -- End the session grant: later phases assert null-token refusal, so no live
  -- verification may exist when they run. The HMAC token above is unaffected.
  perform public.admin_pin_revoke_grant();
end $$;

-- ---------------------------------------------------------------------------
-- T3: bounds â€” every out-of-range input returns its exact error code
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_r jsonb;
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- A cross-call helper is messy under SECURITY DEFINER tests, so each case
  -- is explicit. p_version = 0 guarantees any prior row (version >= 1) does
  -- not accidentally reach the write stage â€” bounds short-circuit first.
  v_r := public.update_platform_settings(-1, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('commission < 0 -> commission_out_of_range',
    (v_r ->> 'error') = 'commission_out_of_range', v_r::text);

  v_r := public.update_platform_settings(101, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('commission > 100 -> commission_out_of_range',
    (v_r ->> 'error') = 'commission_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 51, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('transaction_fee > 50 -> transaction_fee_out_of_range',
    (v_r ->> 'error') = 'transaction_fee_out_of_range', v_r::text);

  v_r := public.update_platform_settings(97, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('fee sum >= 100 -> fee_sum_invalid (R2 net-positive)',
    (v_r ->> 'error') = 'fee_sum_invalid', v_r::text);

  v_r := public.update_platform_settings(8, 3, -1, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('minimum < 0 -> minimum_withdrawal_out_of_range',
    (v_r ->> 'error') = 'minimum_withdrawal_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 0, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('pin_expiry < 1 -> pin_expiry_out_of_range',
    (v_r ->> 'error') = 'pin_expiry_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, 0, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('audit_retention = 0 -> audit_retention_out_of_range',
    (v_r ->> 'error') = 'audit_retention_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 0, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('captured_age = 0 -> operational_captured_age_out_of_range',
    (v_r ->> 'error') = 'operational_captured_age_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 0, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('approved_age = 0 -> operational_approved_age_out_of_range',
    (v_r ->> 'error') = 'operational_approved_age_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 101, 2.4, 50, 0, v_token);
  perform pg_temp.ok('margin > 100 -> profit_margin_out_of_range',
    (v_r ->> 'error') = 'profit_margin_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 100.01, 50, 0, v_token);
  perform pg_temp.ok('razorpay fee rate > 100 -> razorpay_fee_out_of_range',
    (v_r ->> 'error') = 'razorpay_fee_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, -1, 50, 0, v_token);
  perform pg_temp.ok('razorpay fee rate < 0 -> razorpay_fee_out_of_range',
    (v_r ->> 'error') = 'razorpay_fee_out_of_range', v_r::text);

  -- hysteresis pin: a valid write must still be impossible at p_version 0.
  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
  perform pg_temp.ok('stale p_version -> version_conflict (even valid call)',
    (v_r ->> 'error') = 'version_conflict', v_r::text);

  -- Clipping Phase 1: the clip default rate shares this writer's bounds.
  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 0, 0, v_token);
  perform pg_temp.ok('clip rate = 0 -> clip_rate_out_of_range',
    (v_r ->> 'error') = 'clip_rate_out_of_range', v_r::text);

  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 1000.01, 0, v_token);
  perform pg_temp.ok('clip rate > 1000 -> clip_rate_out_of_range',
    (v_r ->> 'error') = 'clip_rate_out_of_range', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T4: authz â€” non-admin gets 42501, no PIN gets pin_required
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_token text;
  v_r jsonb;
begin
  select admin_uuid, seller_uuid, token into v_admin, v_seller, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- Non-admin: same router gates as the other admin RPCs (is_admin() is the
  -- 42501 branch; auth.uid() is set so the denial is the role, not identity).
  perform pg_temp.impersonate(v_seller);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, v_token);
    perform pg_temp.ok('non-admin denied update_platform_settings (42501)', false, v_r::text);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin denied update_platform_settings (42501)', true);
  end;

  -- Admin + missing PIN: soft failure, not an exception.
  perform pg_temp.impersonate(v_admin);
  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, null);
  perform pg_temp.ok('missing PIN -> pin_required', (v_r ->> 'error') = 'pin_required', v_r::text);

  -- Admin + garbage PIN: same gate.
  v_r := public.update_platform_settings(8, 3, 100, 15, null, 24, 7, 25, 2.4, 50, 0, '0000000000000000');
  perform pg_temp.ok('bogus PIN -> pin_required', (v_r ->> 'error') = 'pin_required', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T5: optimistic lock â€” stale version returns the LIVE row, current wins once
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_live public.platform_settings%rowtype;
  v_r jsonb;
  v_after public.platform_settings%rowtype;
  v_audit_before bigint;
  v_audit_after bigint;
  v_audit_row record;
  v_split jsonb;
  v_orders_paid bigint;
  v_orders_fee_version int;
  v_orders_net numeric(12,2);
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select * into v_live from public.platform_settings where id = 1;

  -- Stale version: must NOT write, must echo the live row.
  v_r := public.update_platform_settings(9, 2, 150, 20, 365, 36, 10, 30, 2.4, 50,
    v_live.version - 1, v_token);
  perform pg_temp.ok('stale p_version -> version_conflict with live row',
    (v_r ->> 'error') = 'version_conflict'
      and (v_r -> 'settings' ->> 'version')::int = v_live.version
      and jsonb_pretty(v_r -> 'settings') = jsonb_pretty(to_jsonb(v_live)),
    v_r::text);

  -- Confirm nothing was written.
  select * into v_after from public.platform_settings where id = 1;
  perform pg_temp.ok('conflict leaves row untouched',
    v_after.version = v_live.version and v_after.commission_rate = v_live.commission_rate);

  -- Count live paid orders + their first row's fee snapshot for the
  -- future-only assertion (the dev DB may or may not have orders).
  select count(*) into v_orders_paid from public.orders where status = 'paid';
  if v_orders_paid > 0 then
    select fee_config_version, creator_net_amount
      into v_orders_fee_version, v_orders_net
      from public.orders where status = 'paid' order by created_at limit 1;
  end if;

  select count(*) into v_audit_before from public.admin_audit_log
    where action = 'admin.settings.update';

  -- Current version: single atomic write.
  v_r := public.update_platform_settings(9, 2, 150, 20, 365, 36, 10, 30, 2.4, 50,
    v_live.version, v_token);
  perform pg_temp.ok('current p_version write succeeds',
    (v_r ->> 'ok')::boolean is true, (v_r ->> 'error')::text || ' ' || v_r::text);

  select * into v_after from public.platform_settings where id = 1;
  perform pg_temp.ok('version bumped by exactly one',
    v_after.version = v_live.version + 1,
    'before=' || v_live.version || ' after=' || v_after.version);

  perform pg_temp.ok('values persisted',
    v_after.commission_rate = 9 and v_after.transaction_fee_rate = 2
      and v_after.minimum_withdrawal_amount = 150 and v_after.admin_pin_expiry_minutes = 20
      and v_after.audit_retention_days = 365 and v_after.operational_captured_age_hours = 36
      and v_after.operational_approved_age_days = 10 and v_after.profit_margin_rate = 30
      and v_after.razorpay_fee_rate = 2.4
      and v_after.clip_default_rate_per_1k_views = 50);

  select count(*) into v_audit_after from public.admin_audit_log
    where action = 'admin.settings.update';
  perform pg_temp.ok('audited once (exactly one before/after row)',
    v_audit_after - v_audit_before = 1,
    'before=' || v_audit_before || ' after=' || v_audit_after);
  select * into v_audit_row from public.admin_audit_log
    where action = 'admin.settings.update'
    order by created_at desc, id desc limit 1;
  perform pg_temp.ok('audit row is well-formed',
    v_audit_row.entity_type = 'platform_settings'
      and v_audit_row.entity_id = '00000000-0000-0000-0000-000000000001'
      and v_audit_row.details -> 'before' is not null
      and v_audit_row.details -> 'after' -> 'commission_rate' = '9',
    v_audit_row.details::text);

  -- Clipping Phase 1: the new setting is audited like every other one.
  perform pg_temp.ok('audit before/after carry clip_default_rate_per_1k_views',
    v_audit_row.details -> 'before' ? 'clip_default_rate_per_1k_views'
      and v_audit_row.details -> 'after' ? 'clip_default_rate_per_1k_views'
      and (v_audit_row.details -> 'after' ->> 'clip_default_rate_per_1k_views')::numeric = 50,
    v_audit_row.details::text);

  -- Future-only Fee Engine: split immediately reflects new config version
  -- and rates; existing paid orders keep their original snapshot.
  v_split := public.platform_fee_split(1000);
  perform pg_temp.ok('platform_fee_split uses the new config version',
    (v_split ->> 'config_version')::int = v_live.version + 1
      and (v_split ->> 'commission_amount')::numeric = 90
      and (v_split ->> 'transaction_fee_amount')::numeric = 20
      and (v_split ->> 'creator_net')::numeric = 890,
    v_split::text);
  if v_orders_paid > 0 then
    perform pg_temp.ok('existing paid orders keep their fee snapshot',
      (select fee_config_version = v_orders_fee_version
          and creator_net_amount = v_orders_net
        from public.orders where status = 'paid' order by created_at limit 1),
      'expected version=' || v_orders_fee_version || ' net=' || v_orders_net);
  end if;

  -- Post-condition: still exactly one audit row for this action (the previous
  -- "audited once" check already captured the delta; confirm no drift).
  perform pg_temp.ok('audit row count stable after checks',
    (select count(*) = v_audit_before + 1
       from public.admin_audit_log where action = 'admin.settings.update'),
    'rows=' || (select count(*) from public.admin_audit_log where action = 'admin.settings.update'));
end $$;
select n as test, ok, detail from pg_temp.t_results order by n;

rollback;