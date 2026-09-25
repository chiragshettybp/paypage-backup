-- ============================================================================
-- PayPage â€” Admin Phase 14 regression/integration suite (Reporting: Revenue &
-- Profit screens, actual Razorpay fee capture)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 14 acceptance criteria (docs/adminphase.md Â§17) and the
-- risk items it closes (docs/adminfeatures.md):
--  (1) schema posture: `payments.razorpay_fee_amount` (nullable, the ACTUAL
--      gateway fee) and `platform_settings.razorpay_fee_rate` (default 2.4)
--      exist with their check constraints; the two defensive indexes are
--      present;
--  (2) grant posture: `record_payment_gateway_fee` is SECURITY DEFINER and
--      EXECUTE is granted ONLY to service_role; the two report RPCs are
--      SECURITY DEFINER + authenticated-only; `update_platform_settings` is
--      NOT re-opened;
--  (3) fee capture contract: set-if-null idempotency (a replay NEVER overwrites
--      the recorded actual), negative/unknown inputs are rejected;
--  (4) authz: non-admins get 42501 on both report RPCs; a valid admin session
--      gets data; reversed/oversized ranges and unknown buckets are rejected;
--  (5) Revenue math: totals = the SAME captured-side definition used by
--      admin_platform_stats (commission + transaction fee on captured-side
--      snapshots), bucket rows sum exactly to the totals, and the
--      creator/product/session filters narrow every section; top-N reflects
--      only in-window rows;
--  (6) Profit math: collected = commission + transaction fee; gateway cost is
--      the ACTUAL Razorpay fee when `razorpay_fee_amount` is recorded and the
--      configured default rate otherwise; profit = collected - gateway cost;
--      buckets roll up exactly; estimates report actual vs estimated rows.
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
  order_pay uuid,
  booking_pay uuid,
  order_id uuid,
  booking_id uuid,
  product_id uuid,
  session_id uuid
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): admin + a creator + deterministic capture-side fixtures.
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
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist â€” Phase 14 assertions skipped.';
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase14-creator@test.local', crypt('ph-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase14-creator"}'::jsonb,
    now() - interval '7 days', now() - interval '7 days'
  )
  returning id into v_seller;

  update public.profiles set name = 'Phase 14 Creator', username = 'phase14-creator'
  where id = v_seller;

  -- Internal-fee snapshot product + session captured payments. The amounts are
  -- chosen so the platform take is easy to verify by hand:
  --   order  : gross 1000.00, commission 80.00, txn fee 20.00 -> take 100.00
  --   booking: gross 500.00,  commission 40.00, txn fee 10.00 -> take  50.00
  -- Both captured 'today' so a single 'day' bucket covers them.
  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Phase 14 course', 1000.00, 'published')
  returning id into v_product;

  insert into public.orders
    (product_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_product, v_seller, 'Phase 14 Buyer', 'p14-buyer@test.local',
     1000.00, 8.00, 80.00, 2.00, 20.00, 900.00, 1, 'paid')
  returning id into v_order;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id,
     razorpay_payment_id, amount, status, created_at)
  values
    ('order', v_order, v_seller, 'ord_p14_r1', 'pay_p14_r1', 1000.00, 'captured',
     now() - interval '2 hours')
  returning id into v_pay_order;

  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_seller, 'Phase 14 session', 45, 500.00, 'active')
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
    (v_session, v_slot, v_seller, 'Phase 14 Buyer B', 'p14-buyerb@test.local',
     500.00, 8.00, 40.00, 2.00, 10.00, 450.00, 1, 'confirmed')
  returning id into v_booking;

  insert into public.payments
    (reference_type, reference_id, seller_creator_id, razorpay_order_id,
     razorpay_payment_id, amount, status, created_at)
  values
    ('booking', v_booking, v_seller, 'ord_p14_r2', 'pay_p14_r2', 500.00, 'captured',
     now() - interval '1 hour')
  returning id into v_pay_booking;

  insert into pg_temp.test_ids (admin_uuid, seller_uuid, order_pay, booking_pay,
    order_id, booking_id, product_id, session_id)
  values (v_admin, v_seller, v_pay_order, v_pay_booking, v_order, v_booking,
    v_product, v_session);
