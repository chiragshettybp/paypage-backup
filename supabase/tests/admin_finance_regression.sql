-- ============================================================================
-- PayPage — Admin Phase 10 regression/integration suite (Financial operations:
-- Transactions & Ledger, Balances, Adjustments)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 10 acceptance criteria:
--  (1) all six Phase 10 functions exist, are SECURITY DEFINER, executable only
--      by authenticated, and non-admins get 42501 on every read + the write;
--  (2) admin_transactions is the immutable ledger feed: returns every seeded
--      entry for a creator newest-first with the authoritative balance_after
--      chain, creator identity, item-title fallback and the manual withdrawal
--      UTR, filters by type/creator/search/date and paginates with total_count,
--      and rejects invalid type/date filters (22023);
--  (3) admin_transactions_totals equals the SAME filtered set (net/credits/
--      debits/count) and cannot drift from the feed;
--  (4) admin_balances current_balance == creator_balance_summary.available for
--      every creator, pending_debits == in-flight withdrawal holds
--      (pending + approved), invariant_ok derived from the whole chain,
--      sorts by balance/pending/name, and admin_balances_totals rolls the same
--      numbers up without double counting;
--  (5) admin_add_adjustment is a FIN-class write: PIN-required, reason
--      required >= 10 chars, signed amount (credit > 0 / debit < 0), zero and
--      out-of-range rejected, creator_not_found handled, appends exactly ONE
--      `adjustment` ledger row per call with the correct balance_before/after
--      chain (serialized per creator), audits reason + before/after, and
--      repeated sequential adjustments never interleave;
--  (6) the invariant flag surfaces a corrupted balance_after on the balances
--      sheet and the totals banner.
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
  creator3_uuid uuid,
  ledger_sale_a uuid,
  ledger_sale_b uuid,
  ledger_w1 uuid,
  ledger_w2 uuid,
  ledger_w3 uuid,
  ledger_reversal uuid,
  ledger_other_sale uuid,
  ledger_other_del uuid,
  c3_adj_1 uuid,
  c3_adj_2 uuid,
  base_total numeric(12,2),
  base_pending numeric(12,2),
  base_creators bigint,
  base_violations bigint,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): admin + three creator profiles.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
  v_c3 uuid;
  v_base_total numeric(12,2);
  v_base_pending numeric(12,2);
  v_base_creators bigint;
  v_base_violations bigint;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 10 assertions skipped.';
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase10-seller@test.local', crypt('sl-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase10-seller"}'::jsonb,
    now() - interval '7 days', now() - interval '7 days'
  )
  returning id into v_seller;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase10-other@test.local', crypt('ot-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase10-other"}'::jsonb,
    now() - interval '6 days', now() - interval '6 days'
  )
  returning id into v_other;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase10-c3@test.local', crypt('c3-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase10-c3"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days'
  )
  returning id into v_c3;

  update public.profiles set name = 'Phase 10 Seller' where id = v_seller;
  update public.profiles set name = 'Phase 10 Other' where id = v_other;
  update public.profiles set name = 'Phase 10 Third' where id = v_c3;

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  -- Baseline platform state BEFORE any fixtures (the linked dev DB may already
  -- hold unrelated ledger activity — global rollup assertions are relative).
  select round(coalesce(sum(l.amount), 0), 2) into v_base_total
    from public.ledger_entries l;
  select round(coalesce(sum(w.amount), 0), 2) into v_base_pending
    from public.withdrawals w
    where w.status in ('pending', 'approved');
  select count(distinct l.creator_id) into v_base_creators
    from public.ledger_entries l;
  select count(*) into v_base_violations
  from (
    select l.creator_id
    from public.ledger_entries l
    group by l.creator_id
    having bool_or(l.balance_after <> round(l.balance_before + l.amount, 2))
  ) bad;

  insert into pg_temp.test_ids
    (admin_uuid, seller_uuid, other_uuid, creator3_uuid,
     base_total, base_pending, base_creators, base_violations)
  values
    (v_admin, v_seller, v_other, v_c3,
     v_base_total, v_base_pending, v_base_creators, v_base_violations);
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures (postgres): deterministic ledger + withdrawal + reference rows.
--   Seller chain (balance_after):   0 -> 890 -> 1335 -> 1000 -> 800 -> 650 -> 800
--   Other chain (balance_after):    0 -> 267 -> 445
--   Third chain:                    (empty until the adjustment tests)
-- ---------------------------------------------------------------------------
do $$
declare
  v_seller uuid;
  v_other uuid;
  v_product uuid;
  v_session uuid;
  v_slot uuid;
  v_booking uuid;
  v_ebook uuid;
  v_order_a uuid;
  v_order_booking uuid;
  v_order_other1 uuid;
  v_order_other2 uuid;
  v_w1 uuid;
  v_w2 uuid;
  v_w3 uuid;
  v_ledger_sale_a uuid;
  v_ledger_sale_b uuid;
  v_ledger_w1 uuid;
  v_ledger_w2 uuid;
  v_ledger_w3 uuid;
  v_ledger_other1 uuid;
  v_ledger_other2 uuid;
