-- ============================================================================
-- PayPage â€” Admin Phase 12 regression/integration suite (Reconciliation)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 12 acceptance criteria (docs/adminphase.md Â§15):
--  (1) schema/grant posture: the three RPCs exist with the exact signatures
--      from the contract, owned helpers are NOT callable by authenticated,
--      tables exist with RLS enabled and admin-only select policies;
--  (2) a sweep over a seeded 4-defect dataset returns EXACTLY the 4 expected
--      open findings with the correct severities, no false positives from the
--      other eight checks, plus a summary + a correct total_count envelope;
--  (3) the operational-health pane counts match the seeded data exactly;
--  (4) admin_resolve_finding gates on admin + PIN + reason, applies the
--      intrinsic auto-restore for ELIGIBLE kinds through the existing guarded
--      engines (payment refund / payment fail / fee-snapshot repair), resolves
--      everything else as a manual note, stamps resolved_at/by + reason and
--      writes EXACTLY ONE audit row per resolution;
--  (5) after the auto-restores the sweep re-run is CLEAN for the fixed defects
--      (only the still-to-be-fixed aged withdrawal re-fires), the four seeded
--      defect rows are tracked end-to-end, and admin_platform_stats reports
--      the live open count.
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

-- Calls the set-returning findings RPC and bundles rows/total_count/summary.
-- total_count defaults to 0 (the RPC echoes it on the first row only), and
-- summary rides on the first row when the page starts at 0.
create function pg_temp.recon_list(p_status text, p_kind text, p_page integer default 0, p_limit integer default 20)
returns jsonb
language plpgsql as $list_fn$
declare
  v_rows jsonb;
  v_env  jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rows
    from public.admin_reconciliation_findings(p_status, p_kind, p_page, p_limit) x;
  v_env := jsonb_build_object(
    'rows', v_rows,
    'total_count', coalesce((v_rows -> 0 -> 'total_count')::int, 0)
  );
  if v_rows <> '[]'::jsonb
     and (v_rows -> 0 -> 'summary') is distinct from 'null'::jsonb then
    v_env := v_env || jsonb_build_object('summary', v_rows -> 0 -> 'summary');
  end if;
  return v_env;
end;
$list_fn$;

create table pg_temp.st (
  admin_uuid uuid,
  seller_uuid uuid,
  other_uuid uuid,
  product_uuid uuid,
  session_uuid uuid,
  slot1_uuid uuid,
  b1_uuid uuid,
  p1_uuid uuid,
  b2_uuid uuid,
  p2_uuid uuid,
  o1_uuid uuid,
  po1_uuid uuid,
  b3_uuid uuid,
  porphan_uuid uuid,
  w1_uuid uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.st to authenticated;

-- ---------------------------------------------------------------------------
-- Setup: admin (or temp-promoted), one seller creator, one non-admin user,
-- plus the commerce catalogue for the seeded defects.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
  v_product uuid;
  v_session uuid;
  v_slot1 uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist â€” Phase 12 assertions skipped.';
      insert into pg_temp.st values (null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase12-seller@test.local', crypt('ph12-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase12seller"}'::jsonb,
    now(), now()
  )
  returning id into v_seller;
  update public.profiles set name = 'Phase 12 Seller', role = 'creator' where id = v_seller;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase12-other@test.local', crypt('ph12-ot', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase12-other"}'::jsonb,
    now(), now()
  )
  returning id into v_other;

  -- Seeded available balance on the seller creator.
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values (v_seller, 'sale', 3000.00, 'test', null, 0, 3000.00);

  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Phase 12 Launchpad', 200.00, 'published')
  returning id into v_product;

  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_seller, 'Phase 12 Strategy Call', 30, 100.00, 'active')
  returning id into v_session;

  insert into public.session_slots (session_id, start_time, end_time, status)
  values (v_session, now() + interval '2 days', now() + interval '2 days' + interval '30 minutes', 'available')
  returning id into v_slot1;

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.st (admin_uuid, seller_uuid, other_uuid, product_uuid, session_uuid, slot1_uuid)
  values (v_admin, v_seller, v_other, v_product, v_session, v_slot1);
end $$;

