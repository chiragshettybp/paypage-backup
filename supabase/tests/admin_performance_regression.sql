-- ============================================================================
-- PayPage — Admin Phase 16 performance regression/integration suite
--
-- HOW TO RUN: paste into Supabase Dashboard SQL editor (postgres) and execute.
-- Everything runs inside ONE transaction and ends with ROLLBACK — no data
-- persists. The suite:
--   (1) asserts the supabase_realtime publication contains the Phase 16
--       watched-table registry (products, sessions, session_slots,
--       reconciliation_findings, reconciliation_sweeps, platform_settings)
--   (2) asserts the Phase 16 index set exists
--   (3) SELF-SEEDS the benchmark shortfall to >= 100 creators / 10k orders /
--       5k payments (plus products/sessions/slots/bookings/withdrawals/ledger/
--       payment_events), so the time budgets below are measured at seed scale
--       on a fresh CI/local DB and short-circuit on a pre-seeded remote env
--   (4) measures every canonical admin list RPC (page 0, LIMIT 100) with a
--       pessimistic < 2000 ms budget (clock_timestamp around a real call,
--       not EXPLAIN-only) while impersonating an admin via the request JWT
--   (5) sanity-checks page-0 LIMIT enforcement (<= 100 rows per call)
--   (6) soft index-coverage confirmation for the list paths
--   (7) asserts the dev smoke-probe RPCs exist, are SECURITY DEFINER, are
--       revoked from anon and executable by authenticated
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

-- ---------------------------------------------------------------------------
-- (1) Publication member set == registry (Phase 16 additions present)
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing int;
  v_watched text[] := array[
    'products','sessions','session_slots',
    'reconciliation_findings','reconciliation_sweeps','platform_settings',
    'autodm_requests'
  ];
