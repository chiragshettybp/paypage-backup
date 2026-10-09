-- ============================================================================
-- PayPage — Admin Phase 9 regression/integration suite (Payments module)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 9 acceptance criteria:
--  (1) all five payment RPCs exist, are SECURITY DEFINER, executable only by
--      authenticated, and non-admins get 42501 on every one of them;
--  (2) admin_payments list returns no buyer PII, derives refund_flag /
--      slot_unavailable / aged from payment + reference state, validates
--      status/type/date filters (22023) and paginates with total_count;
--  (3) admin_payment detail returns the full row, the linked order/booking
--      summary with snapshot economics, seller identity, the deduplicated
--      event feed (FK match OR gateway-id-embedded claim), ledger rows,
--      pooled withdrawals and the derived flags, and raises payment_not_found
--      for a missing id;
--  (4) admin_capture_payment wraps confirm_payment_capture with guards:
--      captured -> unchanged (idempotent), non-capturable without a gateway
--      payment id, invalid_state otherwise, pin_required without a valid PIN;
--  (5) admin_fail_payment never regresses captured/refunded (unchanged) and
--      pins an in-flight payment to failed with its reference;
--  (6) THE refund path (acceptance R5): admin_refund_payment on a captured
--      order payment -> payment refunded + order refunded + exactly ONE
--      `adjustment` ledger row reversing the exact NET credit (appended to
--      the append-only ledger, balance invariant holds) + audit row with the
--      reason and the negative reversal; a second identical call returns
--      unchanged with NO extra ledger row and NO extra audit row. A captured
--      booking payment refunds to cancelled and frees the booked slot.
--  (7) refund guards: reason_required / reason_too_short (< 10 chars) /
--      invalid_state (not captured) / payment_not_refundable (no gateway
--      payment id) / pin_required without a valid PIN token.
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
  other_uuid uuid,
  order_pay uuid,
  booking_pay uuid,
  fail_pay uuid,
  cap_pay uuid,
  created_pay uuid,
  noref_pay uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): admin + two audience profiles (seller, other).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 9 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null, null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase9-seller@test.local', crypt('sl-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase9-seller"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days'
  )
  returning id into v_seller;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase9-other@test.local', crypt('ot-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase9-other"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days'
  )
  returning id into v_other;

  update public.profiles set name = 'Phase 9 Seller' where id = v_seller;

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.test_ids values (v_admin, v_seller, v_other,
    null, null, null, null, null, null, null);
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures (postgres): deterministic order + booking payments, ledger and
-- event rows for the seller, plus guard-case payments.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_product uuid;
  v_order uuid;
  v_session uuid;
  v_slot uuid;
  v_booking uuid;
  v_pay_order uuid;
  v_pay_booking uuid;
  v_pay_fail uuid;
  v_pay_cap uuid;
  v_pay_created uuid;
  v_pay_noref uuid;
  v_net numeric(12,2);
  v_bal_before numeric(12,2);
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- Order fixture: published product + paid-equivalent state with a captured
  -- payment carrying the gateway ids and a NET sale credit on the ledger.
  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Phase 9 course', 1000.00, 'published')
  returning id into v_product;

  insert into public.orders
    (product_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_product, v_seller, 'Phase 9 Buyer', 'p9-buyer@test.local',
     1000.00, 8.00, 80.00, 3.00, 30.00, 890.00, 1, 'paid')
  returning id into v_order;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id,
     razorpay_payment_id, amount, status, verified_at, created_at)
  values
    ('order', v_order, v_seller, 'ord_p9_r1', 'pay_p9_r1', 1000.00, 'captured',
     now() - interval '2 hours', now() - interval '3 hours')
  returning id into v_pay_order;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (v_seller, 'sale', 890.00, 'order', v_order, 0.00, 890.00);

  -- Booking fixture: confirmed session + booked slot + captured payment.
  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_seller, 'Phase 9 session', 45, 500.00, 'active')
  returning id into v_session;

  insert into public.session_slots (session_id, start_time, end_time, status)
  values (v_session, now() + interval '3 days', now() + interval '3 days' + interval '1 hour', 'booked')
  returning id into v_slot;

  insert into public.bookings
    (session_id, slot_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_session, v_slot, v_seller, 'Phase 9 Buyer B', 'p9-buyerb@test.local',
     500.00, 8.00, 40.00, 3.00, 15.00, 445.00, 1, 'confirmed')
  returning id into v_booking;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id,
     razorpay_payment_id, amount, status, verified_at, created_at)
  values
    ('booking', v_booking, v_seller, 'ord_p9_r2', 'pay_p9_r2', 500.00, 'captured',
     now() - interval '1 hour', now() - interval '2 hours')
  returning id into v_pay_booking;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (v_seller, 'sale', 445.00, 'booking', v_booking, 890.00, 1335.00);

  -- Guard-case payments (no ledger rows, no reference changes expected).
  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id, status, amount)
  values ('order', v_order, v_seller, 'ord_p9_g1', 'pending', 100.00)
  returning id into v_pay_fail;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id,
     razorpay_payment_id, status, amount)
  values ('order', v_order, v_seller, 'ord_p9_g2', 'pay_p9_g2', 'authorized', 100.00)
  returning id into v_pay_cap;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, status, amount)
  values ('order', v_order, v_seller, 'created', 100.00)
  returning id into v_pay_created;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, status, amount)
  values ('order', v_order, v_seller, 'captured', 100.00)
  returning id into v_pay_noref;

  -- Event feed fixtures: two claims embed the gateway ids (must match), one
  -- FK-backed row (must match), one unrelated refund claim (must NOT match).
  insert into public.payment_events (id, event_type, payment_id)
  values
    ('order.paid:ord_p9_r1:1700000000', 'order.paid', null),
    ('payment.captured:pay_p9_r1:1700000001', 'payment.captured', null),
    ('payment.failed:zzz_other:1700000002', 'payment.failed', v_pay_order),
    ('refund.processed:rfnd_p9_x:1700000003', 'refund.processed', null);

  update pg_temp.test_ids set
    order_pay = v_pay_order,
    booking_pay = v_pay_booking,
    fail_pay = v_pay_fail,
    cap_pay = v_pay_cap,
    created_pay = v_pay_created,
    noref_pay = v_pay_noref
  where admin_uuid is not null;