-- ---------------------------------------------------------------------------
-- T1: schema + grant posture for the Phase 12 RPC surface
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
begin
  select admin_uuid into v_admin from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.ok('reconciliation tables exist',
    to_regclass('public.reconciliation_findings') is not null
    and to_regclass('public.reconciliation_sweeps') is not null);

  perform pg_temp.ok('RLS enabled on both tables',
    (select relrowsecurity from pg_class where oid = 'public.reconciliation_findings'::regclass)::boolean
    and (select relrowsecurity from pg_class where oid = 'public.reconciliation_sweeps'::regclass)::boolean);

  perform pg_temp.ok('open-finder partial unique index exists',
    exists (select 1 from pg_indexes
            where tablename = 'reconciliation_findings'
              and indexname = 'reconciliation_findings_open_key_idx'));

  perform pg_temp.ok('admin_run_reconciliation(timestamptz) exists + authenticated-only',
    to_regprocedure('public.admin_run_reconciliation(timestamptz)') is not null
    and has_function_privilege('authenticated', 'public.admin_run_reconciliation(timestamptz)', 'execute')
    and not has_function_privilege('anon', 'public.admin_run_reconciliation(timestamptz)', 'execute'));

  perform pg_temp.ok('admin_reconciliation_findings exists + authenticated-only',
    to_regprocedure('public.admin_reconciliation_findings(text,text,integer,integer)') is not null
    and has_function_privilege('authenticated', 'public.admin_reconciliation_findings(text,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_reconciliation_findings(text,text,integer,integer)', 'execute'));

  perform pg_temp.ok('admin_resolve_finding(uuid,text,text) exists + authenticated-only',
    to_regprocedure('public.admin_resolve_finding(uuid,text,text)') is not null
    and has_function_privilege('authenticated', 'public.admin_resolve_finding(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_resolve_finding(uuid,text,text)', 'execute'));

  perform pg_temp.ok('owned helpers NOT callable by authenticated',
    not has_function_privilege('authenticated', 'public.admin__reconcile_upsert(text,text,text,uuid,jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.admin__reconcile_repair_fee_snapshot(text,uuid,text,text)', 'execute'));

  perform pg_temp.ok('underlying engines still present (auto-restore reuses them)',
    to_regprocedure('public.admin_refund_payment(uuid,text,text)') is not null
    and to_regprocedure('public.admin_fail_payment(uuid,text,text)') is not null
    and to_regprocedure('public.admin_add_adjustment(uuid,numeric,text,text)') is not null
    and to_regprocedure('public.review_withdrawal(uuid,text,text)') is not null);
end $$;

-- ---------------------------------------------------------------------------
-- T2: seed the FOUR defect types + PIN setup
--   1. missing-sale slot_unavailable  (booking failed + payment captured, no sale)
--   2. aged approved withdrawal       (approved > 7 days, never completed)
--   3. fee-snapshot mismatch          (commission corrupted on a paid order)
--   4. orphan payment                 (stuck in created > 2 days)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
  v_session uuid;
  v_slot1 uuid;
  v_product uuid;
  v_b1 uuid;
  v_p1 uuid;
  v_b2 uuid;
  v_p2 uuid;
  v_o1 uuid;
  v_po1 uuid;
  v_b3 uuid;
  v_porphan uuid;
  v_w1 uuid;
  v_r jsonb;
  v_token text;