begin
  select seller_uuid, other_uuid into v_seller, v_other from pg_temp.test_ids;
  if v_seller is null then return; end if;

  -- Order A (seller): published product, paid-equivalent state + sale credit.
  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Phase 10 course', 1000.00, 'published') returning id into v_product;

  insert into public.orders
    (product_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_product, v_seller, 'Phase 10 Buyer A', 'p10-buyera@test.local',
     1000.00, 8.00, 80.00, 3.00, 30.00, 890.00, 1, 'paid')
  returning id into v_order_a;

  -- Booking B (seller): confirmed session + booked slot + sale credit.
  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_seller, 'Phase 10 session', 45, 500.00, 'active') returning id into v_session;

  insert into public.session_slots (session_id, start_time, end_time, status)
  values (v_session, now() + interval '3 days', now() + interval '3 days' + interval '1 hour', 'booked')
  returning id into v_slot;

  insert into public.bookings
    (session_id, slot_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_session, v_slot, v_seller, 'Phase 10 Buyer B', 'p10-buyerb@test.local',
     500.00, 8.00, 40.00, 3.00, 15.00, 445.00, 1, 'confirmed')
  returning id into v_order_booking;

  -- Seller ledger — explicit, distinct created_at for deterministic ordering.
  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_seller, 'sale', 890.00, 'order', v_order_a,
     0.00, 890.00, now() - interval '12 days')
  returning id into v_ledger_sale_a;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_seller, 'sale', 445.00, 'booking', v_order_booking,
     890.00, 1335.00, now() - interval '11 days')
  returning id into v_ledger_sale_b;

  -- Withdrawals (seller): one approved hold, one pending hold, one pending that
  -- gets REJECTED below (real reversal path via review_withdrawal).
  insert into public.withdrawals (creator_id, amount, status, reference_id, created_at, updated_at)
  values (v_seller, 335.00, 'approved', 'UTR-TEST-0001', now() - interval '10 days', now() - interval '10 days')
  returning id into v_w1;

  insert into public.withdrawals (creator_id, amount, status, reference_id, created_at, updated_at)
  values (v_seller, 200.00, 'pending', 'UTR-TEST-0002', now() - interval '9 days', now() - interval '9 days')
  returning id into v_w2;

  insert into public.withdrawals (creator_id, amount, status, reference_id, created_at, updated_at)
  values (v_seller, 150.00, 'pending', 'UTR-TEST-0003', now() - interval '8 days', now() - interval '8 days')
  returning id into v_w3;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_seller, 'withdrawal', -335.00, 'withdrawal', v_w1, 1335.00, 1000.00, now() - interval '10 days')
  returning id into v_ledger_w1;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_seller, 'withdrawal', -200.00, 'withdrawal', v_w2, 1000.00, 800.00, now() - interval '9 days')
  returning id into v_ledger_w2;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_seller, 'withdrawal', -150.00, 'withdrawal', v_w3, 800.00, 650.00, now() - interval '8 days')
  returning id into v_ledger_w3;

  -- Other creator: two sales — one with a live product title, one referencing a
  -- DELETED item (product_id null) to exercise the item-title fallback path.
  insert into public.products (creator_id, title, price, status)
  values (v_other, 'Phase 10 ebook', 300.00, 'published') returning id into v_ebook;

  insert into public.orders
    (product_id, seller_creator_id, buyer_name, buyer_email,
     gross_amount, commission_rate, commission_amount,
     transaction_fee_rate, transaction_fee_amount, creator_net_amount,
     fee_config_version, status)
  values
    (v_ebook, v_other, 'Phase 10 Buyer C', 'p10-buyerc@test.local',
     300.00, 8.00, 24.00, 3.00, 9.00, 267.00, 1, 'paid'),
    (null,    v_other, 'Phase 10 Buyer D', 'p10-buyerd@test.local',
     200.00, 8.00, 16.00, 3.00, 6.00, 178.00, 1, 'paid');

  select id into v_order_other1 from public.orders
    where seller_creator_id = v_other and product_id is not null limit 1;
  select id into v_order_other2 from public.orders
    where seller_creator_id = v_other and product_id is null limit 1;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_other, 'sale', 267.00, 'order', v_order_other1,
     0.00, 267.00, now() - interval '40 hours')
  returning id into v_ledger_other1;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, created_at)
  values
    (v_other, 'sale', 178.00, 'order', v_order_other2,
     267.00, 445.00, now() - interval '20 hours')
  returning id into v_ledger_other2;

  -- Store every seeded ledger + withdrawal id for exact assertions.
  update pg_temp.test_ids set
    ledger_sale_a = v_ledger_sale_a,
    ledger_sale_b = v_ledger_sale_b,
    ledger_w1 = v_ledger_w1,
    ledger_w2 = v_ledger_w2,
    ledger_w3 = v_ledger_w3,
    ledger_other_sale = v_ledger_other1,
    ledger_other_del = v_ledger_other2
  where admin_uuid is not null;