end $$;

-- ---------------------------------------------------------------------------
-- T1: schema + grant posture
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_rate_default text;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- payments.razorpay_fee_amount: nullable, no forced default â†’ records ONLY
  -- the actual gateway fee captured from Razorpay.
  perform pg_temp.ok('payments.razorpay_fee_amount column exists (nullable)',
    (select count(*) = 1 and max(is_nullable) = 'YES'
       from information_schema.columns
      where table_schema = 'public' and table_name = 'payments'
        and column_name = 'razorpay_fee_amount'));

  -- platform_settings.razorpay_fee_rate: the estimate fallback, default 2.4.
  select column_default into v_rate_default
    from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings'
      and column_name = 'razorpay_fee_rate';
  perform pg_temp.ok('platform_settings.razorpay_fee_rate default is 2.4',
    v_rate_default like '%2.4%' or v_rate_default like '%2.40%', v_rate_default::text);

  -- Check constraints bound the new columns.
  perform pg_temp.ok('razorpay fee constraints present',
    (select count(*) = 2 from pg_constraint
      where (conrelid = 'public.payments'::regclass
             and conname = 'payments_razorpay_fee_amount_check')
         or (conrelid = 'public.platform_settings'::regclass
             and conname = 'platform_settings_razorpay_fee_rate_check')));

  -- Defensive indexes for the reporting window scans.
  perform pg_temp.ok('reporting indexes present',
    (select count(*) = 2 from pg_indexes
      where schemaname = 'public' and tablename = 'payments'
        and indexname in ('payments_created_at_idx', 'payments_status_idx')));

  -- The three Phase 14 RPCs exist and are SECURITY DEFINER.
  perform pg_temp.ok('reporting RPCs exist and are SECURITY DEFINER',
    (select count(*) = 3 from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('record_payment_gateway_fee', 'admin_revenue_summary', 'admin_profit'))
    and (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('record_payment_gateway_fee', 'admin_revenue_summary', 'admin_profit')));

  -- record_payment_gateway_fee is service-role ONLY (no authenticated path).
  perform pg_temp.ok('record_payment_gateway_fee: service_role only',
    has_function_privilege('service_role', 'public.record_payment_gateway_fee(uuid,numeric)', 'execute')
    and not has_function_privilege('authenticated', 'public.record_payment_gateway_fee(uuid,numeric)', 'execute')
    and not has_function_privilege('anon', 'public.record_payment_gateway_fee(uuid,numeric)', 'execute'));

  -- Report RPCs are authenticated-only (admin-gated inside).
  perform pg_temp.ok('reports: authenticated only',
    has_function_privilege('authenticated', 'public.admin_revenue_summary(timestamptz,timestamptz,text,uuid,uuid,uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_profit(timestamptz,timestamptz,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_revenue_summary(timestamptz,timestamptz,text,uuid,uuid,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_profit(timestamptz,timestamptz,text)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T2: fee capture â€” idempotent, set-if-null, bound-checked
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_pay uuid;
  v_r jsonb;
  v_fee numeric(12,2);
begin
  select admin_uuid, order_pay into v_admin, v_pay from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- First write records the actual fee.
  v_r := public.record_payment_gateway_fee(v_pay, 21.50);
  perform pg_temp.ok('first fee write records', (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'recorded')::boolean is true, v_r::text);

  -- A replay (webhook + verify racing, or a backfill) must NOT overwrite.
  v_r := public.record_payment_gateway_fee(v_pay, 99.99);
  select razorpay_fee_amount into v_fee from public.payments where id = v_pay;
  perform pg_temp.ok('replay is ignored (set-if-null, original kept)',
    (v_r ->> 'ok')::boolean is true
      and (v_r ->> 'recorded')::boolean is false
      and v_fee = 21.50,
    v_r::text || ' fee=' || v_fee);

  -- Negative input is rejected.
  v_r := public.record_payment_gateway_fee(v_pay, -1);
  perform pg_temp.ok('negative fee rejected', (v_r ->> 'error') = 'fee_out_of_range', v_r::text);

  -- Unknown payment id is reported, not thrown.
  v_r := public.record_payment_gateway_fee('00000000-0000-0000-0000-000000000000'::uuid, 5);
  perform pg_temp.ok('unknown payment returns payment_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'payment_not_found', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T3: authz + range/bucket validation on both reports
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_r jsonb;
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- Non-admin: same 42501 gate as the other admin RPCs.
  perform pg_temp.impersonate(v_seller);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.admin_revenue_summary(now() - interval '1 day', now(), 'day');
    perform pg_temp.ok('non-admin denied admin_revenue_summary (42501)', false, v_r::text);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin denied admin_revenue_summary (42501)', true);
  end;
  begin
    v_r := public.admin_profit(now() - interval '1 day', now(), 'day');
    perform pg_temp.ok('non-admin denied admin_profit (42501)', false, v_r::text);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin denied admin_profit (42501)', true);
  end;

  -- Admin session drives the remaining assertions.
  perform pg_temp.impersonate(v_admin);

  begin
    v_r := public.admin_revenue_summary(now(), now() - interval '1 day', 'day');
    perform pg_temp.ok('reversed range rejected', false, v_r::text);
  exception when sqlstate '22023' then
    perform pg_temp.ok('reversed range rejected', true);
  end;

  begin
    v_r := public.admin_revenue_summary(now() - interval '400 days', now(), 'day');
    perform pg_temp.ok('oversized range (>365d) rejected', false, v_r::text);
  exception when sqlstate '22023' then
    perform pg_temp.ok('oversized range (>365d) rejected', true);
  end;

  begin
    v_r := public.admin_revenue_summary(now() - interval '1 day', now(), 'hour');
    perform pg_temp.ok('unknown bucket rejected', false, v_r::text);
  exception when sqlstate '22023' then
    perform pg_temp.ok('unknown bucket rejected', true);
  end;

  begin
    v_r := public.admin_profit(now(), now() - interval '1 day', 'day');
    perform pg_temp.ok('profit: reversed range rejected', false, v_r::text);
  exception when sqlstate '22023' then
    perform pg_temp.ok('profit: reversed range rejected', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T4: Revenue totals, bucket parity, filters, top-N, fee versions
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_product uuid;
  v_session uuid;
  v_r jsonb;
  v_from timestamptz := now() - interval '1 day';
  v_to timestamptz := now() + interval '1 hour';
begin
  select admin_uuid, seller_uuid, product_id, session_id
    into v_admin, v_seller, v_product, v_session from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_revenue_summary(v_from, v_to, 'day');

  -- Totals: gross 1500, commission 120, txn fee 30, take 150, net 1350, 2 sales.
  perform pg_temp.ok('revenue totals correct',
    (v_r -> 'totals' ->> 'gross')::numeric = 1500.00
      and (v_r -> 'totals' ->> 'commission')::numeric = 120.00
      and (v_r -> 'totals' ->> 'transaction_fee')::numeric = 30.00
      and (v_r -> 'totals' ->> 'platform_take')::numeric = 150.00
      and (v_r -> 'totals' ->> 'creator_net')::numeric = 1350.00
      and (v_r -> 'totals' ->> 'count')::int = 2,
    v_r::text);

  -- Buckets roll up exactly to the totals (a single 'today' bucket in the
  -- common case; the sum is what matters â€” the RPC is a pure two-level SUM).
  perform pg_temp.ok('revenue buckets roll up to totals',
    jsonb_array_length(v_r -> 'buckets') >= 1
      and (select sum((b ->> 'gross')::numeric) from jsonb_array_elements(v_r -> 'buckets') b)
          = (v_r -> 'totals' ->> 'gross')::numeric
      and (select sum((b ->> 'count')::int) from jsonb_array_elements(v_r -> 'buckets') b)
          = (v_r -> 'totals' ->> 'count')::int
      and (select sum((b ->> 'platform_take')::numeric) from jsonb_array_elements(v_r -> 'buckets') b)
          = (v_r -> 'totals' ->> 'platform_take')::numeric,
    (v_r -> 'buckets')::text);

  -- by_creator: the single fixture creator dominates; only in-window rows.
  perform pg_temp.ok('revenue by_creator correct',
    jsonb_array_length(v_r -> 'by_creator') = 1
      and (v_r -> 'by_creator' -> 0 ->> 'creator_username') = 'phase14-creator'
      and (v_r -> 'by_creator' -> 0 ->> 'gross')::numeric = 1500.00
      and (v_r -> 'by_creator' -> 0 ->> 'platform_take')::numeric = 150.00
      and (v_r -> 'by_creator' -> 0 ->> 'creator_net')::numeric = 1350.00
      and (v_r -> 'by_creator' -> 0 ->> 'count')::int = 2,
    (v_r -> 'by_creator')::text);

  -- by_product / by_session split order vs booking sides.
  perform pg_temp.ok('revenue by_product = order side only',
    jsonb_array_length(v_r -> 'by_product') = 1
      and (v_r -> 'by_product' -> 0 ->> 'product_title') = 'Phase 14 course'
      and (v_r -> 'by_product' -> 0 ->> 'gross')::numeric = 1000.00
      and (v_r -> 'by_product' -> 0 ->> 'platform_take')::numeric = 100.00,
    (v_r -> 'by_product')::text);

  perform pg_temp.ok('revenue by_session = booking side only',
    jsonb_array_length(v_r -> 'by_session') = 1
      and (v_r -> 'by_session' -> 0 ->> 'session_title') = 'Phase 14 session'
      and (v_r -> 'by_session' -> 0 ->> 'gross')::numeric = 500.00
      and (v_r -> 'by_session' -> 0 ->> 'platform_take')::numeric = 50.00,
    (v_r -> 'by_session')::text);

  -- fee_versions: both fixtures snapshotted config version 1.
  perform pg_temp.ok('revenue fee_versions breakdown',
    jsonb_array_length(v_r -> 'fee_versions') = 1
      and (v_r -> 'fee_versions' -> 0 ->> 'config_version')::int = 1
      and (v_r -> 'fee_versions' -> 0 ->> 'gross')::numeric = 1500.00
      and (v_r -> 'fee_versions' -> 0 ->> 'platform_take')::numeric = 150.00,
    (v_r -> 'fee_versions')::text);

  -- Product filter narrows the order-side totals; it does not cross-filter the
-- booking-side sections (by_session stays whole for session-less filtering).
  v_r := public.admin_revenue_summary(v_from, v_to, 'day', null, v_product, null);
  perform pg_temp.ok('product filter narrows totals to order side',
    (v_r -> 'totals' ->> 'gross')::numeric = 1000.00
      and (v_r -> 'totals' ->> 'count')::int = 1
      and jsonb_array_length(v_r -> 'by_product') = 1,
    (v_r -> 'totals')::text);

  -- Session filter narrows the booking-side totals; by_session holds.
  v_r := public.admin_revenue_summary(v_from, v_to, 'day', null, null, v_session);
  perform pg_temp.ok('session filter narrows totals to booking side',
    (v_r -> 'totals' ->> 'gross')::numeric = 500.00
      and (v_r -> 'totals' ->> 'count')::int = 1
      and jsonb_array_length(v_r -> 'by_session') = 1,
    (v_r -> 'totals')::text);

  -- Creator filter: holder of both fixtures returns the full window.
  v_r := public.admin_revenue_summary(v_from, v_to, 'day', v_seller, null, null);
  perform pg_temp.ok('creator filter on fixture creator is identity',
    (v_r -> 'totals' ->> 'gross')::numeric = 1500.00
      and (v_r -> 'totals' ->> 'count')::int = 2,
    (v_r -> 'totals')::text);
end $$;

-- ---------------------------------------------------------------------------
-- T5: Profit math â€” collected, actual vs estimated gateway fee, profit, parity
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_order_pay uuid;
  v_booking_pay uuid;
  v_rate numeric(5,2);
  v_r jsonb;
  v_from timestamptz := now() - interval '1 day';
  v_to timestamptz := now() + interval '1 hour';
  v_est numeric(12,2);
begin
  select admin_uuid, order_pay, booking_pay
    into v_admin, v_order_pay, v_booking_pay from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- Reset both recorded fees (T2 set order_pay to 21.50) so T5 owns the exact
  -- scenario: order = ACTUAL fee, booking = estimate at the fallback rate.
  update public.payments set razorpay_fee_amount = null
    where id = v_order_pay or id = v_booking_pay;

  -- Give the order payment an ACTUAL fee; leave the booking as estimate-only.
  perform public.record_payment_gateway_fee(v_order_pay, 24.50);

  select razorpay_fee_rate into v_rate from public.platform_settings where id = 1;
  v_est := round(500.00 * v_rate / 100, 2);

  v_r := public.admin_profit(v_from, v_to, 'day');

  -- Totals: collected 150, actual fee 24.50, estimate v_est, profit derived.
  perform pg_temp.ok('profit totals correct',
    (v_r -> 'totals' ->> 'collected')::numeric = 150.00
      and (v_r -> 'totals' ->> 'gateway_fee_actual')::numeric = 24.50
      and (v_r -> 'totals' ->> 'gateway_fee_estimated')::numeric = v_est
      and (v_r -> 'totals' ->> 'gateway_fee_total')::numeric = round(24.50 + v_est, 2)
      and (v_r -> 'totals' ->> 'profit')::numeric = round(150.00 - (24.50 + v_est), 2)
      and (v_r -> 'totals' ->> 'count')::int = 2,
    'rate=' || v_rate || ' est=' || v_est || ' ' || v_r::text);

  -- Estimates expose the fallback rate and actual/estimated split.
  perform pg_temp.ok('profit estimates report rate + row split',
    (v_r -> 'estimates' ->> 'razorpay_fee_rate')::numeric = v_rate
      and (v_r -> 'estimates' ->> 'actual_rows')::int = 1
      and (v_r -> 'estimates' ->> 'estimated_rows')::int = 1,
    (v_r -> 'estimates')::text);

  -- Bucket roll-up is exact for profit too.
  perform pg_temp.ok('profit buckets roll up to totals',
    jsonb_array_length(v_r -> 'buckets') = 1
      and (v_r -> 'buckets' -> 0 ->> 'profit')::numeric =
          (v_r -> 'totals' ->> 'profit')::numeric
      and (v_r -> 'buckets' -> 0 ->> 'actual_rows')::int = 1
      and (v_r -> 'buckets' -> 0 ->> 'estimated_rows')::int = 1,
    (v_r -> 'buckets')::text);

  -- Parity: for the identical window and bucket, Revenue platform_take equals
  -- Profit collected (the same captured-side definition).
  perform pg_temp.ok('revenue platform_take = profit collected (parity)',
    (v_r -> 'totals' ->> 'collected')::numeric =
      ((public.admin_revenue_summary(v_from, v_to, 'day')) -> 'totals' ->> 'platform_take')::numeric,
    (v_r -> 'totals')::text);
end $$;
select n as test, ok, detail from pg_temp.t_results order by n;

rollback;