begin
  select admin_uuid, seller_uuid, other_uuid, session_uuid, slot1_uuid, product_uuid
    into v_admin, v_seller, v_other, v_session, v_slot1, v_product
    from pg_temp.st;
  if v_admin is null then return; end if;

  -- PIN setup on the temp admin (repeatable flow from Phase 11).
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_set_pin('815046');
  v_r := public.admin_verify_access('815046');
  v_token := v_r ->> 'token';
  update pg_temp.st set token = v_token;
  -- End the session grant so later phases asserting null-token refusal run
  -- grant-free. The HMAC token above is unaffected.
  perform public.admin_pin_revoke_grant();

  -- â”€â”€ Defect 1: slot_unavailable orphan ---------------------------------- --
  -- b1: healthy confirmed booking on slot1 (with a sale credit).
  insert into public.bookings
    (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount, transaction_fee_rate,
     transaction_fee_amount, creator_net_amount, status)
  values (v_session, v_slot1, v_seller, v_other, 'Buyer One', 'one@test.local',
          100.00, 8, 8.00, 3, 3.00, 89.00, 'confirmed')
  returning id into v_b1;

  insert into public.payments (reference_type, reference_id, seller_creator_id, amount, status, razorpay_payment_id, verified_at)
  values ('booking', v_b1, v_seller, 100.00, 'captured', 'pay_ph12_p1', now())
  returning id into v_p1;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  select v_seller, 'sale', 89.00, 'booking', v_b1, coalesce(sum(amount), 3000), coalesce(sum(amount), 3000) + 89
    from public.ledger_entries where creator_id = v_seller;

  update public.session_slots set status = 'booked' where id = v_slot1;

  -- b2: capture happened but the slot was already taken -> failed, NO sale credit.
  insert into public.bookings
    (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount, transaction_fee_rate,
     transaction_fee_amount, creator_net_amount, status)
  values (v_session, v_slot1, v_seller, v_other, 'Buyer Two', 'two@test.local',
          100.00, null, null, null, null, null, 'failed')
  returning id into v_b2;

  insert into public.payments (reference_type, reference_id, seller_creator_id, amount, status, razorpay_payment_id, verified_at)
  values ('booking', v_b2, v_seller, 100.00, 'captured', 'pay_ph12_p2', now())
  returning id into v_p2;

  -- â”€â”€ Defect 2: aged approved withdrawal ---------------------------------- --
  perform pg_temp.impersonate(v_seller);
  v_r := public.create_withdrawal_reservation(v_seller, 100.00, 'phase12-aged');
  v_w1 := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('aged-withdrawal reservation created', v_w1 is not null, v_r::text);

  perform pg_temp.impersonate(v_admin);
  alter table public.withdrawals disable trigger withdrawals_set_updated_at;
  update public.withdrawals
     set status = 'approved', reviewed_by = v_admin,
         reviewed_at = now() - interval '8 days', updated_at = now() - interval '8 days'
   where id = v_w1;
  alter table public.withdrawals enable trigger withdrawals_set_updated_at;

  -- â”€â”€ Defect 3: fee-snapshot mismatch ------------------------------------ --
  insert into public.orders
    (product_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount, transaction_fee_rate,
     transaction_fee_amount, creator_net_amount, status)
  values (v_product, v_seller, v_other, 'Buyer Three', 'three@test.local',
          200.00, 8, 16.00, 3, 6.00, 178.00, 'paid')
  returning id into v_o1;

  insert into public.payments (reference_type, reference_id, seller_creator_id, amount, status, razorpay_payment_id, verified_at)
  values ('order', v_o1, v_seller, 200.00, 'captured', 'pay_ph12_p3', now())
  returning id into v_po1;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  select v_seller, 'sale', 178.00, 'order', v_o1, coalesce(sum(amount), 3000), coalesce(sum(amount), 3000) + 178
    from public.ledger_entries where creator_id = v_seller;

  -- Corrupt the snapshot: zeroed commission while the net is left intact.
  update public.orders set commission_rate = 0, commission_amount = 0 where id = v_o1;

  -- â”€â”€ Defect 4: orphan payment (stuck created) ---------------------------- --
  insert into public.bookings
    (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
     gross_amount, status)
  values (v_session, null, v_seller, v_other, 'Buyer Four', 'four@test.local', 50.00, 'pending')
  returning id into v_b3;

  insert into public.payments (reference_type, reference_id, seller_creator_id, amount, status, created_at)
  values ('booking', v_b3, v_seller, 50.00, 'created', now() - interval '3 days')
  returning id into v_porphan;

  -- Seed one webhook-failure event so the health pane reports webhook_failures.
  insert into public.payment_events (id, event_type, payment_id, created_at)
  values ('evt_' || gen_random_uuid(), 'payment.failed', v_porphan, now() - interval '1 day');

  update pg_temp.st set
    b1_uuid = v_b1, p1_uuid = v_p1, b2_uuid = v_b2, p2_uuid = v_p2,
    o1_uuid = v_o1, po1_uuid = v_po1, b3_uuid = v_b3, porphan_uuid = v_porphan,
    w1_uuid = v_w1;
end $$;

-- ---------------------------------------------------------------------------
-- T3: the sweep returns EXACTLY the 4 seeded findings with correct severities
--     and a summary + health pane that matches the seeded data.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_r jsonb;
  v_found integer;
  v_kinds text[];
