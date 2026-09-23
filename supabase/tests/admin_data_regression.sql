-- ============================================================================
-- PayPage — Admin Phase 3 regression/integration suite (data foundation &
-- platform aggregates)
--
-- HOW TO RUN: execute via the SQL runner / dashboard SQL editor (runs as
-- postgres). Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 3 acceptance criteria:
--  (1) admin_withdrawal_stats() returns EXACT per-status {count, amount} with
--      no cap (the seeded pending/approved/rejected/completed deltas match).
--  (2) admin_platform_stats(p_from, p_to) returns exact seeded deltas for every
--      aggregate (creators/products/sessions/orders/bookings/GTV/platform take/
--      balances/pending withdrawals/findings/aged payments), rounding 2 dp.
--  (3) range validation: p_from > p_to rejected; range > 365 days rejected.
--  (4) non-admin receives 42501 from both RPCs.
--  Grants regression: authenticated can execute; anon cannot; both functions
--  are SECURITY DEFINER; existing withdrawal RPC grants untouched. Benchmark:
--  a max-width (365 d) window call completes inside the latency envelope.
-- ============================================================================

begin;

-- Test helpers (session-scoped; rolled back below).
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

-- Shared ids between postgres setup and authenticated assertions.
create temp table pg_temp.test_ids (
  admin_uuid uuid,
  p_from timestamptz,
  p_to timestamptz
) on commit drop;
grant select on pg_temp.test_ids to authenticated;

do $$
declare
  v_admin uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist - admin-dependent assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile inside the transaction (rolled back below).';
  end if;
  insert into pg_temp.test_ids values (v_admin, now() - interval '7 days', now());
end $$;

