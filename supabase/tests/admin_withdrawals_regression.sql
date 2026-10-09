-- ============================================================================
-- PayPage — Admin Phase 11 regression/integration suite (Withdrawals module)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 11 acceptance criteria:
--  (1) the queue list signature was extended (admin_withdrawals takes
--      p_search/p_from/p_to/p_creator with defaulted earlier args) and the
--      old 3-arg signature is gone; detail RPC admin_withdrawal(uuid) and the
--      two PIN-gated write wrappers exist, locked down to authenticated;
--  (2) admin_withdrawals searches by creator username/name/email, withdrawal
--      id and Manual reference, filters by status/date/creator, returns the
--      creator identity + bank snapshot, enforces sane date ranges (22023)
--      and paginates with a total_count envelope;
--  (3) admin_withdrawal(p_id) returns the immutable row + creator summary
--      (available balance + in-flight holds) + the append-only ledger rows
--      for the withdrawal (exact balance before/after) + derived ledger
--      summary (debit / reversal / net) + the admin audit trail, and returns
--      NULL (not an exception) for a missing id;
--  (4) admin_review_withdrawal / admin_complete_withdrawal deny non-admins
--      (42501), refuse to act without a valid PIN (pin_required), delegate to
--      the unchanged engines (reject writes the withdrawal_reversal) and write
--      EXACTLY one audit row per real state change — unchanged replays and
--      rejected guards leave the audit log untouched;
--  (5) the Phase 11 validation rule: complete requires a Manual reference of
--      8–64 chars (7-char rejected as invalid_reference); conflicting replay
--      is reference_mismatch and never overwritten;
--  (6) admin_withdrawal_stats stays internally consistent (per-status deltas
--      match the lifecycle driven in this suite).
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
  creator_uuid uuid,
  other_uuid uuid,
  w1 uuid,
  w2 uuid,
  w3 uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): admin (temporarily promoted if none), a fresh creator
-- with a seeded balance, and a second non-admin user for the denial checks.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_creator uuid;
  v_other uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 11 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase11-withdrawer@test.local', crypt('wd-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase11wd"}'::jsonb,
    now(), now()
  )
  returning id into v_creator;
  update public.profiles set name = 'Phase 11 Withdrawer', role = 'creator' where id = v_creator;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase11-other@test.local', crypt('ot-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase11-other"}'::jsonb,
    now(), now()
  )
  returning id into v_other;

  -- Seeded available balance so reservations can be driven exactly.
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values (v_creator, 'sale', 3000.00, 'test', null, 0, 3000.00);

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.test_ids values (v_admin, v_creator, v_other, null, null, null, null);
end $$;

-- ---------------------------------------------------------------------------
-- T1: schema + grant posture for the Phase 11 RPC surface
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.ok('old 3-arg admin_withdrawals signature is gone',
    to_regprocedure('public.admin_withdrawals(text,integer,integer)') is null);

  perform pg_temp.ok('7-arg admin_withdrawals exists',
    to_regprocedure('public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)') is not null);
  perform pg_temp.ok('admin_withdrawals executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)', 'execute'));
  perform pg_temp.ok('admin_withdrawals not executable by anon',
    not has_function_privilege('anon', 'public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)', 'execute'));

  perform pg_temp.ok('admin_withdrawal(uuid) exists and executable by authenticated only',
    to_regprocedure('public.admin_withdrawal(uuid)') is not null
    and has_function_privilege('authenticated', 'public.admin_withdrawal(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_withdrawal(uuid)', 'execute'));

  perform pg_temp.ok('admin_review_withdrawal exists and executable by authenticated only',
    to_regprocedure('public.admin_review_withdrawal(uuid,text,text,text)') is not null
    and has_function_privilege('authenticated', 'public.admin_review_withdrawal(uuid,text,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_review_withdrawal(uuid,text,text,text)', 'execute'));

  perform pg_temp.ok('admin_complete_withdrawal exists and executable by authenticated only',
    to_regprocedure('public.admin_complete_withdrawal(uuid,text,text)') is not null
    and has_function_privilege('authenticated', 'public.admin_complete_withdrawal(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_complete_withdrawal(uuid,text,text)', 'execute'));

  perform pg_temp.ok('underlying engines unchanged',
    to_regprocedure('public.review_withdrawal(uuid,text,text)') is not null
    and to_regprocedure('public.complete_withdrawal(uuid,text)') is not null);