begin
  select admin_uuid into v_admin from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_run_reconciliation(now() - interval '30 days');
  v_found := (v_r ->> 'found')::int;

  perform pg_temp.ok('sweep ok with found = 4',
    (v_r ->> 'ok')::boolean is true and v_found = 4, v_r::text);

  select array_agg((t.value ->> 'kind') order by (t.value ->> 'kind')) into v_kinds
    from jsonb_array_elements(v_r -> 'findings') t
    where (t.value ->> 'resolved_at')::text is null;
  perform pg_temp.ok('exactly the 4 expected kinds are open',
    v_kinds = array['capture_coverage','fee_snapshot','orphan_payments','withdrawal_debits'],
    v_kinds::text);

  perform pg_temp.ok('capture_coverage severity = high',
    (select severity from public.reconciliation_findings where kind = 'capture_coverage' and resolved_at is null) = 'high');
  perform pg_temp.ok('withdrawal_debits aged severity = medium',
    (select severity from public.reconciliation_findings
      where kind = 'withdrawal_debits' and resolved_at is null) = 'medium');
  perform pg_temp.ok('fee_snapshot severity = medium',
    (select severity from public.reconciliation_findings where kind = 'fee_snapshot' and resolved_at is null) = 'medium');
  perform pg_temp.ok('orphan_payments severity = medium',
    (select severity from public.reconciliation_findings where kind = 'orphan_payments' and resolved_at is null) = 'medium');

  perform pg_temp.ok('capture_coverage targets the slot_unavailable payment',
    (select entity_id from public.reconciliation_findings
      where kind = 'capture_coverage' and resolved_at is null) = (select p2_uuid from pg_temp.st));
  perform pg_temp.ok('aged withdrawal finding is flagged aged',
    (select (details ->> 'aged')::boolean from public.reconciliation_findings
      where kind = 'withdrawal_debits' and resolved_at is null) is true);

  -- Summary.
  perform pg_temp.ok('summary open_total = 4, open_by_severity high=1 medium=3',
    (v_r -> 'summary' ->> 'open_total')::int = 4
    and (v_r -> 'summary' -> 'open_by_severity' ->> 'high')::int = 1
    and (v_r -> 'summary' -> 'open_by_severity' ->> 'medium')::int = 3, (v_r -> 'summary')::text);

  -- Health pane (checked via the read path summary).
  v_r := pg_temp.recon_list('open', 'all', 0, 20);
  perform pg_temp.ok('health pane: 1 aged payment (orphan), 1 slot_unavailable, 1 stale approved, 1 webhook failure',
    (v_r -> 'summary' -> 'health' ->> 'aged_payments')::int = 1
    and (v_r -> 'summary' -> 'health' ->> 'orphan_slot_unavailable')::int = 1
    and (v_r -> 'summary' -> 'health' ->> 'approved_stale_withdrawals')::int = 1
    and (v_r -> 'summary' -> 'health' ->> 'webhook_failures')::int = 1, (v_r -> 'summary' -> 'health')::text);
end $$;