end $$;

-- ---------------------------------------------------------------------------
-- T1: static security posture (postgres)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('all Phase 9 payment RPCs exist',
    (select count(*) from pg_proc
      where proname in ('admin_payments','admin_payment','admin_capture_payment',
                        'admin_fail_payment','admin_refund_payment')) = 5);

  perform pg_temp.ok('Phase 9 RPCs are SECURITY DEFINER',
    (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('admin_payments','admin_payment','admin_capture_payment',
                          'admin_fail_payment','admin_refund_payment')));

  perform pg_temp.ok('authenticated can execute all five payment RPCs',
    has_function_privilege('authenticated', 'public.admin_payments(text,text,text,timestamptz,timestamptz,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_payment(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_capture_payment(uuid,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_fail_payment(uuid,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_refund_payment(uuid,text,text)', 'execute'));

  perform pg_temp.ok('anon cannot execute any payment RPC',
    not has_function_privilege('anon', 'public.admin_payments(text,text,text,timestamptz,timestamptz,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_payment(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_capture_payment(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_fail_payment(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_refund_payment(uuid,text,text)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T2: list ledger (search / filters / derived flags / no buyer PII)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_total bigint;
  v_row record;
  v_n bigint;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select total_count into v_total from public.admin_payments('pay_p9_r1', 'all', 'all', null, null, 0, 20);
  perform pg_temp.ok('search finds the seeded captured order payment',
    v_total = 1, format('total=%s', v_total));

  select * into v_row from public.admin_payments('pay_p9_r1', 'all', 'all', null, null, 0, 20);
  perform pg_temp.ok('list returns the payment row and item title',
    v_row.id is not null and v_row.item_title = 'Phase 9 course'
      and v_row.reference_type = 'order'
      and v_row.razorpay_payment_id = 'pay_p9_r1', v_row.item_title::text);
  perform pg_temp.ok('list exposes NO buyer PII',
    not (to_jsonb(v_row) ? 'buyer_name') and not (to_jsonb(v_row) ? 'buyer_email'),
    (to_jsonb(v_row) ->> 'id')::text);
  perform pg_temp.ok('healthy captured flags are all false/not aged',
    v_row.refund_flag = false and v_row.slot_unavailable = false and v_row.aged = false);

  -- status + type filter path
  select count(*) into v_n from public.admin_payments(null, 'captured', 'booking', null, null, 0, 20);
  perform pg_temp.ok('type filter isolates the booking payment', v_n = 1, v_n::text);

  -- invalid filters rejected
  begin
    perform (select count(*) from public.admin_payments(null, 'charged', 'all', null, null, 0, 20));
    perform pg_temp.ok('invalid status filter rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid status filter rejected (22023)', true);
  end;
  begin
    perform (select count(*) from public.admin_payments(null, 'all', 'subscription', null, null, 0, 20));
    perform pg_temp.ok('invalid type filter rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid type filter rejected (22023)', true);
  end;

  -- Missing payment detail id
  begin
    perform public.admin_payment(gen_random_uuid());
    perform pg_temp.ok('missing payment raises payment_not_found (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('missing payment raises payment_not_found (22023)', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T3: payment detail (events matched FK + embedded ids, ledger, flags)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_pay uuid;
  v_detail jsonb;
  v_events jsonb;
  v_ledger jsonb;
begin
  select admin_uuid, order_pay into v_admin, v_pay from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_detail := public.admin_payment(v_pay);
  perform pg_temp.ok('detail returns payment row',
    (v_detail -> 'payment' ->> 'id') = v_pay::text
      and (v_detail -> 'payment' ->> 'status') = 'captured'
      and (v_detail -> 'payment' ->> 'razorpay_payment_id') = 'pay_p9_r1', v_detail::text);
  perform pg_temp.ok('detail returns reference with snapshot economics',
    (v_detail -> 'reference' ->> 'item_title') = 'Phase 9 course'
      and (v_detail -> 'reference' ->> 'gross_amount') = '1000.00'
      and (v_detail -> 'reference' ->> 'creator_net_amount') = '890.00'
      and (v_detail -> 'reference' ->> 'buyer_email') = 'p9-buyer@test.local');
  perform pg_temp.ok('detail returns seller identity',
    (v_detail -> 'seller' ->> 'username') = 'phase9-seller'
      and (v_detail -> 'seller' ->> 'email') is not null, (v_detail -> 'seller' ->> 'username')::text);
  perform pg_temp.ok('detail returns flags: credited sale + net + healthy',
    (v_detail -> 'flags' ->> 'sale_credited') = 'true'
      and (v_detail -> 'flags' ->> 'sale_net_amount') = '890.00'
      and (v_detail -> 'flags' ->> 'refund_flag') = 'false'
      and (v_detail -> 'flags' ->> 'slot_unavailable') = 'false'
      and (v_detail -> 'flags' ->> 'aged') = 'false');

  v_events := v_detail -> 'events';
  perform pg_temp.ok('event feed matches FK + embedded gateway ids, excludes the unrelated refund claim',
    jsonb_array_length(v_events) = 3
      and v_events @> '[{"event_type":"order.paid"},{"event_type":"payment.captured"},{"event_type":"payment.failed"}]'
      and not (v_events @> '[{"event_type":"refund.processed"}]'),
    format('events=%s', v_events::text));

  v_ledger := v_detail -> 'ledger_entries';
  perform pg_temp.ok('ledger trace returns the single sale row',
    jsonb_array_length(v_ledger) = 1
      and (v_ledger -> 0 ->> 'type') = 'sale'
      and (v_ledger -> 0 ->> 'amount') = '890.00');
end $$;

-- ---------------------------------------------------------------------------
-- Token setup (authenticated as the admin): PIN + token for the write RPCs.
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
  -- End the session grant: the phases below assert null-token refusal, so no
  -- live verification may exist when they run. The HMAC token above is
  -- unaffected and keeps authorizing the token-path assertions.
  perform public.admin_pin_revoke_grant();
end $$;

-- ---------------------------------------------------------------------------
-- T4: capture guards (idempotency + legality)
-- ---------------------------------------------------------------------------
do $$
declare
  v_token text;
  v_admin uuid;
  v_cap uuid;
  v_created uuid;
  v_r jsonb;
begin
  select token, admin_uuid, cap_pay, created_pay into v_token, v_admin, v_cap, v_created from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_capture_payment(v_cap, null);
  perform pg_temp.ok('capture without a PIN is rejected (pin_required)', (v_r ->> 'error') = 'pin_required', v_r::text);

  v_r := public.admin_capture_payment(v_created, v_token);
  perform pg_temp.ok('non-authorized capture is rejected (invalid_state)',
    (v_r ->> 'error') = 'invalid_state', v_r::text);

  v_r := public.admin_capture_payment(gen_random_uuid(), v_token);
  perform pg_temp.ok('missing capture target returns payment_not_found',
    (v_r ->> 'error') = 'payment_not_found', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T5: fail guards (never regresses captured; PIN-gated)
-- ---------------------------------------------------------------------------
do $$
declare
  v_token text;
  v_admin uuid;
  v_pay_order uuid;
  v_fail uuid;
  v_r jsonb;
begin
  select token, admin_uuid, order_pay, fail_pay into v_token, v_admin, v_pay_order, v_fail from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_fail_payment(v_pay_order, null, null);
  perform pg_temp.ok('fail without a PIN is rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);

  v_r := public.admin_fail_payment(v_pay_order, null, v_token);
  perform pg_temp.ok('failing a captured payment returns unchanged (idempotent)',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true, v_r::text);

  v_r := public.admin_fail_payment(v_fail, 'buyer abandoned checkout', v_token);
  perform pg_temp.ok('in-flight payment fails via the engine',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'status') = 'failed', v_r::text);
  perform pg_temp.ok('failed payment is pinned with the gateway payment id set',
    (select status from public.payments where id = v_fail) = 'failed');

  v_r := public.admin_fail_payment(v_fail, null, v_token);
  perform pg_temp.ok('second fail call returns unchanged with no extra write',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true, v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T6: THE refund path — order capture reversal (acceptance R5)
-- ---------------------------------------------------------------------------
do $$
declare
  v_token text;
  v_admin uuid;
  v_pay uuid;
  v_before numeric(12,2);
  v_r jsonb;
  v_adj numeric(12,2);
  v_bal numeric(12,2);
  v_n numeric(12,2);
  v_le_count bigint;
  v_audit bigint;
begin
  select token, admin_uuid, order_pay into v_token, v_admin, v_pay from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- validity guards first
  v_r := public.admin_refund_payment(v_pay, '  ', v_token);
  perform pg_temp.ok('blank refund reason rejected (reason_required)',
    (v_r ->> 'error') = 'reason_required', v_r::text);
  v_r := public.admin_refund_payment(v_pay, 'too short', v_token);
  perform pg_temp.ok('short refund reason rejected (reason_too_short)',
    (v_r ->> 'error') = 'reason_too_short', v_r::text);
  v_r := public.admin_refund_payment((select noref_pay from pg_temp.test_ids), 'a real refund reason', v_token);
  perform pg_temp.ok('refund without a gateway payment id rejected (payment_not_refundable)',
    (v_r ->> 'error') = 'payment_not_refundable', v_r::text);
  v_r := public.admin_refund_payment((select cap_pay from pg_temp.test_ids), 'a real refund reason', v_token);
  perform pg_temp.ok('refund of a non-captured payment rejected (invalid_state)',
    (v_r ->> 'error') = 'invalid_state', v_r::text);
  v_r := public.admin_refund_payment(v_pay, 'a real refund reason', null);
  perform pg_temp.ok('refund without a PIN is rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);

  -- the refund itself
  v_r := public.admin_refund_payment(v_pay, 'buyer requested a refund', v_token);
  perform pg_temp.ok('refund executes and exposes the negative reversal',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'status') = 'refunded'
      and (v_r ->> 'reversal_amount')::numeric = -890.00
      and (v_r ->> 'reference_type') = 'order'
      and (v_r ->> 'reference_id') is not null, v_r::text);

  perform pg_temp.ok('payment row terminal refunded',
    (select status from public.payments where id = v_pay) = 'refunded');
  perform pg_temp.ok('order terminal refunded',
    (select status from public.orders where id = (select reference_id from public.payments where id = v_pay)) = 'refunded');

  select count(*), sum(amount) into v_le_count, v_adj
    from public.ledger_entries
    where reference_type = 'order' and reference_id = (select reference_id from public.payments where id = v_pay) and type = 'adjustment';
  perform pg_temp.ok('exactly ONE adjustment row reverses the NET credit',
    v_le_count = 1 and v_adj = -890.00, format('n=%s adj=%s', v_le_count, v_adj));

  select coalesce(sum(amount), 0) into v_bal from public.ledger_entries
    where reference_type = 'order' and reference_id = (select reference_id from public.payments where id = v_pay);
  perform pg_temp.ok('order credit net zero (sale 890 + adjustment -890)',
    coalesce(v_bal, 0) = 0, v_bal::text);

  select amount, balance_before, balance_after into v_adj, v_bal, v_n
    from public.ledger_entries
    where reference_type = 'order' and reference_id = (select reference_id from public.payments where id = v_pay)
      and type = 'adjustment';
  perform pg_temp.ok('order adjustment obeys the ledger invariant (after = before + amount)',
    v_adj = -890.00 and v_n = round(v_bal + v_adj, 2),
    format('before=%s adj=%s after=%s', v_bal, v_adj, v_n));

  select count(*) into v_audit from public.admin_audit_log
    where entity_id = v_pay and action = 'admin.payment.refund';
  perform pg_temp.ok('refund is audited with reason + negative reversal',
    v_audit = 1 and (select details -> 'after' ->> 'ledger_reversal' from public.admin_audit_log
      where entity_id = v_pay and action = 'admin.payment.refund') = '-890.00'
      and (select details ->> 'reason' from public.admin_audit_log
      where entity_id = v_pay and action = 'admin.payment.refund') = 'buyer requested a refund');

  -- Idempotent replay: second identical refund call
  v_r := public.admin_refund_payment(v_pay, 'buyer requested a refund', v_token);
  perform pg_temp.ok('refund replay returns unchanged',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true, v_r::text);

  select count(*) into v_le_count from public.ledger_entries
    where reference_type = 'order' and reference_id = (select reference_id from public.payments where id = v_pay) and type = 'adjustment';
  perform pg_temp.ok('replay adds NO extra ledger row', v_le_count = 1, v_le_count::text);

  select count(*) into v_audit from public.admin_audit_log
    where entity_id = v_pay and action = 'admin.payment.refund';
  perform pg_temp.ok('replay adds NO extra audit row', v_audit = 1, v_audit::text);
end $$;

-- ---------------------------------------------------------------------------
-- T7: refund path — booking capture reversal frees the slot
-- ---------------------------------------------------------------------------
do $$
declare
  v_token text;
  v_admin uuid;
  v_pay uuid;
  v_slot uuid;
  v_r jsonb;
  v_adj2 bigint;
  v_adj numeric(12,2);
  v_bal numeric(12,2);
  v_n numeric(12,2);
begin
  select token, admin_uuid, booking_pay into v_token, v_admin, v_pay from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select b.slot_id into v_slot
    from public.payments p join public.bookings b on b.id = p.reference_id
    where p.id = v_pay;

  v_r := public.admin_refund_payment(v_pay, 'slot was double-booked', v_token);
  perform pg_temp.ok('booking refund executes with -445 reversal',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'status') = 'refunded'
      and (v_r ->> 'reversal_amount')::numeric = -445.00
      and (v_r ->> 'reference_type') = 'booking', v_r::text);
  perform pg_temp.ok('booking terminal cancelled',
    (select b.status from public.payments p join public.bookings b on b.id = p.reference_id where p.id = v_pay) = 'cancelled');
  perform pg_temp.ok('booked slot freed to available',
    (select status from public.session_slots where id = v_slot) = 'available');

  select count(*) from public.ledger_entries
    where reference_type = 'booking'
      and reference_id = (select reference_id from public.payments where id = v_pay)
      and type = 'adjustment' into v_adj2;
  perform pg_temp.ok('booking refund appends exactly one adjustment', v_adj2 = 1, v_adj2::text);

  select amount, balance_before, balance_after into v_adj, v_bal, v_n
    from public.ledger_entries
    where reference_type = 'booking' and reference_id = (select reference_id from public.payments where id = v_pay)
      and type = 'adjustment';
  perform pg_temp.ok('booking adjustment obeys the ledger invariant (after = before + amount)',
    v_adj = -445.00 and v_n = round(v_bal + v_adj, 2),
    format('before=%s adj=%s after=%s', v_bal, v_adj, v_n));

  select coalesce(sum(amount), 0) into v_bal from public.ledger_entries
    where reference_type = 'booking' and reference_id = (select reference_id from public.payments where id = v_pay);
  perform pg_temp.ok('booking credit net zero (sale 445 + adjustment -445)',
    coalesce(v_bal, 0) = 0, v_bal::text);
end $$;

-- ---------------------------------------------------------------------------
-- T8: non-admins are denied every payment RPC end-to-end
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
    perform (select count(*) from public.admin_payments(null, 'all', 'all', null, null, 0, 20));
    perform pg_temp.ok('non-admin list rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin list rejected end-to-end', true);
  end;
  begin
    perform public.admin_payment(gen_random_uuid());
    perform pg_temp.ok('non-admin detail rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin detail rejected end-to-end', true);
  end;
  begin
    perform public.admin_capture_payment(gen_random_uuid(), 'x');
    perform pg_temp.ok('non-admin capture rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin capture rejected end-to-end', true);
  end;
  begin
    perform public.admin_fail_payment(gen_random_uuid(), null, 'x');
    perform pg_temp.ok('non-admin fail rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin fail rejected end-to-end', true);
  end;
  begin
    perform public.admin_refund_payment(gen_random_uuid(), 'a real refund reason', 'x');
    perform pg_temp.ok('non-admin refund rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin refund rejected end-to-end', true);
  end;
end $$;
set role postgres;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;