-- ============================================================================
-- PayPage ??? Admin Phase 0 regression/integration suite
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 0 acceptance criteria:
--  (a) authenticated direct call to create_withdrawal_reservation is denied;
--      the service-role (edge-function) context still reserves a pending
--      withdrawal with atomic ledger debit (idempotent replay included).
--  (b) admin_audit() appends a row as an admin and raises for a non-admin.
--  (c) admin_audit_log has no insert/update/delete policy or grant.
--  (d) product-files admin read policy exists and owner policies survive.
--  (e) the six new "recent first" indexes exist.
--  Regression: existing admin RPC grants are untouched (R9 was the only change).
-- ============================================================================

begin;

-- Test helpers live in pg_temp: session-scoped, and rolled back below.
create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated;

create function pg_temp.ok(p_name text, p_ok boolean, p_detail text default '')
returns void
language plpgsql
as $ok_fn$
begin
  insert into pg_temp.t_results values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  if p_ok then
    raise notice 'PASS: % %', p_name, p_detail;
  else
    raise notice 'FAIL: % %', p_name, p_detail;
  end if;
end;
$ok_fn$;

create function pg_temp.impersonate(p_user uuid)
returns void
language sql
as $imp_fn$
  select set_config('request.jwt.claim.sub', p_user::text, true);
$imp_fn$;