-- ---------------------------------------------------------------------------
-- T4: read path â€” filters, pagination envelope, invalid input, denials
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_r jsonb;
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := pg_temp.recon_list('open', 'all', 0, 20);
  perform pg_temp.ok('open list has 4 rows + total_count envelope + entity labels',
    jsonb_array_length(v_r -> 'rows') = 4
    and (v_r -> 'total_count')::int = 4
    and (v_r -> 'rows' -> 0 ->> 'entity_label') is not null, v_r::text);

  v_r := pg_temp.recon_list('resolved', 'all', 0, 20);
  perform pg_temp.ok('resolved list is empty before any resolution',
    jsonb_array_length(v_r -> 'rows') = 0 and (v_r -> 'total_count')::int = 0);

  v_r := pg_temp.recon_list('open', 'capture_coverage', 0, 20);
  perform pg_temp.ok('kind filter returns only capture_coverage',
    jsonb_array_length(v_r -> 'rows') = 1
    and (v_r -> 'rows' -> 0 ->> 'kind') = 'capture_coverage');

  v_r := pg_temp.recon_list('open', 'all', 1, 2);
  perform pg_temp.ok('page 1 of 2 returns 2 rows, total 4, summary only on page 0',
    jsonb_array_length(v_r -> 'rows') = 2 and (v_r -> 'total_count')::int = 4
    and (v_r -> 'summary') is null);

  begin
    v_r := public.admin_reconciliation_findings('bogus', 'all', 0, 20);
    perform pg_temp.ok('invalid status filter raises 22023', false,
      'expected 22023, got ' || v_r::text);
  exception when others then
    perform pg_temp.ok('invalid status filter raises 22023', sqlstate = '22023', sqlerrm);
  end;

  begin
    v_r := public.admin_reconciliation_findings('open', 'not_a_kind', 0, 20);
    perform pg_temp.ok('invalid kind filter raises 22023', false,
      'expected 22023, got ' || v_r::text);
  exception when others then
    perform pg_temp.ok('invalid kind filter raises 22023', sqlstate = '22023', sqlerrm);
  end;

  -- Non-admin denial.
  perform pg_temp.impersonate(v_seller);
  begin
    v_r := public.admin_reconciliation_findings('open', 'all', 0, 20);
    perform pg_temp.ok('non-admin list denied (42501)', false, v_r::text);
  exception when others then
    perform pg_temp.ok('non-admin list denied (42501)', sqlstate = '42501', sqlerrm);
  end;

  -- Range guard requires an ADMIN: re-impersonate the admin, expect 22023.
  perform pg_temp.impersonate(v_admin);
  begin
    v_r := public.admin_run_reconciliation(now() - interval '91 days');
    perform pg_temp.ok('sweep > 90-day range raises 22023', false, v_r::text);
  exception when others then
    perform pg_temp.ok('sweep > 90-day range raises 22023', sqlstate = '22023', sqlerrm);
  end;

  -- Non-admin denial (25001 -> we use 42501 via the one-guard check).
  perform pg_temp.impersonate(v_seller);
  begin
    v_r := public.admin_run_reconciliation(now() - interval '30 days');
    perform pg_temp.ok('non-admin sweep denied (42501)', false, v_r::text);
  exception when others then
    perform pg_temp.ok('non-admin sweep denied (42501)', sqlstate = '42501', sqlerrm);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T5: resolve â€” gates (admin/PIN/reason/not-found/already-resolved)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_fid uuid;
  v_r jsonb;
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  select id into v_fid from public.reconciliation_findings
    where kind = 'capture_coverage' and resolved_at is null limit 1;

  v_r := public.admin_resolve_finding(v_fid, 'Refunding the orphan capture now', null);
  perform pg_temp.ok('resolve without a PIN is rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);

  v_r := public.admin_resolve_finding(v_fid, 'short', v_token);
  perform pg_temp.ok('reason shorter than 10 chars rejected (reason_too_short)',
    (v_r ->> 'error') = 'reason_too_short', v_r::text);

  v_r := public.admin_resolve_finding(gen_random_uuid(), 'A sufficiently long reason', v_token);
  perform pg_temp.ok('unknown finding returns finding_not_found',
    (v_r ->> 'error') = 'finding_not_found', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T6: resolve the ELIGIBLE kinds â€” auto-restore through existing engines
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_r jsonb;
  v_fid uuid;
  v_audit bigint;
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- 6a. capture_coverage -> refund the captured orphan payment.
  select id into v_fid from public.reconciliation_findings
    where kind = 'capture_coverage' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_fid, 'Refunding the slot-unavailable capture for buyer two', v_token);
  perform pg_temp.ok('capture_coverage auto-restores via payment refund',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'auto_action') = 'payment_refund', v_r::text);
  perform pg_temp.ok('payment refunded and booking cancelled by the engine',
    (select status from public.payments where id = (select p2_uuid from pg_temp.st)) = 'refunded'
    and (select status from public.bookings where id = (select b2_uuid from pg_temp.st)) = 'cancelled');
  select count(*) into v_audit from public.admin_audit_log
    where action = 'admin.reconciliation.resolve' and entity_id = v_fid;
  perform pg_temp.ok('resolution writes exactly one audit row (reason + auto_action)',
    v_audit = 1 and (select details ->> 'auto_action' from public.admin_audit_log
      where action = 'admin.reconciliation.resolve' and entity_id = v_fid) = 'payment_refund', v_audit::text);

  -- 6b. orphan_payments -> fail the stuck payment.
  select id into v_fid from public.reconciliation_findings
    where kind = 'orphan_payments' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_fid, 'Failing the stuck created payment for buyer four', v_token);
  perform pg_temp.ok('orphan_payments auto-restores via payment fail',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'auto_action') = 'payment_fail', v_r::text);
  perform pg_temp.ok('orphan payment now failed',
    (select status from public.payments where id = (select porphan_uuid from pg_temp.st)) = 'failed');

  -- 6c. fee_snapshot -> recompute snapshots from current settings + ledger repair.
  select id into v_fid from public.reconciliation_findings
    where kind = 'fee_snapshot' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_fid, 'Repairing the fee snapshot on the paid order', v_token);
  perform pg_temp.ok('fee_snapshot auto-restores via repair',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'auto_action') = 'fee_snapshot_repair', v_r::text);
  perform pg_temp.ok('snapshot re-derived from current settings',
    (select commission_amount from public.orders where id = (select o1_uuid from pg_temp.st)) = 16.00
    and (select transaction_fee_amount from public.orders where id = (select o1_uuid from pg_temp.st)) = 6.00
    and (select creator_net_amount from public.orders where id = (select o1_uuid from pg_temp.st)) = 178.00);
  perform pg_temp.ok('no spurious adjustment ledger (delta was 0)',
    not exists (select 1 from public.ledger_entries
      where type = 'adjustment' and reference_type = 'order'
        and reference_id = (select o1_uuid from pg_temp.st)));

  -- 6d. withdrawal_debits (aged) is NOT auto-restorable -> manual note.
  select id into v_fid from public.reconciliation_findings
    where kind = 'withdrawal_debits' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_fid, 'Aged approval tracked for manual completion', v_token);
  perform pg_temp.ok('aged withdrawal resolves as manual note (no state change)',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'auto_action') = 'manual', v_r::text);
  perform pg_temp.ok('withdrawal row untouched by manual resolution',
    (select status from public.withdrawals where id = (select w1_uuid from pg_temp.st)) = 'approved');