begin
  select count(*)
    into v_missing
    from unnest(v_watched) w
    where not exists (
      select 1
      from pg_catalog.pg_publication_tables pt
      where pt.pubname = 'supabase_realtime'
        and pt.schemaname = 'public'
        and pt.tablename = w
    );
  perform pg_temp.ok('realtime publication includes the watched tables (products,sessions,session_slots,reconciliation_findings,reconciliation_sweeps,platform_settings,autodm_requests)',
    v_missing = 0,
    'missing=' || v_missing::text
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- (2) Index existence
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('orders_product_status_idx exists (orders(product_id,status))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='orders_product_status_idx'));
  perform pg_temp.ok('bookings_session_status_idx exists (bookings(session_id,status))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='bookings_session_status_idx'));
  perform pg_temp.ok('ledger_entries_reference_idx exists (ledger_entries(reference_type,reference_id))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='ledger_entries_reference_idx'));
  perform pg_temp.ok('payments_reference_created_idx exists (payments(reference_type,reference_id,created_at desc))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='payments_reference_created_idx'));
  perform pg_temp.ok('payments_status_created_idx exists (payments(status,created_at desc))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='payments_status_created_idx'));
  perform pg_temp.ok('withdrawals_status_updated_idx exists (withdrawals(status,updated_at desc))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='withdrawals_status_updated_idx'));
  perform pg_temp.ok('profiles_role_created_idx exists (profiles(role,created_at desc))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='profiles_role_created_idx'));
  perform pg_temp.ok('payment_events_created_idx exists (payment_events(created_at desc))',
    exists (select 1 from pg_indexes where schemaname='public' and indexname='payment_events_created_idx'));
  perform pg_temp.ok('no index has NULL attnames (all indexes define keys)',
    not exists (
      select 1 from pg_index i join pg_class c on c.oid = i.indexrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and i.indkey = '0'
    ));
end;
$$;

-- ---------------------------------------------------------------------------
-- (3) SELF-SEED shortfall to benchmark thresholds (rolled back with this tx).
--     Realistic status mixes so the list RPCs exercise the covering indexes.
-- ---------------------------------------------------------------------------
do $$
declare
  v_c  bigint;  -- profiles total (must be >= 100 creators + 1 admin)
  v_o  bigint;  -- orders
  v_b  bigint;  -- bookings
  v_p  bigint;  -- payments
  v_l  bigint;  -- ledger_entries
  v_w  bigint;  -- withdrawals
  v_pe bigint;  -- payment_events
  v_ps bigint;  -- products
  v_ss bigint;  -- sessions
  v_cid uuid;
  v_now timestamptz := now();
begin
  -- creators (auth.users insert fires handle_new_user -> profiles(row role='creator'))
  select count(*) into v_c from public.profiles;
  if v_c < 100 then
    for i in 1..(100 - v_c) loop
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (
        '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
        'phase16-perf-' || i || '@test.local', crypt('phase16-pw', gen_salt('bf')),
        v_now, '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
        v_now - interval '10 days', v_now - interval '10 days'
      )
      returning id into v_cid;
    end loop;
  else
    select id into v_cid from public.profiles order by random() limit 1;
  end if;
  if v_cid is null then
    select id into v_cid from public.profiles order by created_at asc limit 1;
  end if;

  -- guarantee an admin (impersonation for the list RPCs below)
  if not exists (select 1 from public.profiles where role = 'admin') and v_cid is not null then
    update public.profiles set role = 'admin' where id = v_cid;
  end if;

  -- products -> at least 200 (page 0 of 100 has something to scan)
  select count(*) into v_ps from public.products;
  if v_ps < 200 and v_cid is not null then
    insert into public.products (creator_id, title, price, status, created_at)
    select v_cid, 'Phase16 perf product ' || g, 100.00,
      case when g % 10 = 0 then 'draft' when g % 10 = 1 then 'archived' else 'published' end,
      v_now - ((g % 90) || ' days')::interval
    from generate_series(1, 200 - v_ps) g;
  end if;

  -- sessions -> at least 200
  select count(*) into v_ss from public.sessions;
  if v_ss < 200 and v_cid is not null then
    insert into public.sessions (creator_id, title, duration_minutes, price, status, created_at)
    select v_cid, 'Phase16 perf session ' || g, 45, 200.00,
      case when g % 10 = 0 then 'inactive' when g % 10 = 1 then 'archived' else 'active' end,
      v_now - ((g % 90) || ' days')::interval
    from generate_series(1, 200 - v_ss) g;
  end if;

  -- session_slots -> at least 50 (realtime smoke probe matrix)
  if (select count(*) from public.session_slots) < 50 then
    insert into public.session_slots (session_id, start_time, end_time, status)
    select s.id, v_now + ((g * 7) || ' hours')::interval, v_now + ((g * 7 + 1) || ' hours')::interval,
      case when g % 5 = 0 then 'cancelled' else 'available' end
    from public.sessions s
    cross join generate_series(1, 50) g
    limit 50 - (select count(*) from public.session_slots);
  end if;

  -- orders -> at least 10,300 (paid majority; pending/failed mix)
  select count(*) into v_o from public.orders;
  if v_o < 10300 and v_cid is not null then
    insert into public.orders (seller_creator_id, buyer_name, buyer_email, gross_amount, status, created_at)
    select v_cid, 'Phase16 buyer ' || g, 'phase16-buyer-' || g || '@test.local', 100.00,
      case when g % 20 = 0 then 'pending' when g % 20 = 5 then 'failed' else 'paid' end,
      v_now - ((g % 120) || ' days')::interval
    from generate_series(1, 10300 - v_o) g;
  end if;

  -- bookings -> at least 2,100
  select count(*) into v_b from public.bookings;
  if v_b < 2100 and v_cid is not null then
    insert into public.bookings (seller_creator_id, buyer_name, buyer_email, gross_amount, status, created_at)
    select v_cid, 'Phase16 buyer ' || g, 'phase16-buyer-' || g || '@test.local', 200.00,
      case when g % 10 < 3 then 'confirmed' when g % 10 = 3 then 'pending'
           when g % 10 = 4 then 'cancelled' else 'completed' end,
      v_now - ((g % 90) || ' days')::interval
    from generate_series(1, 2100 - v_b) g;
  end if;

  -- payments -> at least 5,200, referencing earliest paid orders
  select count(*) into v_p from public.payments;
  if v_p < 5200 then
    insert into public.payments (reference_type, reference_id, seller_creator_id, amount, status, verified_at, created_at)
    select 'order', o.id, o.seller_creator_id, 100.00, 'captured',
           v_now - interval '3 days', v_now - interval '3 days'
    from public.orders o
    where o.status = 'paid'
    order by o.created_at
    limit 5200 - v_p;
  end if;

  -- ledger_entries -> at least 5,200 sale credits (same paid orders)
  select count(*) into v_l from public.ledger_entries;
  if v_l < 5200 then
    insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
    select o.seller_creator_id, 'sale', 89.00, 'order', o.id, 0, 89.00, v_now - interval '3 days'
    from public.orders o
    where o.status = 'paid'
    order by o.created_at
    limit 5200 - v_l;
  end if;

  -- withdrawals -> at least 250 (status mix across the queue filter)
  select count(*) into v_w from public.withdrawals;
  if v_w < 250 and v_cid is not null then
    insert into public.withdrawals (creator_id, amount, status, reference_id, created_at)
    select v_cid, 100.00,
      case when g % 10 = 0 then 'pending' when g % 10 = 1 then 'approved'
           when g % 10 = 2 then 'rejected' else 'completed' end,
      null, v_now - ((g % 60) || ' days')::interval
    from generate_series(1, 250 - v_w) g;
  end if;

  -- payment_events -> at least 4,000 rows on the created_at index path
  select count(*) into v_pe from public.payment_events;
  if v_pe < 4000 then
    insert into public.payment_events (id, event_type, payment_id, created_at)
    select gen_random_uuid(), 'authorized', p.id, v_now - interval '2 days'
    from public.payments p
    order by p.created_at
    limit 4000 - v_pe;
  end if;

  -- creator profiles -> at least 100 (creator-list scale). Profile synthesis
  -- requires a matching auth.users row; the on_auth_user_created trigger then
  -- auto-creates the profile with role 'creator'. Rolled back with the whole run.
  select count(*) into v_c from public.profiles where role = 'creator';
  if v_c < 100 then
    insert into auth.users (id, email, is_sso_user, is_anonymous)
    select gen_random_uuid(),
           'perf-creator-' || gen_random_uuid()::text || '@test.local',
           false, false
    from generate_series(1, 100 - v_c);
  end if;

  select count(*) into v_c from public.profiles;
  select count(*) into v_o from public.orders;
  select count(*) into v_p from public.payments;
  raise notice 'NOTE: seed top-up complete — profiles=%, orders=%, payments=% (all rolled back).', v_c, v_o, v_p;
end;
$$;

-- ---------------------------------------------------------------------------
-- (3b) Seed-scale gate (assert the thresholds the time budgets rely on)
-- ---------------------------------------------------------------------------
do $$
declare
  v_c bigint;
  v_o bigint;
  v_p bigint;
begin
  select count(*) into v_c from public.profiles where role = 'creator';
  select count(*) into v_o from public.orders;
  select count(*) into v_p from public.payments;
  perform pg_temp.ok('seed >= 100 creators', v_c >= 100, 'creators=' || v_c::text);
  perform pg_temp.ok('seed >= 10,000 orders', v_o >= 10000, 'orders=' || v_o::text);
  perform pg_temp.ok('seed >= 5,000 payments', v_p >= 5000, 'payments=' || v_p::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- (4)+(5) Canonical list RPCs at seed scale: page 0 < 2000 ms, LIMIT <= 100.
--         Signatures (positional) verified against the migration sources:
--         withdrawals(status,limit,offset,...); products/search/status/creator/
--         price_min,price_max,limit,offset); transactions(t,from,to,creator,
--         search,page,limit); audit(...,page,limit,search).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  t0 timestamptz;
  ms int;
  c int;
begin
  select id into v_admin from public.profiles where role = 'admin'
    order by created_at asc limit 1;

  if v_admin is null then
    raise notice 'NOTE: no admin profile available; skipping list-RPC TIME + LIMIT assertions.';
  else
    perform pg_temp.impersonate(v_admin);
    perform set_config('request.jwt.claim.role', 'authenticated', true);

    -- admin_withdrawal_stats (aggregate, no paging)
    t0 := clock_timestamp();
    perform (select * from public.admin_withdrawal_stats());
    ms := extract(milliseconds from clock_timestamp() - t0);
    perform pg_temp.ok('admin_withdrawal_stats < 2000 ms', ms < 2000, ms::text || ' ms');

    -- withdrawals: (p_status, p_limit, p_offset)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_withdrawals(null, 100, 0));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_withdrawals(null, 100, 0));
    perform pg_temp.ok('admin_withdrawals < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- creators: (p_search, p_status, p_role, p_limit, p_offset)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_creators(null, 'all', null, 100, 0));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_creators(null, 'all', null, 100, 0));
    perform pg_temp.ok('admin_creators < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- products: (p_search, p_status, p_creator, p_price_min, p_price_max, p_limit, p_offset)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_products(null, 'all', null, null, null, 100, 0));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_products(null, 'all', null, null, null, 100, 0));
    perform pg_temp.ok('admin_products < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- sessions: (p_search, p_status, p_creator, p_limit, p_offset)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_sessions(null, 'all', null, 100, 0));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_sessions(null, 'all', null, 100, 0));
    perform pg_temp.ok('admin_sessions < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- orders: (p_search, p_status, p_payment_status, p_from, p_to, p_creator, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_orders(null, 'all', null, null, null, null, 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_orders(null, 'all', null, null, null, null, 0, 100));
    perform pg_temp.ok('admin_orders < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- bookings: (p_search, p_status, p_scope, p_from, p_to, p_creator, p_slot_flag, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_bookings(null, 'all', 'all', null, null, null, 'all', 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_bookings(null, 'all', 'all', null, null, null, 'all', 0, 100));
    perform pg_temp.ok('admin_bookings < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- payments: (p_search, p_status, p_type, p_from, p_to, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_payments(null, 'all', 'all', null, null, 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_payments(null, 'all', 'all', null, null, 0, 100));
    perform pg_temp.ok('admin_payments < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- transactions: (p_type, p_from, p_to, p_creator, p_search, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_transactions('all', null, null, null, null, 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_transactions('all', null, null, null, null, 0, 100));
    perform pg_temp.ok('admin_transactions < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- transactions_totals: (p_type, p_from, p_to, p_creator, p_search) — aggregate
    t0 := clock_timestamp();
    perform (select * from public.admin_transactions_totals('all', null, null, null, null));
    ms := extract(milliseconds from clock_timestamp() - t0);
    perform pg_temp.ok('admin_transactions_totals < 2000 ms', ms < 2000, ms::text || ' ms');

    -- balances: (p_search, p_sort, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_balances(null, 'balance', 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_balances(null, 'balance', 0, 100));
    perform pg_temp.ok('admin_balances < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- reconciliation_findings: (p_status, p_kind, p_page, p_limit)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_reconciliation_findings('all', 'all', 0, 100));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_reconciliation_findings('all', 'all', 0, 100));
    perform pg_temp.ok('admin_reconciliation_findings < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- audit: (p_action, p_actor, p_entity_type, p_entity_id, p_from, p_to, p_page, p_limit, p_search)
    t0 := clock_timestamp();
    perform (select count(*) from public.admin_audit(null, null, null, null, null, null, 0, 100, null));
    ms := extract(milliseconds from clock_timestamp() - t0);
    c  := (select count(*) from public.admin_audit(null, null, null, null, null, null, 0, 100, null));
    perform pg_temp.ok('admin_audit < 2000 ms, page 0', ms < 2000 and c <= 100, ms::text || ' ms, n=' || c::text);

    -- revenue_summary: (p_from, p_to, p_bucket, ...) — 30-day/day window
    t0 := clock_timestamp();
    perform (select * from public.admin_revenue_summary(now() - interval '30 days', now(), 'day', null, null, null));
    ms := extract(milliseconds from clock_timestamp() - t0);
    perform pg_temp.ok('admin_revenue_summary < 2000 ms (30d/day)', ms < 2000, ms::text || ' ms');

    -- profit: (p_from, p_to, p_bucket) — 30-day/day window
    t0 := clock_timestamp();
    perform (select * from public.admin_profit(now() - interval '30 days', now(), 'day'));
    ms := extract(milliseconds from clock_timestamp() - t0);
    perform pg_temp.ok('admin_profit < 2000 ms (30d/day)', ms < 2000, ms::text || ' ms');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- (6) Soft index-coverage sanity (existence on every list path)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('admin list paths have the Phase 16 covering indexes present',
    exists (select 1 from pg_indexes where indexname='orders_product_status_idx')
    and exists (select 1 from pg_indexes where indexname='bookings_session_status_idx')
    and exists (select 1 from pg_indexes where indexname='ledger_entries_reference_idx')
    and exists (select 1 from pg_indexes where indexname='payments_reference_created_idx')
    and exists (select 1 from pg_indexes where indexname='payments_status_created_idx')
    and exists (select 1 from pg_indexes where indexname='withdrawals_status_updated_idx')
    and exists (select 1 from pg_indexes where indexname='profiles_role_created_idx')
    and exists (select 1 from pg_indexes where indexname='payment_events_created_idx')
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- (7) Smoke probe RPCs (dev harness contract)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('admin__smoke_probe exists',
    exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname='admin__smoke_probe'));
  perform pg_temp.ok('admin__smoke_probe_remove exists',
    exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname='admin__smoke_probe_remove'));
  perform pg_temp.ok('smoke probes are SECURITY DEFINER',
    (select p.prosecdef from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='admin__smoke_probe') is true
    and (select p.prosecdef from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='admin__smoke_probe_remove') is true);
  perform pg_temp.ok('anon cannot execute admin__smoke_probe',
    not has_function_privilege('anon', 'public.admin__smoke_probe(text,text)', 'execute'));
  perform pg_temp.ok('anon cannot execute admin__smoke_probe_remove',
    not has_function_privilege('anon', 'public.admin__smoke_probe_remove(text,uuid)', 'execute'));
  perform pg_temp.ok('authenticated can execute admin__smoke_probe',
    has_function_privilege('authenticated', 'public.admin__smoke_probe(text,text)', 'execute'));
  perform pg_temp.ok('authenticated can execute admin__smoke_probe_remove',
    has_function_privilege('authenticated', 'public.admin__smoke_probe_remove(text,uuid)', 'execute'));
end;
$$;

select count(*) filter (where ok) as passed,
       count(*) filter (where not ok) as failed
  from pg_temp.t_results;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;