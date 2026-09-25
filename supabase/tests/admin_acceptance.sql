-- =============================================================================
-- PayPage — Phase 17 global acceptance suite (adminarchitecture.md §21)
--
-- HOW TO RUN: node supabase/tests/run-regression.mjs <this file>  (live,
-- ROLLBACK-secured) or paste into the Supabase Dashboard SQL editor.
-- Everything runs inside ONE transaction and ends with ROLLBACK, so nothing
-- persists. This file seeds its own in-suite dataset (dedicated admin, seller,
-- buyer, catalogue, commerce, the four reconciliation defects, an aged
-- withdrawal and a theme) and then evidences the global acceptance criteria:
--
--   C1/2/3/10/11  code + build + browser-gated (see Phase 17 record): route
--                 completeness, no client money math, guarded every-write,
--                 performance envelope, realtime. Not asserted in SQL.
--   C4  ledger truth / authoritative figures           (T9)
--   C5  reconciliation live: 4 seeded defect kinds     (T1 + T1b)
--   C6  refund path idempotent + ledger invariant      (T2)
--   C7  R9 closed: grants revoked, service path intact (T3)
--   C8  suspension isolation: storefront + flag        (T4)
--   C9  PIN enforcement + token rotation               (T5)
--   C12 list precludes buyer PII                       (T7)
--   C13 R10: deleted product keeps order history       (T6)
--   C14 theme copy-on-apply isolation                  (T8)
--   C15 audit completeness + append-only               (T10)
-- =============================================================================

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