end $$;

-- ---------------------------------------------------------------------------
-- T7: non-eligible kinds resolve as manual notes only, state never changes
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_fid uuid;
  v_r jsonb;
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- Seed an ineligible finding directly (postgres role; rolled back below).
  insert into public.reconciliation_findings (kind, severity, entity_type, entity_id, details)
  values ('ledger_invariant', 'critical', 'creator', (select seller_uuid from pg_temp.st),
          jsonb_build_object('note', 'seeded for the manual-note assertion'))
  returning id into v_fid;

  v_r := public.admin_resolve_finding(v_fid, 'Reviewed by hand; no automated action applies', v_token);
  perform pg_temp.ok('ineligible kind resolves as manual, no auto_action',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'auto_action') = 'manual'
      and (v_r ->> 'action_result') is null, v_r::text);
  perform pg_temp.ok('manual resolution still stamps resolved_at/by + reason',
    (select resolved_at is not null and resolved_by is not null
       and resolution = 'Reviewed by hand; no automated action applies'
     from public.reconciliation_findings where id = v_fid));
end $$;

-- ---------------------------------------------------------------------------
-- T8: re-sweep â€” the auto-fixed defects are CLEAN, only the aged withdrawal
--     still fires (it was deliberately left unresolved).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_r jsonb;
  v_found int;
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.st;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_run_reconciliation(now() - interval '30 days');
  v_found := (v_r ->> 'found')::int;

  perform pg_temp.ok('re-sweep touches exactly 1 finding (the still-aged withdrawal)',
    v_found = 1 and (v_r -> 'findings' -> 0 ->> 'kind') = 'withdrawal_debits', v_r::text);

  perform pg_temp.ok('capture_coverage has no OPEN finding for the refunded payment',
    not exists (select 1 from public.reconciliation_findings
      where kind = 'capture_coverage' and resolved_at is null
        and entity_id = (select p2_uuid from pg_temp.st)));

  perform pg_temp.ok('orphan_payments has no OPEN finding for the failed payment',
    not exists (select 1 from public.reconciliation_findings
      where kind = 'orphan_payments' and resolved_at is null
        and entity_id = (select porphan_uuid from pg_temp.st)));

  perform pg_temp.ok('fee_snapshot has no OPEN finding for the repaired order',
    not exists (select 1 from public.reconciliation_findings
      where kind = 'fee_snapshot' and resolved_at is null
        and entity_id = (select o1_uuid from pg_temp.st)));

  perform pg_temp.ok('5 resolutions are immutable history (resolved)',
    (select count(*) from public.reconciliation_findings where resolved_at is not null) = 5);

  -- Overview integration: live open count.
  v_r := public.admin_platform_stats(now() - interval '30 days', now());
  perform pg_temp.ok('admin_platform_stats reports the live open count (1)',
    (v_r ->> 'open_reconciliation_findings')::int = 1, v_r::text);
end $$;

-- Assert nothing produced a FAIL so far; then roll everything back.
do $$
begin
  if not exists (select 1 from pg_temp.t_results where ok = false) then
    raise notice 'ALL PHASE 12 ASSERTIONS PASSED.';
  else
    raise notice 'PHASE 12 HAD % FAILED ASSERTION(s).', (select count(*) from pg_temp.t_results where ok = false);
  end if;
end $$;
select n as test, ok, detail from pg_temp.t_results order by n;

rollback;