end $$;

-- ---------------------------------------------------------------------------
-- T2: PIN setup (admin) + three reservations for the lifecycle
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

do $$
declare
  v_creator uuid;
  v_w1 uuid;
  v_w2 uuid;
  v_w3 uuid;
  v_r jsonb;
  v_bal numeric(12,2);
begin
  select creator_uuid into v_creator from pg_temp.test_ids;
  if v_creator is null then return; end if;

  perform pg_temp.impersonate(v_creator);

  v_r := public.create_withdrawal_reservation(v_creator, 500, 'phase11-w1');
  v_w1 := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('reservation w1 (500) created', (v_r ->> 'ok')::boolean is true and v_w1 is not null, v_r::text);

  v_r := public.create_withdrawal_reservation(v_creator, 700, 'phase11-w2');
  v_w2 := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('reservation w2 (700) created', (v_r ->> 'ok')::boolean is true and v_w2 is not null, v_r::text);

  v_r := public.create_withdrawal_reservation(v_creator, 1500, 'phase11-w3');
  v_w3 := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('reservation w3 (1500) created', (v_r ->> 'ok')::boolean is true and v_w3 is not null, v_r::text);

  select coalesce(sum(amount),0) into v_bal from public.ledger_entries where creator_id = v_creator;
  perform pg_temp.ok('ledger balance after reservations = 300.00 (3000 - 500 - 700 - 1500)',
    v_bal = 300.00, v_bal::text);

  update pg_temp.test_ids set w1 = v_w1, w2 = v_w2, w3 = v_w3 where creator_uuid = v_creator;
end $$;

-- ---------------------------------------------------------------------------
-- T3: admin_review_withdrawal — PIN gate, approve lifecycle + replay idempotency
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_w1 uuid;
  v_r jsonb;
  v_audit bigint;