-- ------------------------------------------------------- (e) new indexes ----
do $$
begin
  perform pg_temp.ok('index orders_created_at_status_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'orders_created_at_status_idx'));
  perform pg_temp.ok('index bookings_created_at_status_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'bookings_created_at_status_idx'));
  perform pg_temp.ok('index payments_created_at_status_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'payments_created_at_status_idx'));
  perform pg_temp.ok('index withdrawals_created_at_status_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'withdrawals_created_at_status_idx'));
  perform pg_temp.ok('index ledger_entries_created_at_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'ledger_entries_created_at_idx'));
  perform pg_temp.ok('index admin_audit_log_created_at_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'admin_audit_log_created_at_idx'));
end $$;

-- --------------------------------------------------- audit table schema ----
do $$
begin
  perform pg_temp.ok('admin_audit_log table exists',
    exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'admin_audit_log'));
  perform pg_temp.ok('admin_audit_log columns',
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'admin_audit_log'
        and column_name in ('id','actor_id','action','entity_type','entity_id','details','created_at')) = 7);
  perform pg_temp.ok('admin_audit_log actor FK restrict',
    exists (
      select 1 from pg_constraint
      where conname = 'admin_audit_log_actor_id_fkey'
        and confdeltype = 'r'
        and confrelid = 'public.profiles'::regclass
    ));
  perform pg_temp.ok('admin_audit_log RLS enabled',
    (select relrowsecurity from pg_class where oid = 'public.admin_audit_log'::regclass));
end $$;

-- --------------------------------------- (c) no writable policy or grant ----
do $$
begin
  perform pg_temp.ok('no insert/update/delete policies on admin_audit_log',
    not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'admin_audit_log'
        and cmd in ('INSERT','UPDATE','DELETE')
    ));
  perform pg_temp.ok('select policy admin_audit_select present',
    exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'admin_audit_log'
        and policyname = 'admin_audit_select' and cmd = 'SELECT'
    ));
  perform pg_temp.ok('authenticated can select admin_audit_log',
    has_table_privilege('authenticated', 'public.admin_audit_log', 'select'));
  perform pg_temp.ok('authenticated cannot insert/update/delete admin_audit_log',
    not has_table_privilege('authenticated', 'public.admin_audit_log', 'insert')
    and not has_table_privilege('authenticated', 'public.admin_audit_log', 'update')
    and not has_table_privilege('authenticated', 'public.admin_audit_log', 'delete'));
end $$;

-- --------------------- (a) R9 closed: authenticated-role gate removed -------
do $$
begin
  perform pg_temp.ok('authenticated CANNOT execute create_withdrawal_reservation',
    not has_function_privilege('authenticated', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
  perform pg_temp.ok('anon CANNOT execute create_withdrawal_reservation',
    not has_function_privilege('anon', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
  perform pg_temp.ok('service_role CAN execute create_withdrawal_reservation',
    has_function_privilege('service_role', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
end $$;

-- Live proof: an authenticated role that still tries the RPC gets 42501.
set role authenticated;
do $$
begin
  begin
    perform public.create_withdrawal_reservation(gen_random_uuid(), 100, 'reg-r9-denied');
    raise notice 'FAIL: authenticated call unexpectedly succeeded';
  exception when insufficient_privilege then
    raise notice 'PASS: authenticated direct call -> permission denied (42501)';
  end;
end $$;
reset role;

-- ---------------------------------------------- (a) service-role succeeds --
do $$
declare
  v_creator uuid;
  v_r jsonb;
  v_w1 uuid;
  v_bal numeric(12,2);
  v_bal2 text;
begin
  select id into v_creator from public.profiles where role = 'creator' limit 1;
  if v_creator is null then
    raise notice 'SKIP: no creator profile ??? service-role lifecycle assertions skipped.';
    return;
  end if;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values (v_creator, 'sale', 1000.00, 'test', null, 0, 1000.00);

  -- Simulate the create-withdrawal edge-function context: PostgREST sends the
  -- service key with role=service_role and no authenticated sub claim.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claim.sub', '', true);

  v_r := public.create_withdrawal_reservation(v_creator, 200, 'reg-svc-reserve');
  perform pg_temp.ok('service-role reservation ok',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_w1 := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('service-role reservation mints withdrawal id', v_w1 is not null);

  select coalesce(sum(amount), 0) into v_bal from public.ledger_entries where creator_id = v_creator;
  perform pg_temp.ok('atomic ledger debit written (1000 - 200 = 800)', v_bal = 800.00, v_bal::text);

  v_r := public.create_withdrawal_reservation(v_creator, 200, 'reg-svc-reserve');
  perform pg_temp.ok('idempotent replay returns same withdrawal',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'already_exists')::boolean is true
    and (v_r ->> 'withdrawal_id')::uuid = v_w1, v_r::text);

  select coalesce(sum(amount), 0) into v_bal from public.ledger_entries where creator_id = v_creator;
  perform pg_temp.ok('no double debit after replay', v_bal = 800.00, v_bal::text);

  select status into v_bal2 from public.withdrawals where id = v_w1;
  perform pg_temp.ok('reserved withdrawal is pending', v_bal2 = 'pending', v_bal2);
end $$;

-- --------------------------------------- (b) admin_audit() writer + RLS ----
-- Self-provisioning: if no real admin profile exists yet (the state before the
-- Admin UI ships), temporarily promote the oldest profile inside this
-- transaction so the writer + RLS paths are actually exercised. Rollback below
-- discards the promotion. The chosen ids are resolved as postgres (before any
-- `set role authenticated`) and shared via a granted temp table, because
-- profiles RLS hides other rows from an authenticated session.
create temp table pg_temp.test_ids (admin_uuid uuid, other_uuid uuid) on commit drop;
grant select on pg_temp.test_ids to authenticated;

do $$
declare
  v_admin uuid;
  v_other uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist - admin-dependent assertions skipped.';
      insert into pg_temp.test_ids values (null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile inside the transaction (rolled back below).';
  end if;
  select id into v_other from public.profiles where id <> v_admin order by created_at limit 1;
  insert into pg_temp.test_ids values (v_admin, v_other);
end $$;

do $$
declare
  v_admin uuid;
  v_other uuid;
  v_id uuid;
begin
  select admin_uuid, other_uuid into v_admin, v_other from pg_temp.test_ids;
  if v_admin is null then
    return;
  end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_id := public.admin_audit('reg.admin.audit', 'test', null, '{"reg": true}');
  perform pg_temp.ok('admin_audit() returns an id', v_id is not null);

  perform pg_temp.ok('row persisted with actor + details',
    exists (
      select 1 from public.admin_audit_log
      where id = v_id and actor_id = v_admin and action = 'reg.admin.audit'
        and entity_type = 'test' and details ->> 'reg' = 'true'
    ));

  if v_other is not null then
    perform pg_temp.impersonate(v_other);
    begin
      perform public.admin_audit('reg.should.fail', 'test');
      perform pg_temp.ok('non-admin admin_audit() raises not_authorized', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_audit() raises not_authorized', true);
    end;
    return;
  end if;

  raise notice 'SKIP: only one profile exists - non-admin writer check skipped.';
end $$;

-- RLS visibility: an authenticated admin sees the audit row; a creator does not.
set role authenticated;
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_seen int;
  v_denied int;
begin
  select admin_uuid, other_uuid into v_admin, v_other from pg_temp.test_ids;
  if v_admin is null then
    raise notice 'SKIP: no admin profile - RLS visibility assertions skipped.';
    return;
  end if;

  perform pg_temp.impersonate(v_admin);
  select count(*) into v_seen from public.admin_audit_log where action = 'reg.admin.audit';
  perform pg_temp.ok('authenticated admin can select the audit row via RLS', v_seen = 1, v_seen::text);

  if v_other is not null then
    perform pg_temp.impersonate(v_other);
    select count(*) into v_denied from public.admin_audit_log where action = 'reg.admin.audit';
    perform pg_temp.ok('non-admin cannot select the audit row via RLS', v_denied = 0, v_denied::text);
    return;
  end if;

  raise notice 'SKIP: only one profile exists - RLS non-admin check skipped.';
end $$;
reset role;

-- Live proof: direct table insert as authenticated is impossible.
set role authenticated;
do $$
begin
  begin
    insert into public.admin_audit_log (actor_id, action, entity_type)
    values (gen_random_uuid(), 'reg.direct.insert', 'test');
    raise notice 'FAIL: direct admin_audit_log insert unexpectedly succeeded';
  exception when insufficient_privilege then
    raise notice 'PASS: direct admin_audit_log insert -> permission denied';
  end;
end $$;
reset role;

-- ------------------------------------------------------- (d) storage gates --
do $$
declare
  v_obj int;
begin
  perform pg_temp.ok('product-files admin read policy present',
    exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'product_files_admin_read' and cmd = 'SELECT'
        and roles @> array['authenticated'::name]
    ));
  perform pg_temp.ok('product-files owner read policy survives',
    exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and policyname = 'product_files_owner_read'
    ));

  select count(*) into v_obj from storage.objects where bucket_id = 'product-files';
  if v_obj = 0 then
    raise notice 'SKIP: no product-files objects present ??? live object visibility not exercised.';
  end if;
end $$;

-- --------------------------------------------------- regression: admin RPCs --
do $$
begin
  perform pg_temp.ok('review_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.review_withdrawal(uuid,text,text)', 'execute'));
  perform pg_temp.ok('complete_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.complete_withdrawal(uuid,text)', 'execute'));
perform pg_temp.ok('admin_withdrawals still executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)', 'execute'));
  perform pg_temp.ok('admin_audit not executable by anon',
    not has_function_privilege('anon', 'public.admin_audit(text,text,uuid,jsonb)', 'execute'));
end $$;

do $$
begin
  raise notice 'DONE: all Phase 0 assertions above.';
end $$;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;