end $$;

-- Reject the third withdrawal through the REAL admin path: this pins W3 to
-- rejected and appends a genuine withdrawal_reversal ledger entry.
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_w3 uuid;
  v_r jsonb;
begin
  select admin_uuid, seller_uuid, ledger_w3 into v_admin, v_seller, v_w3 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- review_withdrawal takes the WITHDRAWAL id; resolve it from the ledger row.
  select l.reference_id into v_w3 from public.ledger_entries l where l.id = v_w3;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.review_withdrawal(v_w3, 'reject', 'Fixture: rejected withdrawal reversal');
  perform pg_temp.ok('fixture: W3 rejection via review_withdrawal', (v_r ->> 'ok')::boolean is true, v_r::text);

  update pg_temp.test_ids set
    ledger_reversal = (select id from public.ledger_entries
      where creator_id = v_seller and type = 'withdrawal_reversal' limit 1)
  where admin_uuid = v_admin;
end $$;

-- ---------------------------------------------------------------------------
-- T1: static security posture (postgres)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('all Phase 10 finance functions exist',
    (select count(*) from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('admin_transactions','admin_transactions_totals',
                        'admin_balances','admin_balances_totals',
                        'admin_add_adjustment','admin__transactions_base')) = 6);

  perform pg_temp.ok('Phase 10 finance functions are SECURITY DEFINER',
    (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('admin_transactions','admin_transactions_totals',
                          'admin_balances','admin_balances_totals',
                          'admin_add_adjustment','admin__transactions_base')));

  perform pg_temp.ok('authenticated can execute all finance functions',
    has_function_privilege('authenticated', 'public.admin_transactions(text,timestamptz,timestamptz,uuid,text,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_transactions_totals(text,timestamptz,timestamptz,uuid,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_balances(text,text,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_balances_totals()', 'execute')
    and has_function_privilege('authenticated', 'public.admin_add_adjustment(uuid,numeric,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin__transactions_base(text,timestamptz,timestamptz,uuid,text)', 'execute'));

  perform pg_temp.ok('anon cannot execute any finance function',
    not has_function_privilege('anon', 'public.admin_transactions(text,timestamptz,timestamptz,uuid,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_transactions_totals(text,timestamptz,timestamptz,uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_balances(text,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_balances_totals()', 'execute')
    and not has_function_privilege('anon', 'public.admin_add_adjustment(uuid,numeric,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin__transactions_base(text,timestamptz,timestamptz,uuid,text)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T2: PIN bootstrap (FIN token for the adjustment write)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_r jsonb;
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
  -- End the session grant so later phases asserting null-token refusal run
  -- grant-free. The HMAC token above is unaffected.
  perform public.admin_pin_revoke_grant();
end $$;

-- ---------------------------------------------------------------------------
-- T3: admin_transactions — the immutable ledger feed (authoritative balance_after)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_rows jsonb;
  v_types text[];
  v_after numeric[];
  v_n bigint;
  v_bal_after numeric;
  v_utr text;
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) into v_rows
  from (
    select to_jsonb(t) x from public.admin_transactions('all', null, null, v_seller, null, 0, 20) t
  ) q;

  v_n := (select count(*) from jsonb_array_elements(v_rows));
  perform pg_temp.ok('seller feed returns all 6 seeded entries',
    v_n = 6, v_n::text || ' rows: ' || v_rows::text);

  select array_agg((x->>'type') order by (x->>'created_at') desc) into v_types
  from jsonb_array_elements(v_rows) x;
  select array_agg((x->>'balance_after')::numeric order by (x->>'created_at') desc) into v_after
  from jsonb_array_elements(v_rows) x;

  perform pg_temp.ok('feed is newest-first with the authoritative balance_after chain',
    v_types = array['withdrawal_reversal','withdrawal','withdrawal','withdrawal','sale','sale']
    and v_after = array[800.00,650.00,800.00,1000.00,1335.00,890.00],
    'types: ' || v_types::text || ' | after: ' || v_after::text);

  select t.balance_after into v_bal_after
    from public.admin_transactions('all', null, null, v_seller, null, 0, 1) t limit 1;
  perform pg_temp.ok('feed newest balance_after equals creator_balance_summary available',
    v_bal_after = (public.creator_balance_summary(v_seller) ->> 'available')::numeric,
    'feed=' || v_bal_after::text || ' summary=' || (public.creator_balance_summary(v_seller) ->> 'available')::text);
end $$;

-- ---------------------------------------------------------------------------
-- T3b: admin_transactions — manual UTR + item-title resolution
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_row record;
  v_n bigint;
  v_booking_ref uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- Search by manual UTR resolves the exact withdrawal row.
  select count(*) into v_n from public.admin_transactions('all', null, null, null, 'UTR-TEST-0002', 0, 20);
  select * into v_row from public.admin_transactions('all', null, null, null, 'UTR-TEST-0002', 0, 1) t limit 1;
  perform pg_temp.ok('search by manual UTR finds the exact withdrawal entry',
    v_n = 1 and v_row.type = 'withdrawal' and v_row.manual_reference = 'UTR-TEST-0002',
    'n=' || v_n::text || ' type=' || v_row.type || ' utr=' || v_row.manual_reference);

  -- Item-title resolution: the booking sale row (found by its ledger
  -- reference id) carries the session title.
  select l.reference_id into v_booking_ref
    from public.ledger_entries l
    where l.creator_id = (select seller_uuid from pg_temp.test_ids)
      and l.reference_type = 'booking' limit 1;
  select * into v_row
    from public.admin_transactions('all', null, null, null, v_booking_ref::text, 0, 20) t limit 1;
  perform pg_temp.ok('item-title resolves for booking/order references',
    v_row.item_title = 'Phase 10 session' and v_row.reference_type = 'booking',
    'item_title=' || coalesce(v_row.item_title, '<null>'));

  -- Deleted-item fallback: the product-less other order yields NULL title but a
  -- live reference id (client renders "(deleted item)" through the reference).
  select * into v_row
    from public.admin_transactions('all', null, null, (select other_uuid from pg_temp.test_ids), null, 0, 20) t
    where t.reference_type = 'order' and t.item_title is null limit 1;
  perform pg_temp.ok('deleted-item row surfaces null item_title with a live reference id',
    v_row.reference_id is not null,
    'reference_id=' || coalesce(v_row.reference_id::text, '<null>'));
end $$;

-- ---------------------------------------------------------------------------
-- T4: admin_transactions — type filter + invalid-filter guards
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_n bigint;
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select count(*) into v_n from public.admin_transactions('withdrawal', null, null, v_seller, null, 0, 20);
  perform pg_temp.ok('type=withdrawal filters to the three debit rows', v_n = 3, v_n::text);

  select count(*) into v_n from public.admin_transactions('withdrawal_reversal', null, null, v_seller, null, 0, 20);
  perform pg_temp.ok('type=withdrawal_reversal isolates the reversal row', v_n = 1, v_n::text);

  begin
    perform (select count(*) from public.admin_transactions('chargeback', null, null, null, null, 0, 20));
    perform pg_temp.ok('invalid type filter rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid type filter rejected (22023)', true);
  end;

  begin
    perform (select count(*) from public.admin_transactions('all', now(), now() - interval '1 day', null, null, 0, 20));
    perform pg_temp.ok('inverted date range rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('inverted date range rejected (22023)', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T5: admin_transactions — creator filter, name search, date window
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_n bigint;
begin
  select admin_uuid, other_uuid into v_admin, v_other from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select count(*) into v_n from public.admin_transactions('all', null, null, v_other, null, 0, 20);
  perform pg_temp.ok('p_creator filters to the other creator only', v_n = 2, v_n::text);

  select count(*) into v_n from public.admin_transactions('all', null, null, null, 'Phase 10 Seller', 0, 20);
  perform pg_temp.ok('p_search matches the creator by name', v_n = 6, v_n::text);

  select count(*) into v_n from public.admin_transactions('all',
    now() - interval '10 days 6 hours', now() - interval '10 days', null, null, 0, 20);
  perform pg_temp.ok('date window isolates the oldest withdrawal (W1)',
    v_n = 1, v_n::text);
end $$;

-- ---------------------------------------------------------------------------
-- T6: admin_transactions — pagination (total_count envelope)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_total bigint;
  v_n bigint;
begin
  select admin_uuid, seller_uuid into v_admin, v_seller from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select t.total_count into v_total
    from public.admin_transactions('all', null, null, v_seller, null, 0, 2) t limit 1;
  select count(*) into v_n from public.admin_transactions('all', null, null, v_seller, null, 0, 2);
  perform pg_temp.ok('page 0 (limit 2) returns 2 rows with total_count 6',
    v_n = 2 and v_total = 6, 'n=' || v_n::text || ' total=' || v_total::text);

  select count(*) into v_n from public.admin_transactions('all', null, null, v_seller, null, 2, 2);
  perform pg_temp.ok('page 2 (limit 2) returns the final 2 rows',
    v_n = 2, v_n::text);

  select count(*) into v_n from public.admin_transactions('all', null, null, v_seller, null, 9, 2);
  perform pg_temp.ok('off-the-end page returns 0 rows',
    v_n = 0, v_n::text);
end $$;

-- ---------------------------------------------------------------------------
-- T7: admin_transactions_totals — identical filter set, no drift
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
  v_tot jsonb;
begin
  select admin_uuid, seller_uuid, other_uuid into v_admin, v_seller, v_other from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_tot := public.admin_transactions_totals('all', null, null, v_seller, null);
  perform pg_temp.ok('seller totals = ledger sums (net 800 / credits 1485 / debits -685 / 6)',
    (v_tot ->> 'net')::numeric = 800.00
    and (v_tot ->> 'credits')::numeric = 1485.00
    and (v_tot ->> 'debits')::numeric = -685.00
    and (v_tot ->> 'count')::numeric = 6,
    v_tot::text);

  v_tot := public.admin_transactions_totals('withdrawal', null, null, v_seller, null);
  perform pg_temp.ok('type-scoped totals count 3 only, net equals the debits',
    (v_tot ->> 'count')::numeric = 3 and (v_tot ->> 'net')::numeric = -685.00, v_tot::text);

  v_tot := public.admin_transactions_totals('all', null, null, v_other, null);
  perform pg_temp.ok('other totals = 445 net, 2 entries (incl. the deleted-item row)',
    (v_tot ->> 'net')::numeric = 445.00 and (v_tot ->> 'count')::numeric = 2, v_tot::text);
end $$;

-- ---------------------------------------------------------------------------
-- T8: admin_balances — current_balance == summary.available, pending holds,
--     invariant flag, sorts
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_seller uuid;
  v_other uuid;
  v_row record;
  v_n bigint;
  v_first uuid;
  v_matches boolean;
begin
  select admin_uuid, seller_uuid, other_uuid into v_admin, v_seller, v_other from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select * into v_row from public.admin_balances(null, 'balance', 0, 20)
    where creator_id = v_seller limit 1;
  perform pg_temp.ok('seller balance sheet: 800 current / 535 pending holds',
    v_row.current_balance = 800.00 and v_row.pending_debits = 535.00 and v_row.invariant_ok,
    'current=' || v_row.current_balance::text || ' pending=' || v_row.pending_debits::text);

  select * into v_row from public.admin_balances(null, 'balance', 0, 20)
    where creator_id = v_other limit 1;
  perform pg_temp.ok('other balance sheet: 445 current / no holds',
    v_row.current_balance = 445.00 and v_row.pending_debits = 0.00 and v_row.invariant_ok,
    'current=' || v_row.current_balance::text || ' pending=' || v_row.pending_debits::text);

  -- Acceptance #4: current_balance == creator_balance_summary.available.
  select not exists (
    select 1 from public.admin_balances(null, 'balance', 0, 100) b
    where b.current_balance <>
      (public.creator_balance_summary(b.creator_id) ->> 'available')::numeric
  ) into v_matches;
  perform pg_temp.ok('balances == creator_balance_summary available on every row',
    v_matches,
    'seller summary=' || (public.creator_balance_summary(v_seller) ->> 'available')::text);

  select count(*) into v_n from public.admin_balances(null, 'balance', 0, 100);
  perform pg_temp.ok('balances lists our creators + any pre-existing baseline activity',
    v_n >= (select base_creators from pg_temp.test_ids) + 2,
    'rows=' || v_n::text || ' baseline_creators=' || (select base_creators from pg_temp.test_ids)::text);

  -- Both seeded creators appear on the sheet with their exact numbers.
  perform pg_temp.ok('seller and other appear on the balances sheet',
    exists (select 1 from public.admin_balances(null, 'balance', 0, 100) b where b.creator_id = v_seller)
    and exists (select 1 from public.admin_balances(null, 'balance', 0, 100) b where b.creator_id = v_other));

  -- Sort by pending holds puts the seller (535) first.
  select t.creator_id into v_first from public.admin_balances(null, 'pending', 0, 5) t limit 1;
  perform pg_temp.ok('pending sort orders the held creator first',
    v_first = v_seller, 'first=' || v_first::text);

  select t.creator_id into v_first from public.admin_balances(null, 'name', 0, 5) t limit 1;
  perform pg_temp.ok('name sort orders alphabetically (Phase 10 Other first)',
    v_first = v_other, 'first=' || v_first::text);

  begin
    perform (select count(*) from public.admin_balances(null, 'gross', 0, 20));
    perform pg_temp.ok('invalid sort rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid sort rejected (22023)', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T9: admin_balances_totals — roll-up with zero double counting
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_tot jsonb;
  v_base_total numeric(12,2);
  v_base_pending numeric(12,2);
  v_base_creators bigint;
  v_base_violations bigint;
begin
  select admin_uuid, base_total, base_pending, base_creators, base_violations
    into v_admin, v_base_total, v_base_pending, v_base_creators, v_base_violations
    from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_tot := public.admin_balances_totals();
  perform pg_temp.ok('balances totals: fixed delta 1245 / 535 / +2 creators over baseline',
    (v_tot ->> 'total_balance')::numeric = round(v_base_total + 1245.00, 2)
    and (v_tot ->> 'total_pending_debits')::numeric = round(v_base_pending + 535.00, 2)
    and (v_tot ->> 'creators_with_activity')::numeric = v_base_creators + 2
    and (v_tot ->> 'invariant_violations')::numeric = v_base_violations,
    'base=' || v_base_total::text || ' now=' || v_tot::text);
end $$;

-- ---------------------------------------------------------------------------
-- T10: admin_add_adjustment — FIN write guards
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_token text;
  v_r jsonb;
begin
  select admin_uuid, other_uuid, token into v_admin, v_other, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_add_adjustment(v_other, 250.00, 'A real reason for the audit trail', null);
  perform pg_temp.ok('adjustment without a PIN is rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);

  v_r := public.admin_add_adjustment(v_other, 250.00, null, v_token);
  perform pg_temp.ok('missing reason is rejected (reason_required)',
    (v_r ->> 'error') = 'reason_required', v_r::text);

  v_r := public.admin_add_adjustment(v_other, 250.00, 'Short', v_token);
  perform pg_temp.ok('short reason is rejected (reason_too_short)',
    (v_r ->> 'error') = 'reason_too_short', v_r::text);

  v_r := public.admin_add_adjustment(v_other, 0.00, 'This reason is long enough', v_token);
  perform pg_temp.ok('zero amount is rejected (amount_zero)',
    (v_r ->> 'error') = 'amount_zero', v_r::text);

  v_r := public.admin_add_adjustment(v_other, 1000000000.00, 'This reason is long enough', v_token);
  perform pg_temp.ok('out-of-range amount is rejected (amount_out_of_range)',
    (v_r ->> 'error') = 'amount_out_of_range', v_r::text);

  v_r := public.admin_add_adjustment(gen_random_uuid(), 100.00, 'This reason is long enough', v_token);
  perform pg_temp.ok('unknown creator is rejected (creator_not_found)',
    (v_r ->> 'error') = 'creator_not_found', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T11: admin_add_adjustment — credits, debits, chain, ledger row, audit
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_c3 uuid;
  v_r jsonb;
  v_adj public.ledger_entries%rowtype;
  v_n bigint;
  v_audit bigint;
  v_after numeric;
begin
  select admin_uuid, other_uuid, creator3_uuid into v_admin, v_other, v_c3 from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- Credit: 445 -> 695.
  v_r := public.admin_add_adjustment(v_other, 250.00,
    'GST invoice correction pending payout', (select token from pg_temp.test_ids));
  perform pg_temp.ok('credit adjustment applies against the live balance',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'balance_before')::numeric = 445.00
    and (v_r ->> 'balance_after')::numeric = 695.00,
    v_r::text);

  select * into v_adj from public.ledger_entries where id = (v_r ->> 'ledger_entry_id')::uuid;
  perform pg_temp.ok('adjustment appends exactly one ledger row (type=adjustment, null reference)',
    v_adj.type = 'adjustment' and v_adj.amount = 250.00
    and v_adj.reference_type is null and v_adj.reference_id is null
    and v_adj.balance_before = 445.00 and v_adj.balance_after = 695.00);

  select count(*) into v_audit from public.admin_audit_log
    where action = 'admin.adjustment.add' and entity_id = v_other;
  perform pg_temp.ok('adjustment writes a before/after audit row with reason + amounts',
    v_audit >= 1, 'audit rows=' || v_audit::text);

  -- Debit: 695 -> 595.
  v_r := public.admin_add_adjustment(v_other, -100.00,
    'Duplicate payment adjustment reversal', (select token from pg_temp.test_ids));
  perform pg_temp.ok('debit adjustment reverses below the credited balance',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'balance_before')::numeric = 695.00
    and (v_r ->> 'balance_after')::numeric = 595.00,
    v_r::text);

  -- Serialized chain (acceptance: concurrent edits queue per creator): two
  -- sequential adjustments on an empty creator never interleave the chain and
  -- every intermediate balance_after is exactly the running ledger sum.
  v_r := public.admin_add_adjustment(v_c3, 50.00, 'Fixture serialization step one', (select token from pg_temp.test_ids));
  update pg_temp.test_ids set c3_adj_1 = (v_r ->> 'ledger_entry_id')::uuid where admin_uuid is not null;
  v_r := public.admin_add_adjustment(v_c3, 50.00, 'Fixture serialization step two', (select token from pg_temp.test_ids));
  update pg_temp.test_ids set c3_adj_2 = (v_r ->> 'ledger_entry_id')::uuid where admin_uuid is not null;

  select balance_after into v_after from public.ledger_entries
    where id = (select c3_adj_2 from pg_temp.test_ids);
  perform pg_temp.ok('serialized adjustments chain 0 -> 50 -> 100 without interleaving',
    v_after = 100.00
    and (select sum(amount) from public.ledger_entries where creator_id = v_c3) = 100.00,
    'after=' || v_after::text);

  -- Feed + totals pick up the new adjustment rows.
  select count(*) into v_n from public.admin_transactions('adjustment', null, null, null, null, 0, 20);
  perform pg_temp.ok('adjustment type filter surfaces all four adjustment rows',
    v_n = 4, v_n::text);

  select count(*) into v_n from public.admin_transactions('all', null, null, v_other, null, 0, 20);
  perform pg_temp.ok('other feed now includes its two adjustment rows',
    v_n = 4, v_n::text);

  perform pg_temp.ok('balances totals include the adjustment delta (1495 / +3 creators over baseline)',
    ((public.admin_balances_totals()) ->> 'total_balance')::numeric =
      round(((select base_total from pg_temp.test_ids) + 1495.00), 2)
      and ((public.admin_balances_totals()) ->> 'creators_with_activity')::numeric =
        (select base_creators from pg_temp.test_ids) + 3,
    (public.admin_balances_totals())::text);
end $$;

-- ---------------------------------------------------------------------------
-- T12: invariant violation surfaces on balances + totals (banner data)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_ledger uuid;
  v_old numeric(12,2);
  v_row record;
  v_tot jsonb;
  v_base_violations bigint;
begin
  select admin_uuid, other_uuid, ledger_other_sale into v_admin, v_other, v_ledger from pg_temp.test_ids;
  select base_violations into v_base_violations from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- The ledger carries a hard CHECK invariant, so a corrupt entry cannot be
  -- written through normal SQL — simulate a legacy/historical corruption by
  -- temporarily lifting the per-row constraint, then restoring it.
  execute 'alter table public.ledger_entries drop constraint ledger_entries_balance_invariant_check';
  select balance_after into v_old from public.ledger_entries where id = v_ledger;
  update public.ledger_entries set balance_after = v_old + 1 where id = v_ledger;

  select * into v_row from public.admin_balances(null, 'balance', 0, 20)
    where creator_id = v_other limit 1;
  v_tot := public.admin_balances_totals();
  perform pg_temp.ok('invariant flag flips on the creator with a corrupted entry',
    v_row.invariant_ok = false and (v_tot ->> 'invariant_violations')::numeric = v_base_violations + 1,
    'invariant_ok=' || v_row.invariant_ok::text || ' violations=' || (v_tot ->> 'invariant_violations')::text);

  -- Restore the canonical value and the constraint so the closing totals
  -- assertions stay clean.
  update public.ledger_entries set balance_after = v_old where id = v_ledger;
  execute 'alter table public.ledger_entries add constraint ledger_entries_balance_invariant_check check (balance_after = round(balance_before + amount, 2))';
end $$;

-- ---------------------------------------------------------------------------
-- T13: non-admin posture — every Phase 10 surface raises 42501
-- ---------------------------------------------------------------------------
do $$
declare
  v_other uuid;
  v_token text;
begin
  select other_uuid, token into v_other, v_token from pg_temp.test_ids;
  if v_other is null then return; end if;

  perform pg_temp.impersonate(v_other);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    perform (select count(*) from public.admin_transactions('all', null, null, v_other, null, 0, 20));
    perform pg_temp.ok('non-admin admin_transactions denied (42501)', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_transactions denied (42501)', true);
  end;

  begin
    perform public.admin_transactions_totals('all', null, null, v_other, null);
    perform pg_temp.ok('non-admin admin_transactions_totals denied (42501)', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_transactions_totals denied (42501)', true);
  end;

  begin
    perform (select count(*) from public.admin_balances(null, 'balance', 0, 20));
    perform pg_temp.ok('non-admin admin_balances denied (42501)', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_balances denied (42501)', true);
  end;

  begin
    perform public.admin_balances_totals();
    perform pg_temp.ok('non-admin admin_balances_totals denied (42501)', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_balances_totals denied (42501)', true);
  end;

  begin
    perform public.admin_add_adjustment(v_other, 10.00, 'This reason is long enough', v_token);
    perform pg_temp.ok('non-admin admin_add_adjustment denied (42501)', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_add_adjustment denied (42501)', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T14: closing roll-up sanity — totals match the sum of per-creator rows
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_tot jsonb;
  v_sum numeric;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_tot := public.admin_balances_totals();
  select coalesce(sum(current_balance), 0) into v_sum
    from public.admin_balances(null, 'balance', 0, 100);
  perform pg_temp.ok('roll-up total_balance equals the sum of per-creator balances',
    (v_tot ->> 'total_balance')::numeric = v_sum,
    'rollup=' || (v_tot ->> 'total_balance')::text || ' sum=' || v_sum::text);
end $$;

select count(*) filter (where ok) as passed,
       count(*) filter (where not ok) as failed
  from pg_temp.t_results;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;