create temp table pg_temp.st (
  admin uuid, seller uuid, other uuid, buyer uuid,
  product uuid, session uuid, slot uuid,
  h_order uuid, h_order_pay uuid, h_booking uuid, h_booking_pay uuid,
  cov_pay uuid, b_bad uuid, b_bad_pay uuid, w_aged uuid, orphan uuid,
  theme_pub uuid, theme_draft uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.st to authenticated;

-- ---------------------------------------------------------------------------
-- Setup: dedicated admin + seller + buyer + catalogue + the 4 defect dataset
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_other uuid; v_buyer uuid;
  v_product uuid; v_session uuid; v_slot uuid;
  v_h_order uuid; v_h_order_pay uuid; v_h_book uuid; v_h_book_pay uuid;
  v_cov_book uuid; v_cov_pay uuid; v_b_bad uuid; v_b_bad_pay uuid;
  v_w uuid; v_orphan uuid; v_theme_pub uuid; v_theme_draft uuid;
  v_bal numeric;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acc-admin@test.local', crypt('apw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"accadmin"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acc-seller@test.local', crypt('spw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"accseller"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acc-other@test.local', crypt('opw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"accother"}'::jsonb, now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acc-buyer@test.local', crypt('bpw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"accbuyer"}'::jsonb, now(), now());
  select id into v_admin  from public.profiles where email = 'acc-admin@test.local';
  select id into v_seller from public.profiles where email = 'acc-seller@test.local';
  select id into v_other  from public.profiles where email = 'acc-other@test.local';
  select id into v_buyer  from public.profiles where email = 'acc-buyer@test.local';
  update public.profiles set role = 'admin', name = 'Acc Admin', is_suspended = false
    where id = v_admin;
  update public.profiles set role = 'creator', name = 'Acc Seller', username = 'accseller',
    storefront_visible = true, is_suspended = false where id = v_seller;
  update public.profiles set role = 'creator', name = 'Acc Other', username = 'accother',
    storefront_visible = false, is_suspended = false where id = v_other;
  update public.profiles set role = 'creator', name = 'Acc Buyer', username = 'accbuyer',
    storefront_visible = false, is_suspended = false where id = v_buyer;

  insert into public.creator_storefront (creator_id, config, is_published, published_at, updated_at)
  values (v_seller, jsonb_build_object('accentColor', '#7c3aed', 'heroTitle', 'Acc Seller',
    'tagline', 'creator', 'heroTitle', 'Acc Seller', 'showProducts', true, 'showSessions', true),
    true, now(), now());

  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Acc Course', 1000.00, 'published') returning id into v_product;
  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_seller, 'Acc Call', 30, 1000.00, 'active') returning id into v_session;
  insert into public.session_slots (session_id, start_time, end_time, status)
  values (v_session, now() + interval '2 days', now() + interval '2 days' + interval '30 minutes', 'booked')
  returning id into v_slot;

  -- healthy order + booking (full, correct snapshots)
  insert into public.orders (product_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values (v_product, v_seller, v_buyer, 'Acc Buyer', 'acc-buyer@test.local',
    1000.00, 8, 80.00, 3, 30.00, 890.00, 1, 'paid', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_h_order;
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values ('order', v_h_order, v_seller, 'rzp_ho', 'pay_ho', 1000.00, 'INR', 'captured',
    now() - interval '2 hours', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_h_order_pay;

  insert into public.bookings (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values (v_session, v_slot, v_seller, v_buyer, 'Acc Buyer', 'acc-buyer@test.local',
    1000.00, 8, 80.00, 3, 30.00, 890.00, 1, 'confirmed', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_h_book;
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values ('booking', v_h_book, v_seller, 'rzp_hb', 'pay_hb', 1000.00, 'INR', 'captured',
    now() - interval '2 hours', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_h_book_pay;

  -- defect (a) C5: confirmed booking + captured payment, NO sale ledger credit
  insert into public.bookings (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values (v_session, v_slot, v_seller, v_buyer, 'Acc Buyer', 'acc-buyer@test.local',
    1200.00, 8, 96.00, 3, 36.00, 1068.00, 1, 'confirmed', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_cov_book;
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values ('booking', v_cov_book, v_seller, 'rzp_cov', 'pay_cov', 1200.00, 'INR', 'captured',
    now() - interval '2 hours', now() - interval '2 hours', now() - interval '2 hours')
  returning id into v_cov_pay;

  -- defect (c) C5: completed booking with broken snapshot arithmetic
  insert into public.bookings (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values (v_session, v_slot, v_seller, v_buyer, 'Acc Buyer', 'acc-buyer@test.local',
    500.00, 8, 100.00, 3, 50.00, 300.00, 1, 'completed', now() - interval '1 hour', now() - interval '1 hour')
  returning id into v_b_bad;
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values ('booking', v_b_bad, v_seller, 'rzp_bb', 'pay_bb', 500.00, 'INR', 'captured',
    now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour')
  returning id into v_b_bad_pay;

  -- defect (b) C5: aged approved withdrawal (correct debit + reference present)
  insert into public.withdrawals (creator_id, amount, status, reference_id,
    account_holder_name, account_number, ifsc_code, created_at, updated_at)
  values (v_seller, 400.00, 'approved', 'MREF-SUITE', 'Acc Seller', '0000000000', 'HDFC0000000',
    now() - interval '8 days', now() - interval '8 days')
  returning id into v_w;

  -- defect (d) C5: orphan payment, created 3 days ago against the healthy order
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, created_at, updated_at)
  values ('order', v_h_order, v_seller, 'rzp_orph', 'pay_orph', 1000.00, 'INR', 'created',
    now() - interval '3 days', now() - interval '3 days')
  returning id into v_orphan;

  -- ledger chain (exact invariants: balance_after = balance_before + amount)
  v_bal := 0;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller, 'adjustment',  5000.00, 'seed', null, v_bal, v_bal + 5000.00, now() - interval '20 days');
  v_bal := v_bal + 5000.00;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller, 'withdrawal', -400.00, 'withdrawal', v_w, v_bal, v_bal - 400.00, now() - interval '8 days');
  v_bal := v_bal - 400.00;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller, 'sale', 890.00, 'order',   v_h_order, v_bal, v_bal + 890.00, now() - interval '2 hours'),
    (v_seller, 'sale', 890.00, 'booking', v_h_book,  v_bal + 890.00, v_bal + 1780.00, now() - interval '2 hours'),
    (v_seller, 'sale', 300.00, 'booking', v_b_bad,   v_bal + 1780.00, v_bal + 2080.00, now() - interval '1 hour');

  -- themes for C14 (valid StorefrontConfig shape incl. theme.accent)
  insert into public.storefront_themes (name, description, theme_config, status, created_by, created_at, updated_at)
  values ('Suite Coral Published', 'published copy-on-apply',
    jsonb_build_object('heroTitle', 'Suite Coral', 'tagline', 'acc',
      'accentColor', '#e8813c', 'showProducts', true, 'showSessions', true,
      'theme', jsonb_build_object('accent', '#e8813c')),
    'published', v_admin, now(), now())
  returning id into v_theme_pub;
  insert into public.storefront_themes (name, description, theme_config, status, created_by, created_at, updated_at)
  values ('Suite Draft', 'draft, not applyable',
    jsonb_build_object('accentColor', '#059669', 'theme', jsonb_build_object('accent', '#059669')),
    'draft', v_admin, now(), now())
  returning id into v_theme_draft;

  insert into pg_temp.st (admin, seller, other, buyer, product, session, slot,
    h_order, h_order_pay, h_booking, h_booking_pay, cov_pay, b_bad, b_bad_pay, w_aged, orphan,
    theme_pub, theme_draft)
  values (v_admin, v_seller, v_other, v_buyer, v_product, v_session, v_slot,
    v_h_order, v_h_order_pay, v_h_book, v_h_book_pay, v_cov_pay, v_b_bad, v_b_bad_pay, v_w, v_orphan,
    v_theme_pub, v_theme_draft);
end $$;

-- ---------------------------------------------------------------------------
-- Token setup (authenticated as the dedicated admin): PIN + HMAC token
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_r jsonb; v_token text;
begin
  select admin into v_admin from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_set_pin('815046');
  perform pg_temp.ok('C9 - first-time PIN set succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_verify_access('815046');
  v_token := v_r ->> 'token';
  update pg_temp.st set token = coalesce(v_token, token);
  perform pg_temp.ok('C9 - correct PIN issues a HMAC token', v_token is not null, v_token::text);
  perform pg_temp.ok('C9 - token validates', public.admin_token_valid(v_token) is true);
end $$;

-- ---------------------------------------------------------------------------
-- T6 / C13: R10 — deleted product keeps order history + snapshot economics
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_p uuid; v_o uuid; v_pay uuid; v_row record;
  v_n bigint;
begin
  select admin, seller into v_admin, v_seller from pg_temp.st;

  insert into public.products (creator_id, title, price, status)
  values (v_seller, 'Acc Deletable', 1500.00, 'published') returning id into v_p;
  insert into public.orders (product_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values (v_p, v_seller, (select buyer from pg_temp.st), 'Acc Buyer', 'acc-buyer@test.local',
    1500.00, 8, 120.00, 3, 45.00, 1335.00, 1, 'paid', now(), now())
  returning id into v_o;
  insert into public.payments (reference_type, reference_id, seller_creator_id, razorpay_order_id,
    razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values ('order', v_o, v_seller, 'rzp_del', 'pay_del', 1500.00, 'INR', 'captured', now(), now(), now())
  returning id into v_pay;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at)
  select v_seller, 'sale', 1335.00, 'order', v_o, coalesce(max(balance_after), 0),
      coalesce(max(balance_after), 0) + 1335.00, now()
  from public.ledger_entries where creator_id = v_seller;

  delete from public.products where id = v_p;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select * into v_row from public.admin_orders(v_o::text, 'all', null, null, null, null, 0, 5)
  limit 1;
  select count(*) into v_n from public.orders where id = v_o and product_id is null;

  perform pg_temp.ok('C13 - order survives product deletion, product_id NULL (UI renders "(deleted item)")',
    v_row.id = v_o and v_row.item_title is null and v_n = 1,
    format('id=%s title=%s product_id_null=%s', v_row.id, v_row.item_title, v_n));
  perform pg_temp.ok('C13 - order keeps full fee snapshot + payment status',
    v_row.gross_amount = 1500.00 and v_row.creator_net_amount = 1335.00
      and v_row.commission_amount = 120.00 and v_row.payment_status = 'captured',
    format('gross=%s net=%s status=%s', v_row.gross_amount, v_row.creator_net_amount, v_row.payment_status));
end $$;

-- ---------------------------------------------------------------------------
-- T1 / C5: reconciliation detects exactly our four defect kinds live
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_r jsonb;
  v_has_cov boolean; v_has_wd boolean; v_has_fs boolean; v_has_orp boolean;
begin
  select admin into v_admin from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    perform public.admin_run_reconciliation(now() - interval '120 days');
    perform pg_temp.ok('C5 - p_since out-of-range rejected (22023)', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('C5 - p_since out-of-range rejected (22023)', true);
  end;

  v_r := public.admin_run_reconciliation();
  perform pg_temp.ok('C5 - reconciliation ran and found >= 4 findings',
    ((v_r ->> 'found')::int >= 4), v_r::text);

  select exists (select 1 from public.reconciliation_findings
    where kind = 'capture_coverage' and resolved_at is null
      and entity_id = (select cov_pay from pg_temp.st)) into v_has_cov;
  select exists (select 1 from public.reconciliation_findings
    where kind = 'withdrawal_debits' and resolved_at is null
      and entity_id = (select w_aged from pg_temp.st)) into v_has_wd;
  select exists (select 1 from public.reconciliation_findings
    where kind = 'fee_snapshot' and resolved_at is null
      and entity_id = (select b_bad from pg_temp.st)) into v_has_fs;
  select exists (select 1 from public.reconciliation_findings
    where kind = 'orphan_payments' and resolved_at is null
      and entity_id = (select orphan from pg_temp.st)) into v_has_orp;

  perform pg_temp.ok('C5 - capture_coverage flags our captured-no-sale payment', v_has_cov,
    format('%s', coalesce((select id from public.reconciliation_findings
      where kind = 'capture_coverage' and entity_id = (select cov_pay from pg_temp.st) limit 1), null)));
  perform pg_temp.ok('C5 - withdrawal_debits flags our aged approval', v_has_wd);
  perform pg_temp.ok('C5 - fee_snapshot flags our broken booking', v_has_fs);
  perform pg_temp.ok('C5 - orphan_payments flags our stuck payment', v_has_orp);

  perform pg_temp.ok('C5 - open-by-kind summary contains the four kinds',
    (v_r -> 'summary' -> 'open_by_kind' ? 'capture_coverage')
    and (v_r -> 'summary' -> 'open_by_kind' ? 'withdrawal_debits')
    and (v_r -> 'summary' -> 'open_by_kind' ? 'fee_snapshot')
    and (v_r -> 'summary' -> 'open_by_kind' ? 'orphan_payments'), v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T1b / C5: resolving each finding stamps it, writes audit + resolved_by
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_token text; v_r jsonb; v_f uuid; v_action text;
begin
  select admin, token into v_admin, v_token from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select id into v_f from public.reconciliation_findings
    where kind = 'capture_coverage' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_f, 'duplicate capture kept refunded', v_token);
  v_action := v_r ->> 'auto_action';
  perform pg_temp.ok('C5 - capture_coverage auto-refunds and stamps resolved_by',
    (v_r ->> 'ok')::boolean is true
      and v_action = 'payment_refund'
      and (select resolved_by = v_admin from public.reconciliation_findings where id = v_f),
    v_r::text);
  perform pg_temp.ok('C5 - the refunded payment flipped to refunded',
    (select status = 'refunded' from public.payments
       where id = (select entity_id from public.reconciliation_findings where id = v_f)));

  select id into v_f from public.reconciliation_findings
    where kind = 'fee_snapshot' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_f, 'mischarge repaired via reconciliation', v_token);
  perform pg_temp.ok('C5 - fee_snapshot auto-repairs and stamps resolution',
    (v_r ->> 'ok')::boolean is true
      and (select resolved_at is not null from public.reconciliation_findings where id = v_f),
    v_r::text);
  perform pg_temp.ok('C5 - fee repair appended an adjustment + updated the snapshot',
    exists (select 1 from public.ledger_entries le
       where le.creator_id = (select seller from pg_temp.st) and le.type = 'adjustment'
         and le.amount = round((select creator_net_amount from public.bookings
              where id = (select entity_id from public.reconciliation_findings where id = v_f)) - 300.00, 2)
         and le.created_at >= (select resolved_at from public.reconciliation_findings where id = v_f) - interval '1 second')
      and round((select creator_net_amount from public.bookings
            where id = (select entity_id from public.reconciliation_findings where id = v_f)), 2)
          = round((select gross_amount from public.bookings
              where id = (select entity_id from public.reconciliation_findings where id = v_f))
            - (select commission_amount from public.bookings
              where id = (select entity_id from public.reconciliation_findings where id = v_f))
            - (select transaction_fee_amount from public.bookings
              where id = (select entity_id from public.reconciliation_findings where id = v_f)), 2));

  select id into v_f from public.reconciliation_findings
    where kind = 'orphan_payments' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_f, 'mission stuck payment failed', v_token);
  perform pg_temp.ok('C5 - orphan auto-fails and stamps resolution',
    (v_r ->> 'ok')::boolean is true
      and (select status = 'failed' from public.payments
            where id = (select entity_id from public.reconciliation_findings where id = v_f)),
    v_r::text);

  select id into v_f from public.reconciliation_findings
    where kind = 'withdrawal_debits' and resolved_at is null limit 1;
  v_r := public.admin_resolve_finding(v_f, 'aged payout noted manually for ops', v_token);
  perform pg_temp.ok('C5 - withdrawal_debits resolves as manual note (no state change)',
    (v_r ->> 'ok')::boolean is true
      and (v_r ->> 'auto_action') = 'manual'
      and (select resolved_at is not null from public.reconciliation_findings where id = v_f),
    v_r::text);

  perform pg_temp.ok('C5 - every resolution wrote an actor/action/entity audit row',
    (select count(*) from public.admin_audit_log
      where actor_id = v_admin and action = 'admin.reconciliation.resolve') >= 4);
end $$;

-- ---------------------------------------------------------------------------
-- T2 / C6: refund path — captured order payment -> refunded, ONE adjustment,
-- idempotent replay, ledger invariant holds
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_token text; v_pay uuid; v_r jsonb; v_r2 jsonb; v_ref uuid;
  v_l_before bigint; v_adj_count bigint; v_audit_count bigint; v_n bigint;
  v_bal_before numeric; v_bal_after numeric;
begin
  select admin, token, h_order_pay, h_order into v_admin, v_token, v_pay, v_ref from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select round(coalesce(sum(le.amount), 0), 2) into v_bal_before
    from public.ledger_entries le
    where le.creator_id = (select seller from pg_temp.st);

  v_r := public.admin_refund_payment(v_pay, 'Acc buyer requested a refund', v_token);
  perform pg_temp.ok('C6 - refund on a captured order payment succeeds',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('C6 - payment + order both flip to refunded',
    (select status = 'refunded' from public.payments where id = v_pay)
      and (select status = 'refunded' from public.orders where id = v_ref));

  select count(*) into v_adj_count from public.ledger_entries
    where creator_id = (select seller from pg_temp.st)
      and type = 'adjustment' and reference_type = 'order' and reference_id = v_ref;
  perform pg_temp.ok('C6 - exactly ONE negative adjustment row for the refund',
    v_adj_count = 1, format('adjustments=%s', v_adj_count));

  select count(*) into v_audit_count from public.admin_audit_log
    where actor_id = v_admin and action = 'admin.payment.refund'
      and entity_type = 'payment' and entity_id = v_pay;
  perform pg_temp.ok('C6 - refund audited exactly once', v_audit_count = 1, format('audit=%s', v_audit_count));

  select round(coalesce(sum(le.amount), 0), 2) into v_bal_after
    from public.ledger_entries le
    where le.creator_id = (select seller from pg_temp.st);
  perform pg_temp.ok('C6 - ledger invariant: balance falls by exactly the NET refund',
    round(v_bal_after, 2) = round(v_bal_before - 890.00, 2),
    format('before=%s after=%s', v_bal_before, v_bal_after));

  select count(*) into v_n from (
    select le.id from public.ledger_entries le
    where le.creator_id = (select seller from pg_temp.st)
      and le.balance_after <> round(le.balance_before + le.amount, 2)
  ) broken;
  perform pg_temp.ok('C6 - every ledger row satisfies before+amount=after (invariant)',
    v_n = 0, format('broken=%s', v_n));
  perform pg_temp.ok('C6 - ledger tail equals the authoritative replay (sum)',
    exists (select 1 from public.ledger_entries le
      where le.creator_id = (select seller from pg_temp.st)
        and le.balance_after = round(v_bal_after, 2)),
    format('sum=%s', v_bal_after));

  v_r2 := public.admin_refund_payment(v_pay, 'Acc buyer requested a refund', v_token);
  perform pg_temp.ok('C6 - replay is unchanged (idempotent), no double refund',
    (v_r2 ->> 'ok')::boolean is true and (v_r2 ->> 'unchanged')::boolean is true, v_r2::text);
  select count(*) into v_adj_count from public.ledger_entries
    where creator_id = (select seller from pg_temp.st) and type = 'adjustment'
      and reference_type = 'order' and reference_id = v_ref;
select count(*) into v_audit_count from public.admin_audit_log
         where actor_id = v_admin and action = 'admin.payment.refund' and entity_id = v_pay;
  perform pg_temp.ok('C6 - replay adds NO ledger rows and NO audit rows',
    v_adj_count = 1 and v_audit_count = 1,
    format('adjustments=%s audit=%s', v_adj_count, v_audit_count));
end $$;

-- ---------------------------------------------------------------------------
-- T3 / C7: R9 closed — grants revoked, service-role path intact
-- ---------------------------------------------------------------------------
do $$
declare
  v_seller uuid; v_r jsonb; v_wd uuid; v_bal numeric;
begin
  select seller into v_seller from pg_temp.st;

  perform pg_temp.ok('C7 - authenticated lacks EXECUTE on create_withdrawal_reservation',
    not has_function_privilege('authenticated', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
  perform pg_temp.ok('C7 - anon lacks EXECUTE on create_withdrawal_reservation',
    not has_function_privilege('anon', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
  perform pg_temp.ok('C7 - service_role retains EXECUTE (create-withdrawal edge fn)',
    has_function_privilege('service_role', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));

  -- run the same flow the create-withdrawal edge function uses: service role,
  -- no authenticated sub claim.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform set_config('request.jwt.claim.sub', '', true);
  v_r := public.create_withdrawal_reservation(v_seller, 200, 'acc-svc-res');
  v_wd := (v_r ->> 'withdrawal_id')::uuid;
  perform pg_temp.ok('C7 - service_role reservation succeeds and debits the ledger',
    (v_r ->> 'ok')::boolean is true
      and exists (select 1 from public.ledger_entries
        where creator_id = v_seller and type = 'withdrawal' and reference_id = v_wd),
    v_r::text);
  v_bal := (select balance_after from public.ledger_entries
    where creator_id = v_seller order by created_at desc, id desc limit 1);
  perform pg_temp.ok('C7 - reservation never drives the balance negative', v_bal > 0, format('balance=%s', v_bal));
end $$;

-- ---------------------------------------------------------------------------
-- T4 / C8: suspension isolation — storefront excluded + flag surfaced
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_token text; v_r jsonb; v_row record; v_n bigint;
begin
  select admin, seller, token into v_admin, v_seller, v_token from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_set_creator_status(v_seller, true, v_token);
  perform pg_temp.ok('C8 - suspend succeeds (PIN-gated SEC write)',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  select count(*) into v_n from public.profile_storefront where id = v_seller;
  perform pg_temp.ok('C8 - suspended creator removed from profile_storefront', v_n = 0, format('rows=%s', v_n));

  select * into v_row from public.admin_creators('accseller', 'all', null, 20, 0) limit 1;
  perform pg_temp.ok('C8 - creator directory surfaces the suspension flag',
    v_row.id = v_seller and v_row.is_suspended is true,
    format('id=%s suspended=%s', v_row.id, v_row.is_suspended));

  v_r := public.admin_set_creator_status(v_seller, false, v_token);
  perform pg_temp.ok('C8 - reactivation restores storefront visibility',
    (v_r ->> 'ok')::boolean is true
      and exists (select 1 from public.profile_storefront where id = v_seller));
end $$;

-- ---------------------------------------------------------------------------
-- T5 / C9: PIN enforcement on FIN/SEC writes + token rotation
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_token text; v_r jsonb; v_new_token text; v_n bigint;
begin
  select admin, seller, token into v_admin, v_seller, v_token from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_add_adjustment(v_seller, 10, 'no-pin test', null);
  perform pg_temp.ok('C9 - adjustment without PIN token rejected (pin_required)',
    (v_r ->> 'error') = 'pin_required', v_r::text);

  v_r := public.admin_add_adjustment(v_seller, 10, 'garbage pin', 'not-a-token');
  perform pg_temp.ok('C9 - adjustment with invalid token rejected (no pin_required bypass)',
    (v_r ->> 'ok')::boolean is not true, v_r::text);

  v_r := public.admin_add_adjustment(v_seller, 10, 'legit adjustment', v_token);
  perform pg_temp.ok('C9 - adjustment with valid token succeeds + audits',
    (v_r ->> 'ok')::boolean is true
      and (select count(*) from public.admin_audit_log
            where actor_id = v_admin and action = 'admin.adjustment.add' and entity_id = v_seller) >= 1,
    v_r::text);

  v_r := public.admin_rotate_token_secret(v_token);
  perform pg_temp.ok('C9 - HMAC secret rotation succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('C9 - rotated token no longer validates',
    public.admin_token_valid(v_token) is false);
  v_r := public.admin_verify_access('815046');
  v_new_token := v_r ->> 'token';
  update pg_temp.st set token = coalesce(v_new_token, token);
  perform pg_temp.ok('C9 - re-auth issues a fresh token after rotation', v_new_token is not null);

  select count(*) into v_n from public.admin_audit_log
    where actor_id = v_admin and action = 'admin.pin.set';
  perform pg_temp.ok('C9 - PIN lifecycle is audited (admin.pin.set)', v_n >= 1, format('audit=%s', v_n));
end $$;

-- ---------------------------------------------------------------------------
-- T7 / C12: payment LIST carries no buyer PII (detail pages only)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_row record;
begin
  select admin into v_admin from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select * into v_row from public.admin_payments('pay_ho', 'all', 'all', null, null, 0, 20) limit 1;
  perform pg_temp.ok('C12 - payments LIST carries no buyer PII keys',
    not (to_jsonb(v_row) ? 'buyer_name') and not (to_jsonb(v_row) ? 'buyer_email'),
    (to_jsonb(v_row) ->> 'id')::text);
end $$;

-- ---------------------------------------------------------------------------
-- T8 / C14: theme copy-on-apply isolation — commerce never mutates
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_token text; v_theme uuid; v_draft uuid; v_r jsonb;
  v_cfg_before jsonb; v_cfg_after jsonb;
  v_orders_before bigint; v_orders_after bigint;
  v_pay_before bigint; v_pay_after bigint;
  v_ev_before bigint; v_ev_after bigint;
begin
  select admin, seller, token, theme_pub, theme_draft
    into v_admin, v_seller, v_token, v_theme, v_draft from pg_temp.st;

  select config into v_cfg_before from public.creator_storefront where creator_id = v_seller;
  select count(*) into v_orders_before from public.orders where seller_creator_id = v_seller;
  select count(*) into v_pay_before  from public.payments where seller_creator_id = v_seller;
  select count(*) into v_ev_before   from public.payment_events;

  perform pg_temp.impersonate(v_seller);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.creator_apply_theme(v_theme);
  perform pg_temp.ok('C14 - creator applies the published theme successfully',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  select config into v_cfg_after from public.creator_storefront where creator_id = v_seller;
  perform pg_temp.ok('C14 - only theming fields changed (copy-on-apply whitelist)',
    v_cfg_after <> v_cfg_before
      and (v_cfg_after ->> 'accentColor') = '#e8813c'
      and (v_cfg_after -> 'theme' ->> 'accent') = '#e8813c'
      and (v_cfg_after ->> 'heroTitle') = 'Acc Seller',
    v_cfg_after::text);
  perform pg_temp.ok('C14 - applied_theme_id provenance recorded',
    (select applied_theme_id = v_theme from public.creator_storefront where creator_id = v_seller));

  select count(*) into v_orders_after from public.orders where seller_creator_id = v_seller;
  select count(*) into v_pay_after  from public.payments where seller_creator_id = v_seller;
  select count(*) into v_ev_after   from public.payment_events;
  perform pg_temp.ok('C14 - apply never mutates orders/payments/events',
    v_orders_before = v_orders_after and v_pay_before = v_pay_after and v_ev_before = v_ev_after,
    format('orders %s->%s payments %s->%s events %s->%s',
      v_orders_before, v_orders_after, v_pay_before, v_pay_after, v_ev_before, v_ev_after));

  v_r := public.creator_apply_theme(v_draft);
  perform pg_temp.ok('C14 - draft theme apply rejected (theme_not_published)',
    (v_r ->> 'ok')::boolean is not true and (v_r ->> 'error') = 'theme_not_published', v_r::text);

  -- archived/draft themes are invisible to creator library reads (policy) while
  -- the admin action surface stays PIN-gated; the admin THEME WRITE path.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_save_theme(null, 'Suite Isolated', null,
    jsonb_build_object('heroTitle', 'Isolated', 'accentColor', '#0d9488',
      'theme', jsonb_build_object('accent', '#0d9488')),
    null, 'draft', null);
  perform pg_temp.ok('C14 - admin theme WRITE without PIN token rejected',
    (v_r ->> 'ok')::boolean is not true and (v_r ->> 'error') = 'pin_required', v_r::text);
  perform pg_temp.ok('C14 - library grants keep anon out',
    not has_function_privilege('anon', 'public.admin_save_theme(uuid,text,text,jsonb,text,text,text)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T9 / C4 + C12: Balances are ledger-derived (authoritative), zero violations
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_seller uuid; v_bal_rpc numeric; v_tail numeric; v_tot jsonb;
  v_viol bigint;
begin
  select admin, seller into v_admin, v_seller from pg_temp.st;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select current_balance into v_bal_rpc from public.admin_balances(null, 'balance', 0, 100)
    where creator_id = v_seller limit 1;
  select round(coalesce(sum(le.amount), 0), 2) into v_tail
    from public.ledger_entries le where le.creator_id = v_seller;
  perform pg_temp.ok('C4 - Balances RPC equals the authoritative ledger replay (sum of credits/debits)',
    v_bal_rpc = v_tail, format('rpc=%s replay=%s', v_bal_rpc, v_tail));

  v_tot := public.admin_balances_totals();
  select count(*) into v_viol from (
    select le.creator_id from public.ledger_entries le
    group by le.creator_id
    having bool_or(le.balance_after <> round(le.balance_before + le.amount, 2))
  ) bad;
  perform pg_temp.ok('C4 - no ledger invariant violations project-wide',
    v_viol = 0 and (v_tot ->> 'invariant_violations')::int = 0,
    format('computed=%s rpc=%s', v_viol, (v_tot ->> 'invariant_violations')::text));
end $$;

-- ---------------------------------------------------------------------------
-- T10 / C15: audit completeness + append-only
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid; v_n bigint;
begin
  select admin into v_admin from pg_temp.st;
  select count(*) into v_n from public.admin_audit_log where actor_id = v_admin;
  perform pg_temp.ok('C15 - audit log accumulated our FIN/SEC writes',
    v_n >= 8, format('rows=%s', v_n));

  perform pg_temp.ok('C15 - every row carries actor/action/entity/detail/timestamp',
    not exists (select 1 from public.admin_audit_log
      where action like 'admin.%'
        and (action is null or entity_type is null or details is null or created_at is null)));

  perform pg_temp.ok('C15 - authenticated cannot write the audit log (append-only)',
    not has_table_privilege('authenticated', 'public.admin_audit_log', 'insert')
      and not has_table_privilege('authenticated', 'public.admin_audit_log', 'update')
      and not has_table_privilege('authenticated', 'public.admin_audit_log', 'delete'));
  perform pg_temp.ok('C15 - audit reads are admin-gated (no anon)',
    not has_table_privilege('anon', 'public.admin_audit_log', 'select'));
end $$;

-- ---------------------------------------------------------------------------
-- Final summary
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_temp.t_results where ok = false) then
    raise notice 'ALL PHASE 17 ACCEPTANCE ASSERTIONS PASSED.';
  else
    raise notice 'PHASE 17 HAD % FAILED ASSERTION(s).', (select count(*) from pg_temp.t_results where ok = false);
  end if;
end $$;

select n as test, ok, detail from pg_temp.t_results order by n;
rollback;