-- ---------------------------------------------------------------------------
-- Static security posture (postgres): grants + SECURITY DEFINER + indexes.
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('admin_withdrawal_stats executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_withdrawal_stats()', 'execute'));
  perform pg_temp.ok('admin_platform_stats executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_platform_stats(timestamptz,timestamptz)', 'execute'));
  perform pg_temp.ok('admin_withdrawal_stats NOT executable by anon',
    not has_function_privilege('anon', 'public.admin_withdrawal_stats()', 'execute'));
  perform pg_temp.ok('admin_platform_stats NOT executable by anon',
    not has_function_privilege('anon', 'public.admin_platform_stats(timestamptz,timestamptz)', 'execute'));
  perform pg_temp.ok('both new RPCs are SECURITY DEFINER',
    (select prosecdef from pg_proc where proname = 'admin_withdrawal_stats' and pronamespace = 'public'::regnamespace)
    and (select prosecdef from pg_proc where proname = 'admin_platform_stats' and pronamespace = 'public'::regnamespace));
  perform pg_temp.ok('index profiles_created_at_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'profiles_created_at_idx'));
  perform pg_temp.ok('index products_created_at_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'products_created_at_idx'));
  perform pg_temp.ok('index sessions_created_at_idx',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'sessions_created_at_idx'));
end $$;

-- ---------------------------------------------------------------------------
-- BASELINE: capture "before" stats as admin (delta math on a live DB).
-- ---------------------------------------------------------------------------
create temp table pg_temp.before_wd (
  pending_count bigint, pending_amount numeric,
  approved_count bigint, approved_amount numeric,
  rejected_count bigint, rejected_amount numeric,
  completed_count bigint, completed_amount numeric
) on commit drop;
grant select, insert on pg_temp.before_wd to authenticated;

create temp table pg_temp.before_ps (
  creators_total bigint, creators_active bigint, creators_suspended bigint,
  products_draft bigint, products_published bigint, products_archived bigint,
  sessions_active bigint, sessions_inactive bigint, sessions_archived bigint,
  orders_paid_count bigint, orders_gross numeric,
  bookings_confirmed_count bigint, bookings_gross numeric,
  gross_volume numeric, platform_take numeric, balances_total numeric,
  pending_count bigint, pending_amount numeric,
  findings bigint, aged_payments bigint
) on commit drop;
grant select, insert on pg_temp.before_ps to authenticated;

set role authenticated;
do $$
declare
  v_admin uuid;
  v_from timestamptz;
  v_to timestamptz;
  v_w jsonb;
  v_p jsonb;
begin
  select admin_uuid, p_from, p_to into v_admin, v_from, v_to from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_w := public.admin_withdrawal_stats();
  v_p := public.admin_platform_stats(v_from, v_to);

  insert into pg_temp.before_wd values (
    ((v_w -> 'pending') ->> 'count')::bigint,   ((v_w -> 'pending') ->> 'amount')::numeric,
    ((v_w -> 'approved') ->> 'count')::bigint,  ((v_w -> 'approved') ->> 'amount')::numeric,
    ((v_w -> 'rejected') ->> 'count')::bigint,  ((v_w -> 'rejected') ->> 'amount')::numeric,
    ((v_w -> 'completed') ->> 'count')::bigint, ((v_w -> 'completed') ->> 'amount')::numeric
  );

  insert into pg_temp.before_ps values (
    ((v_p -> 'creators') ->> 'total')::bigint, ((v_p -> 'creators') ->> 'active')::bigint,
    ((v_p -> 'creators') ->> 'suspended')::bigint,
    ((v_p -> 'products') ->> 'draft')::bigint, ((v_p -> 'products') ->> 'published')::bigint,
    ((v_p -> 'products') ->> 'archived')::bigint,
    ((v_p -> 'sessions') ->> 'active')::bigint, ((v_p -> 'sessions') ->> 'inactive')::bigint,
    ((v_p -> 'sessions') ->> 'archived')::bigint,
    ((v_p -> 'orders') ->> 'paid_count')::bigint, ((v_p -> 'orders') ->> 'gross_amount')::numeric,
    ((v_p -> 'bookings') ->> 'confirmed_count')::bigint, ((v_p -> 'bookings') ->> 'gross_amount')::numeric,
    (v_p ->> 'gross_volume')::numeric, (v_p ->> 'platform_take')::numeric,
    (v_p ->> 'balances_total')::numeric,
    ((v_p -> 'pending_withdrawals') ->> 'count')::bigint,
    ((v_p -> 'pending_withdrawals') ->> 'amount')::numeric,
    (v_p ->> 'open_reconciliation_findings')::bigint, (v_p ->> 'aged_payments')::bigint
  );
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- SEED (postgres): 10 creators / 12 products / 9 sessions / 100 orders /
-- 50 bookings / 20 payments (captured|failed|refunded mix, one
-- slot_unavailable) + ledger sale credits + 12 withdrawals. All row
-- timestamps are placed inside the [now()-7d, now()] window.
-- ---------------------------------------------------------------------------
create temp table pg_temp.seed_c (id uuid primary key) on commit drop;
create temp table pg_temp.seed_o (id uuid primary key, status text) on commit drop;
create temp table pg_temp.seed_b (id uuid primary key, status text) on commit drop;
grant select on pg_temp.seed_c to authenticated;

do $$
declare
  i int;
  v_creator uuid;
  v_status text;
  v_order uuid;
  v_booking uuid;
  v_paid_orders uuid[] := '{}';
  v_failed_orders uuid[] := '{}';
  v_refunded_orders uuid[] := '{}';
  v_confirmed_bookings uuid[] := '{}';
  v_failed_bookings uuid[] := '{}';
begin
  -- creators: auth.users insert fires on_auth_user_created -> profiles row.
  for i in 1..10 loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (
      '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
      'phase3-cr' || i || '@test.local', crypt('phase3-pw', gen_salt('bf')),
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
      now() - interval '5 days', now() - interval '5 days'
    )
    returning id into v_creator;
    insert into pg_temp.seed_c values (v_creator);
    if i <= 3 then
      update public.profiles set is_suspended = true where id = v_creator;
    end if;
  end loop;

  -- products: draft 4 / published 5 / archived 3
  for i in 1..12 loop
    v_status := case when i <= 4 then 'draft' when i <= 9 then 'published' else 'archived' end;
    select id into v_creator from pg_temp.seed_c order by random() limit 1;
    insert into public.products (creator_id, title, price, status, created_at)
    values (v_creator, 'P3 product ' || i, 100.00, v_status, now() - interval '4 days');
  end loop;

  -- sessions: active 4 / inactive 3 / archived 2
  for i in 1..9 loop
    v_status := case when i <= 4 then 'active' when i <= 7 then 'inactive' else 'archived' end;
    select id into v_creator from pg_temp.seed_c order by random() limit 1;
    insert into public.sessions (creator_id, title, duration_minutes, price, status, created_at)
    values (v_creator, 'P3 session ' || i, 45, 200.00, v_status, now() - interval '4 days');
  end loop;

  -- orders: paid 70 / pending 10 / failed 10 / refunded 10 (gross 100.00)
  for i in 1..100 loop
    v_status := case when i <= 70 then 'paid' when i <= 80 then 'pending' when i <= 90 then 'failed' else 'refunded' end;
    select id into v_creator from pg_temp.seed_c order by random() limit 1;
    insert into public.orders
      (seller_creator_id, buyer_name, buyer_email, gross_amount, status, created_at)
    values (v_creator, 'Buyer ' || i, 'buyer' || i || '@test.local', 100.00, v_status, now() - interval '4 days')
    returning id into v_order;
    insert into pg_temp.seed_o values (v_order, v_status);
    if v_status = 'paid' then v_paid_orders := v_paid_orders || v_order;
    elsif v_status = 'failed' then v_failed_orders := v_failed_orders || v_order;
    elsif v_status = 'refunded' then v_refunded_orders := v_refunded_orders || v_order;
    end if;
  end loop;

  -- bookings: confirmed 30 / pending 7 / cancelled 5 / completed 5 / failed 3
  for i in 1..50 loop
    v_status := case
      when i <= 30 then 'confirmed'
      when i <= 37 then 'pending'
      when i <= 42 then 'cancelled'
      when i <= 47 then 'completed'
      else 'failed'
    end;
    select id into v_creator from pg_temp.seed_c order by random() limit 1;
    insert into public.bookings
      (seller_creator_id, buyer_name, buyer_email, gross_amount, status, created_at)
    values (v_creator, 'Buyer ' || i, 'buyer' || i || '@test.local', 200.00, v_status, now() - interval '4 days')
    returning id into v_booking;
    insert into pg_temp.seed_b values (v_booking, v_status);
    if v_status = 'confirmed' then v_confirmed_bookings := v_confirmed_bookings || v_booking;
    elsif v_status = 'failed' then v_failed_bookings := v_failed_bookings || v_booking;
    end if;
  end loop;

  if array_length(v_paid_orders, 1) < 9 or array_length(v_confirmed_bookings, 1) < 2
     or array_length(v_failed_bookings, 1) < 1 then
    raise notice 'FAIL: insufficient seeded target rows to wire payments';
    return;
  end if;

  -- 9 captured payments -> the 9 first paid orders (snapshot 8+3 = 11 take each)
  for i in 1..9 loop
    select seller_creator_id into v_creator from public.orders where id = v_paid_orders[i];
    update public.orders set
      commission_rate = 8, commission_amount = 8,
      transaction_fee_rate = 3, transaction_fee_amount = 3,
      creator_net_amount = 89, fee_config_version = 1
    where id = v_paid_orders[i];
    insert into public.payments
      (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
    values ('order', v_paid_orders[i], v_creator, 100.00, 'captured',
      now() - interval '3 days', now() - interval '3 days');
  end loop;

  -- 4 failed payments -> 4 of the failed orders
  for i in 1..4 loop
    select seller_creator_id into v_creator from public.orders where id = v_failed_orders[i];
    insert into public.payments
      (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
    values ('order', v_failed_orders[i], v_creator, 100.00, 'failed',
      now() - interval '3 days', now() - interval '3 days');
  end loop;

  -- 4 refunded payments -> 4 of the refunded orders
  for i in 1..4 loop
    select seller_creator_id into v_creator from public.orders where id = v_refunded_orders[i];
    insert into public.payments
      (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
    values ('order', v_refunded_orders[i], v_creator, 100.00, 'refunded',
      now() - interval '3 days', now() - interval '3 days');
  end loop;

  -- 2 captured payments -> 2 confirmed bookings (snapshot 16+6 = 22 take each)
  for i in 1..2 loop
    select seller_creator_id into v_creator from public.bookings where id = v_confirmed_bookings[i];
    update public.bookings set
      commission_rate = 8, commission_amount = 16,
      transaction_fee_rate = 3, transaction_fee_amount = 6,
      creator_net_amount = 178, fee_config_version = 1
    where id = v_confirmed_bookings[i];
    insert into public.payments
      (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
    values ('booking', v_confirmed_bookings[i], v_creator, 200.00, 'captured',
      now() - interval '3 days', now() - interval '3 days');
  end loop;

  -- 1 captured payment on a FAILED booking (slot_unavailable): captured at
  -- now()-2d, reference never confirmed -> the +1 aged payment.
  select seller_creator_id into v_creator from public.bookings where id = v_failed_bookings[1];
  insert into public.payments
    (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
  values ('booking', v_failed_bookings[1], v_creator, 200.00, 'captured',
    now() - interval '2 days', now() - interval '2 days');

  -- Ledger sale credits: 9 x 89.00 + 2 x 178.00 = 1157.00
  for i in 1..9 loop
    select seller_creator_id into v_creator from public.orders where id = v_paid_orders[i];
    insert into public.ledger_entries
      (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
    values (v_creator, 'sale', 89.00, 'order', v_paid_orders[i], 0, 89.00, now() - interval '3 days');
  end loop;
  for i in 1..2 loop
    select seller_creator_id into v_creator from public.bookings where id = v_confirmed_bookings[i];
    insert into public.ledger_entries
      (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
    values (v_creator, 'sale', 178.00, 'booking', v_confirmed_bookings[i], 0, 178.00, now() - interval '3 days');
  end loop;

  -- Withdrawals: pending 3 (100+250+400 = 750), approved 2 (500+600 = 1100),
  -- rejected 1 (300), completed 4 (4 x 100 = 400). Direct inserts as postgres
  -- (creation normally goes through create_withdrawal_reservation, also fine
  -- because the test transaction rolls back).
  for i in 1..10 loop
    v_status := case
      when i <= 3 then 'pending'
      when i <= 5 then 'approved'
      when i <= 6 then 'rejected'
      else 'completed'
    end;
    select id into v_creator from pg_temp.seed_c order by random() limit 1;
    insert into public.withdrawals (creator_id, amount, status, completed_at, created_at)
    values (
      v_creator,
      case i when 1 then 100.00 when 2 then 250.00 when 3 then 400.00
             when 4 then 500.00 when 5 then 600.00 when 6 then 300.00
             else 100.00 end,
      v_status,
      case when v_status = 'completed' then now() - interval '4 days' else null end,
      now() - interval '5 days'
    );
  end loop;

  raise notice 'NOTE: seed complete - 10 creators / 100 orders / 50 bookings / 20 payments / 10 withdrawals / 11 ledger credits.';
end $$;

-- ---------------------------------------------------------------------------
-- POST assertions (authenticated admin): compare deltas to seeded literals.
-- ---------------------------------------------------------------------------
set role authenticated;
do $$
declare
  v_admin uuid;
  v_from timestamptz;
  v_to timestamptz;
  v_r jsonb;
  b bigint;
  n numeric(12,2);
begin
  select admin_uuid, p_from, p_to into v_admin, v_from, v_to from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- (1) admin_withdrawal_stats exact deltas
  v_r := public.admin_withdrawal_stats();
  select pending_count into b from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats pending count exact (+3)', ((v_r -> 'pending') ->> 'count')::bigint = b + 3);
  select pending_amount into n from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats pending amount exact (+750.00)', ((v_r -> 'pending') ->> 'amount')::numeric = n + 750.00);
  select approved_count into b from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats approved count exact (+2)', ((v_r -> 'approved') ->> 'count')::bigint = b + 2);
  select approved_amount into n from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats approved amount exact (+1100.00)', ((v_r -> 'approved') ->> 'amount')::numeric = n + 1100.00);
  select rejected_count into b from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats rejected count exact (+1)', ((v_r -> 'rejected') ->> 'count')::bigint = b + 1);
  select rejected_amount into n from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats rejected amount exact (+300.00)', ((v_r -> 'rejected') ->> 'amount')::numeric = n + 300.00);
  select completed_count into b from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats completed count exact (+4)', ((v_r -> 'completed') ->> 'count')::bigint = b + 4);
  select completed_amount into n from pg_temp.before_wd;
  perform pg_temp.ok('withdrawal_stats completed amount exact (+400.00)', ((v_r -> 'completed') ->> 'amount')::numeric = n + 400.00);

  -- (2) admin_platform_stats window deltas
  v_r := public.admin_platform_stats(v_from, v_to);
  select creators_total into b from pg_temp.before_ps;
  perform pg_temp.ok('platform creators total exact (+10)', ((v_r -> 'creators') ->> 'total')::bigint = b + 10);
  select creators_active into b from pg_temp.before_ps;
  perform pg_temp.ok('platform creators active exact (+7)', ((v_r -> 'creators') ->> 'active')::bigint = b + 7);
  select creators_suspended into b from pg_temp.before_ps;
  perform pg_temp.ok('platform creators suspended exact (+3)', ((v_r -> 'creators') ->> 'suspended')::bigint = b + 3);

  select products_draft into b from pg_temp.before_ps;
  perform pg_temp.ok('platform products draft exact (+4)', ((v_r -> 'products') ->> 'draft')::bigint = b + 4);
  select products_published into b from pg_temp.before_ps;
  perform pg_temp.ok('platform products published exact (+5)', ((v_r -> 'products') ->> 'published')::bigint = b + 5);
  select products_archived into b from pg_temp.before_ps;
  perform pg_temp.ok('platform products archived exact (+3)', ((v_r -> 'products') ->> 'archived')::bigint = b + 3);

  select sessions_active into b from pg_temp.before_ps;
  perform pg_temp.ok('platform sessions active exact (+4)', ((v_r -> 'sessions') ->> 'active')::bigint = b + 4);
  select sessions_inactive into b from pg_temp.before_ps;
  perform pg_temp.ok('platform sessions inactive exact (+3)', ((v_r -> 'sessions') ->> 'inactive')::bigint = b + 3);
  select sessions_archived into b from pg_temp.before_ps;
  perform pg_temp.ok('platform sessions archived exact (+2)', ((v_r -> 'sessions') ->> 'archived')::bigint = b + 2);

  select orders_paid_count into b from pg_temp.before_ps;
  perform pg_temp.ok('platform orders paid_count exact (+70)', ((v_r -> 'orders') ->> 'paid_count')::bigint = b + 70);
  select orders_gross into n from pg_temp.before_ps;
  perform pg_temp.ok('platform orders gross exact (+7000.00)', ((v_r -> 'orders') ->> 'gross_amount')::numeric = n + 7000.00);

  select bookings_confirmed_count into b from pg_temp.before_ps;
  perform pg_temp.ok('platform bookings confirmed_count exact (+30)', ((v_r -> 'bookings') ->> 'confirmed_count')::bigint = b + 30);
  select bookings_gross into n from pg_temp.before_ps;
  perform pg_temp.ok('platform bookings gross exact (+6000.00)', ((v_r -> 'bookings') ->> 'gross_amount')::numeric = n + 6000.00);

  select gross_volume into n from pg_temp.before_ps;
  perform pg_temp.ok('platform gross_volume exact (+13000.00)', (v_r ->> 'gross_volume')::numeric = n + 13000.00);

  select platform_take into n from pg_temp.before_ps;
  perform pg_temp.ok('platform take exact (+143.00 = 9x11 orders + 2x22 bookings)',
    (v_r ->> 'platform_take')::numeric = n + 143.00);

  select balances_total into n from pg_temp.before_ps;
  perform pg_temp.ok('platform balances_total exact (+1157.00 ledger)', (v_r ->> 'balances_total')::numeric = n + 1157.00);

  select pending_count into b from pg_temp.before_ps;
  perform pg_temp.ok('platform pending_withdrawals count exact (+3)', ((v_r -> 'pending_withdrawals') ->> 'count')::bigint = b + 3);
  select pending_amount into n from pg_temp.before_ps;
  perform pg_temp.ok('platform pending_withdrawals amount exact (+750.00)', ((v_r -> 'pending_withdrawals') ->> 'amount')::numeric = n + 750.00);

  select findings into b from pg_temp.before_ps;
  perform pg_temp.ok('platform open_reconciliation_findings stays 0 (Phase 12 placeholder)',
    (v_r ->> 'open_reconciliation_findings')::bigint = b + 0);

  select aged_payments into b from pg_temp.before_ps;
  perform pg_temp.ok('platform aged_payments exact (+1 slot_unavailable stale)',
    (v_r ->> 'aged_payments')::bigint = b + 1);

  -- rounding 2 dp on the money aggregates
  select gross_volume into n from pg_temp.before_ps;
  perform pg_temp.ok('gross_volume rounded to 2 dp', (v_r ->> 'gross_volume')::numeric = round((v_r ->> 'gross_volume')::numeric, 2));

  -- (3) validation
  begin
    perform public.admin_platform_stats(v_to, v_from);
    perform pg_temp.ok('p_from > p_to rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('p_from > p_to rejected', true);
  end;
  begin
    perform public.admin_platform_stats(now() - interval '366 days', now());
    perform pg_temp.ok('range > 365 days rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('range > 365 days rejected', true);
  end;
  begin
    perform public.admin_platform_stats(null, v_to);
    perform pg_temp.ok('null p_from rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('null p_from rejected', true);
  end;

  -- (4) non-admin denial (a seeded creator, deterministic)
  declare
    v_other uuid;
  begin
    select id into v_other from pg_temp.seed_c order by id limit 1;
    if v_other is null then
      raise notice 'SKIP: no seeded creator - non-admin denial checks skipped.';
      return;
    end if;
    perform pg_temp.impersonate(v_other);
    begin
      perform public.admin_withdrawal_stats();
      perform pg_temp.ok('non-admin admin_withdrawal_stats denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_withdrawal_stats denied', true);
    end;
    begin
      perform public.admin_platform_stats(v_from, v_to);
      perform pg_temp.ok('non-admin admin_platform_stats denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_platform_stats denied', true);
    end;
  end;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Benchmark: a max-width (365 d) window call as admin stays in the envelope.
-- ---------------------------------------------------------------------------
set role authenticated;
do $$
declare
  v_admin uuid;
  v_r jsonb;
  v_start timestamptz;
  v_ms numeric(12,2);
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_start := clock_timestamp();
  v_r := public.admin_platform_stats(now() - interval '365 days', now());
  v_ms := round((extract(epoch from (clock_timestamp() - v_start)) * 1000)::numeric, 2);
  perform pg_temp.ok('365-day window call under latency envelope (<= 1500 ms)',
    v_ms <= 1500, format('%s ms', v_ms));
  perform pg_temp.ok('365-day window call returns keyed payload',
    (v_r ->> 'generated_at') is not null and (v_r -> 'range' ->> 'from') is not null);
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Regression: pre-existing admin RPC grants + creator surfaces untouched.
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('review_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.review_withdrawal(uuid,text,text)', 'execute'));
  perform pg_temp.ok('complete_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.complete_withdrawal(uuid,text)', 'execute'));
  perform pg_temp.ok('admin_withdrawals still executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)', 'execute'));
  perform pg_temp.ok('creator_transactions still executable by authenticated',
    has_function_privilege('authenticated', 'public.creator_transactions(uuid,integer,integer)', 'execute'));
  perform pg_temp.ok('create_withdrawal_reservation still service-role only',
    not has_function_privilege('authenticated', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute')
    and has_function_privilege('service_role', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
end $$;

do $$ begin raise notice 'DONE: all Phase 3 assertions above.'; end $$;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;