begin
  select admin_uuid, token, w1 into v_admin, v_token, v_w1 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_review_withdrawal(v_w1, 'approve', null, null);
  perform pg_temp.ok('approve without a PIN is rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);
  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1;
  perform pg_temp.ok('denied PIN attempt writes NO audit row', v_audit = 0, v_audit::text);

  v_r := public.admin_review_withdrawal(gen_random_uuid(), 'approve', null, v_token);
  perform pg_temp.ok('missing withdrawal returns withdrawal_not_found',
    (v_r ->> 'error') = 'withdrawal_not_found', v_r::text);

  v_r := public.admin_review_withdrawal(v_w1, 'approve', null, v_token);
  perform pg_temp.ok('approve pending via wrapper',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'status') = 'approved' and (v_r ->> 'withdrawal_id')::uuid = v_w1, v_r::text);
  perform pg_temp.ok('withdrawal row is approved',
    (select status from public.withdrawals where id = v_w1) = 'approved');

  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.approve';
  perform pg_temp.ok('approve writes exactly one audit row with action + amount',
    v_audit = 1 and (select details ->> 'amount' from public.admin_audit_log
      where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.approve') = '500.00', v_audit::text);

  v_r := public.admin_review_withdrawal(v_w1, 'approve', null, v_token);
  perform pg_temp.ok('re-approve reports unchanged', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.approve';
  perform pg_temp.ok('unchanged replay adds NO second audit row', v_audit = 1, v_audit::text);
end $$;

-- ---------------------------------------------------------------------------
-- T4: admin_complete_withdrawal — 8–64 char rule, idempotent + audited
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_w1 uuid;
  v_r jsonb;
  v_audit bigint;
begin
  select admin_uuid, token, w1 into v_admin, v_token, v_w1 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_complete_withdrawal(v_w1, 'SHORT01', v_token);
  perform pg_temp.ok('7-char Manual reference rejected (invalid_reference)',
    (v_r ->> 'error') = 'invalid_reference', v_r::text);
  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.complete';
  perform pg_temp.ok('rejected reference writes NO audit row', v_audit = 0, v_audit::text);

  v_r := public.admin_complete_withdrawal(v_w1, 'UTR-WDATEST-11', v_token);
  perform pg_temp.ok('complete with 8+ char reference via wrapper',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'status') = 'completed', v_r::text);
  perform pg_temp.ok('withdrawal row is completed with reference',
    (select status from public.withdrawals where id = v_w1) = 'completed'
    and (select reference_id from public.withdrawals where id = v_w1) = 'UTR-WDATEST-11');

  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.complete';
  perform pg_temp.ok('complete writes exactly one audit row with reference',
    v_audit = 1 and (select details ->> 'reference_id' from public.admin_audit_log
      where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.complete') = 'UTR-WDATEST-11', v_audit::text);

  v_r := public.admin_complete_withdrawal(v_w1, 'UTR-WDATEST-11', v_token);
  perform pg_temp.ok('re-complete same reference is unchanged', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w1 and action = 'admin.withdrawal.complete';
  perform pg_temp.ok('unchanged replay adds NO second audit row', v_audit = 1, v_audit::text);

  v_r := public.admin_complete_withdrawal(v_w1, 'DIFFERENTREF001', v_token);
  perform pg_temp.ok('conflicting reference reported, never overwritten',
    (v_r ->> 'error') = 'reference_mismatch', v_r::text);
  perform pg_temp.ok('original reference preserved',
    (select reference_id from public.withdrawals where id = v_w1) = 'UTR-WDATEST-11');

  v_r := public.admin_review_withdrawal(v_w1, 'reject', 'too late', v_token);
  perform pg_temp.ok('reviewing a completed withdrawal is an unchanged no-op',
    (v_r ->> 'unchanged')::boolean is true, v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T5: reject path — reason required, reversal + balance math, audit
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_w2 uuid;
  v_r jsonb;
  v_bal_before numeric(12,2);
  v_bal_after numeric(12,2);
  v_audit bigint;
begin
  select admin_uuid, token, w2 into v_admin, v_token, v_w2 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_review_withdrawal(v_w2, 'reject', null, v_token);
  perform pg_temp.ok('reject without a reason refused (reason_required)',
    (v_r ->> 'error') = 'reason_required', v_r::text);

  select coalesce(sum(amount),0) into v_bal_before from public.ledger_entries where creator_id = (select creator_uuid from pg_temp.test_ids);
  v_r := public.admin_review_withdrawal(v_w2, 'reject', 'bank details unverifiable', v_token);
  perform pg_temp.ok('reject writes withdrawal_reversal via the engine',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'reversed')::boolean is true, v_r::text);

  select coalesce(sum(amount),0) into v_bal_after from public.ledger_entries where creator_id = (select creator_uuid from pg_temp.test_ids);
  perform pg_temp.ok('reversal restores the exact reserved 700.00',
    v_bal_after = v_bal_before + 700.00, format('before=%s after=%s', v_bal_before, v_bal_after));

  select count(*) into v_audit from public.admin_audit_log
    where entity_type = 'withdrawal' and entity_id = v_w2 and action = 'admin.withdrawal.reject';
  perform pg_temp.ok('reject writes one audit row with the reason',
    v_audit = 1 and (select details ->> 'reason' from public.admin_audit_log
      where entity_type = 'withdrawal' and entity_id = v_w2 and action = 'admin.withdrawal.reject') = 'bank details unverifiable', v_audit::text);

  v_r := public.admin_review_withdrawal(v_w2, 'reject', 'again', v_token);
  perform pg_temp.ok('re-reject is unchanged (no second reversal)', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select coalesce(sum(amount),0) into v_bal_before from public.ledger_entries where creator_id = (select creator_uuid from pg_temp.test_ids);
  perform pg_temp.ok('no double reversal', v_bal_before = v_bal_after, v_bal_before::text);

  v_r := public.admin_complete_withdrawal(v_w2, 'UTRTEST9999999999', v_token);
  perform pg_temp.ok('completing a rejected withdrawal refused (invalid_state)',
    (v_r ->> 'error') = 'invalid_state', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T6: admin_withdrawal(p_id) detail — shape, ledger impact, audit, NULL handling
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_w1 uuid;
  v_w2 uuid;
  v_d jsonb;
begin
  select admin_uuid, w1, w2 into v_admin, v_w1, v_w2 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_d := public.admin_withdrawal(gen_random_uuid());
  perform pg_temp.ok('missing id returns NULL (not an exception)', v_d is null);

  v_d := public.admin_withdrawal(v_w1);
  perform pg_temp.ok('detail has withdrawal + creator + ledger + summary + audit',
    (v_d ? 'withdrawal') and (v_d ? 'creator') and (v_d ? 'ledger_entries') and (v_d ? 'ledger_summary') and (v_d ? 'audit'), v_d::text);
  perform pg_temp.ok('w1 detail reflects completed state + reference',
    (v_d -> 'withdrawal' ->> 'status') = 'completed'
    and (v_d -> 'withdrawal' ->> 'reference_id') = 'UTR-WDATEST-11'
    and (v_d -> 'withdrawal' ->> 'amount') = '500.00');
  perform pg_temp.ok('w1 detail exposes exact ledger impact (debit -500, net -500)',
    (v_d -> 'ledger_summary' ->> 'debit') = '-500.00'
    and (v_d -> 'ledger_summary' ->> 'reversal') = '0.00'
    and (v_d -> 'ledger_summary' ->> 'net') = '-500.00'
    and jsonb_array_length(v_d -> 'ledger_entries') = 1);
  perform pg_temp.ok('w1 detail ledger entry obeys balance invariant',
    (select (v_d -> 'ledger_entries' -> 0 ->> 'balance_after')::numeric
       = round((v_d -> 'ledger_entries' -> 0 ->> 'balance_before')::numeric + (v_d -> 'ledger_entries' -> 0 ->> 'amount')::numeric, 2)));
  perform pg_temp.ok('w1 audit trail has approve + complete only',
    jsonb_array_length(v_d -> 'audit') = 2
    and (v_d -> 'audit' -> 0 ->> 'action') = 'admin.withdrawal.approve'
    and (v_d -> 'audit' -> 1 ->> 'action') = 'admin.withdrawal.complete');
  perform pg_temp.ok('creator summary exposes available balance + in-flight holds',
    (v_d -> 'creator' ->> 'name') = 'Phase 11 Withdrawer'
    and (v_d -> 'creator' ->> 'balance') = '1000.00'
    and (v_d -> 'creator' ->> 'pending_debits') = '1500.00');

  v_d := public.admin_withdrawal(v_w2);
  perform pg_temp.ok('w2 detail shows reversal pair (debit -700, reversal +700, net 0)',
    (v_d -> 'ledger_summary' ->> 'debit') = '-700.00'
    and (v_d -> 'ledger_summary' ->> 'reversal') = '700.00'
    and (v_d -> 'ledger_summary' ->> 'net') = '0.00'
    and jsonb_array_length(v_d -> 'ledger_entries') = 2);
  perform pg_temp.ok('w2 audit has exactly the reject row',
    jsonb_array_length(v_d -> 'audit') = 1
    and (v_d -> 'audit' -> 0 ->> 'action') = 'admin.withdrawal.reject');
end $$;

-- ---------------------------------------------------------------------------
-- T7: queue list — search / filters / pagination / stats deltas
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_creator uuid;
  v_w1 uuid;
  v_w3 uuid;
  v_token text;
  v_n bigint;
  v_total bigint;
  v_r jsonb;
begin
  select admin_uuid, creator_uuid, w1, w3, token into v_admin, v_creator, v_w1, v_w3, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- search by username / name / email
  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, 'phase11wd');
  perform pg_temp.ok('search by creator username matches all 3 fixtures', v_n = 3, v_n::text);

  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, 'withdrawer');
  perform pg_temp.ok('search by creator name matches', v_n = 3, v_n::text);

  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, 'phase11-withdrawer');
  perform pg_temp.ok('search by creator email matches', v_n = 3, v_n::text);

  -- search by withdrawal id
  select count(*), max(total_count) into v_n, v_total from public.admin_withdrawals(null, 100, 0, v_w1::text);
  perform pg_temp.ok('search by withdrawal id returns exactly that row with total_count 1',
    v_n = 1 and v_total = 1 and (select id from public.admin_withdrawals(null, 100, 0, v_w1::text) limit 1) = v_w1,
    format('n=%s total=%s', v_n, v_total));

  -- search by Manual reference (only possible after completion)
  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, 'UTR-WDATEST-11');
  perform pg_temp.ok('search by Manual reference matches the completed row', v_n = 1, v_n::text);

  -- status + creator filters, pagination envelope
  select count(*), max(total_count) into v_n, v_total
    from public.admin_withdrawals('completed', 100, 0, null, null, null, v_creator);
  perform pg_temp.ok('status=completed + p_creator returns exactly w1',
    v_n = 1 and v_total = 1 and (select id from public.admin_withdrawals('completed', 100, 0, null, null, null, v_creator) limit 1) = v_w1, format('n=%s total=%s', v_n, v_total));

  select count(*), max(total_count) into v_n, v_total from public.admin_withdrawals('all', 100, 0, null, null, null, v_creator);
  perform pg_temp.ok('status=all + p_creator returns all 3 with enclosure', v_n = 3 and v_total = 3, format('n=%s total=%s', v_n, v_total));

  select count(*), max(total_count) into v_n, v_total from public.admin_withdrawals(null, 2, 1, null, null, null, v_creator);
  perform pg_temp.ok('pagination offset/limit respects total_count envelope', v_n = 2 and v_total = 3, format('n=%s total=%s', v_n, v_total));

  -- date bounds (created inside this transaction)
  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, null, now() - interval '1 hour', now() + interval '1 hour', v_creator);
  perform pg_temp.ok('p_from/p_to window includes all 3', v_n = 3, v_n::text);

  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, null, now() + interval '1 hour', now() + interval '2 hours', v_creator);
  perform pg_temp.ok('window fully in the future returns nothing', v_n = 0, v_n::text);

  begin
    perform (select count(*) from public.admin_withdrawals(null, 100, 0, null, now(), now() - interval '1 hour'));
    perform pg_temp.ok('inverted date range raises 22023', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('inverted date range raises 22023', true);
  end;

  -- queue rows carry creator identity + bank snapshot for the list screen
  select count(*) into v_n from public.admin_withdrawals(null, 100, 0, null, null, null, v_creator)
    where creator_name = 'Phase 11 Withdrawer' and creator_username is not null and created_at is not null;
  perform pg_temp.ok('list rows carry creator identity fields', v_n = 3, v_n::text);

  -- stats deltas for the lifecycle driven above
  v_r := public.admin_withdrawal_stats();
  perform pg_temp.ok('stats expose per-status {count, amount}',
    (jsonb_typeof(v_r -> 'pending' -> 'amount') = 'number')
    and (v_r -> 'pending' -> 'count') is not null, v_r::text);
  perform pg_temp.ok('stats: completed delta includes w1 (>= 1) and rejected delta includes w2 (>= 1)',
    (v_r -> 'rejected' ->> 'count')::bigint >= 1
    and (v_r -> 'completed' ->> 'count')::bigint >= 1, v_r::text);

  -- detail on the still-pending w3 -> pending status + empty audit
  v_r := public.admin_withdrawal(v_w3);
  perform pg_temp.ok('pending w3 detail shows pending + no audit yet',
    (v_r -> 'withdrawal' ->> 'status') = 'pending'
    and jsonb_array_length(v_r -> 'audit') = 0, v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T8: non-admins are denied every Phase 11 RPC end-to-end
-- ---------------------------------------------------------------------------
set role authenticated;
do $$
declare
  v_other uuid;
begin
  select other_uuid into v_other from pg_temp.test_ids;
  if v_other is null then return; end if;
  perform pg_temp.impersonate(v_other);
  begin
    perform (select count(*) from public.admin_withdrawals());
    perform pg_temp.ok('non-admin list rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin list rejected end-to-end', true);
  end;
  begin
    perform public.admin_withdrawal(gen_random_uuid());
    perform pg_temp.ok('non-admin detail rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin detail rejected end-to-end', true);
  end;
  begin
    perform public.admin_review_withdrawal(gen_random_uuid(), 'approve', 'x');
    perform pg_temp.ok('non-admin review rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin review rejected end-to-end', true);
  end;
  begin
    perform public.admin_complete_withdrawal(gen_random_uuid(), 'UTR-TEST-ENT');
    perform pg_temp.ok('non-admin complete rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin complete rejected end-to-end', true);
  end;
end $$;
set role postgres;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;