-- =============================================================================
-- PayPage — Phase 17 acceptance dataset seed
-- -----------------------------------------------------------------------------
-- Purpose : build a deterministic, realistic dataset that exercises the §21
--           global acceptance criteria end-to-end on a CLEAN environment
--           (`supabase db reset` / a fresh staging DB that applied all 34
--           migrations). The live DB never consumes this file: Phase 17 runs
--           the equivalent scenario as an in-transaction ROLLBACK suite
--           (supabase/tests/admin_acceptance.sql).
--
-- Safety  : idempotent. If the marker profile (acceptance-admin@paypage.test)
--           already exists this file no-ops. Every user email uses the
--           non-routable `.test` TLD and the fixed admin PIN is documented.
--           Ledger rows maintain exact balance_before/balance_after chains so
--           ledger_invariant and balance summaries hold.
--
-- Seeded scenario summary (acceptance-map in comments):
--   * Criterion 5  : exactly the four reconciliation findings trigger
--                      (a) capture_coverage  -> PAY_COV on a failed booking
--                      (b) withdrawal_debits -> W1 aged approvals (approved,
--                          updated_at now()-8d, debit + reference present)
--                      (c) fee_snapshot     -> B_BAD broken arithmetic
--                      (d) orphan_payments  -> ORPHAN_PAY created 3 days ago
--   * Criterion 6  : O1 is a captured order payment => admin_refund_payment
--                     target for the refund-path proof.
--   * Criterion 7  : R9 regression base (payments/withdrawals grants) present;
--                     the create-withdrawal service path is exercised by the
--                     acceptance suite + live scripts, not this file.
--   * Criterion 13 : O_DEL references P2, which is deleted at the end of the
--                     seed => historical order keeps snapshot, product gone.
--   * Criterion 14 : theme library (published/draft/archived) + seller-b
--                     storefront with applied_theme_id (copy-on-apply base).
--   * Criterion 15 : a non-empty admin_audit_log for the seed actions.
-- =============================================================================

do $$
declare
  v_admin     uuid;
  v_seller_a  uuid;
  v_seller_b  uuid;
  v_buyer     uuid;
  v_p1        uuid;
  v_p2        uuid;
  v_s1        uuid;
  v_s2        uuid;
  v_sl1       uuid;
  v_sl2       uuid;
  v_sl_bad    uuid;
  v_sl_cov    uuid;
  v_o1        uuid;
  v_b1        uuid;
  v_o_del     uuid;
  v_b_bad     uuid;
  v_b_fail    uuid;
  v_pay_o1    uuid;
  v_pay_b1    uuid;
  v_pay_del   uuid;
  v_pay_bad   uuid;
  v_pay_cov   uuid;
  v_orphan    uuid;
  v_w1        uuid;
  v_theme_pub uuid;
  v_theme_arch uuid;
  v_theme_draft uuid;
  v_bal       numeric;
begin
  -- ---------------------------------------------------------------------------
  -- Idempotency guard
  -- ---------------------------------------------------------------------------
  if exists (select 1 from public.profiles where email = 'acceptance-admin@paypage.test') then
    raise notice 'acceptance dataset already present (marker profile found); skipping seed.';
    return;
  end if;

  -- ---------------------------------------------------------------------------
  -- 1. Identities
  -- ---------------------------------------------------------------------------
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acceptance-admin@paypage.test', crypt('acc-admin-pw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"acceptanceadmin","full_name":"Acceptance Admin"}'::jsonb,
     now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acceptance-seller@paypage.test', crypt('acc-seller-pw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"acceptanceseller","full_name":"Acceptance Seller"}'::jsonb,
     now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acceptance-seller-b@paypage.test', crypt('acc-sellerb-pw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"isolation-seller","full_name":"Isolation Seller"}'::jsonb,
     now(), now()),
    ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
     'acceptance-buyer@paypage.test', crypt('acc-buyer-pw', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"acceptancebuyer","full_name":"Acceptance Buyer"}'::jsonb,
     now(), now());

  select id into v_admin    from public.profiles where email = 'acceptance-admin@paypage.test';
  select id into v_seller_a from public.profiles where email = 'acceptance-seller@paypage.test';
  select id into v_seller_b from public.profiles where email = 'acceptance-seller-b@paypage.test';
  select id into v_buyer    from public.profiles where email = 'acceptance-buyer@paypage.test';

  -- email provider identities so password login works against a fresh auth
  insert into auth.identities (provider_id, user_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at)
  select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
         'email', now(), now(), now()
  from auth.users u
  where u.email like 'acceptance-%@paypage.test'
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

  -- ---------------------------------------------------------------------------
  -- 2. Profiles
  -- ---------------------------------------------------------------------------
  update public.profiles set
    name = 'Acceptance Admin', username = 'acceptanceadmin', role = 'admin',
    storefront_visible = false, is_suspended = false,
    admin_pin_hash = crypt('813057', gen_salt('bf')),
    admin_pin_set_at = now(), admin_pin_last_changed_at = now()
  where id = v_admin;

  update public.profiles set
    name = 'Acceptance Seller', username = 'acceptanceseller', role = 'creator',
    storefront_visible = true, is_suspended = false
  where id = v_seller_a;

  update public.profiles set
    name = 'Isolation Seller', username = 'isolation-seller', role = 'creator',
    storefront_visible = true, is_suspended = false
  where id = v_seller_b;

  update public.profiles set
    name = 'Acceptance Buyer', username = 'acceptancebuyer', role = 'creator',
    storefront_visible = false, is_suspended = false
  where id = v_buyer;

  -- ---------------------------------------------------------------------------
  -- 3. Themes (criterion 14 base)
  -- ---------------------------------------------------------------------------
  insert into public.storefront_themes (name, description, theme_config, status, created_by, created_at, updated_at)
  values
    ('Coral Dawn', 'Sands and coral palette', '{"accentColor":"#e8813c","heroTitle":"Coral Dawn","tagline":"warm & inviting","backgroundUrl":"","bannerText":"Welcome","showProducts":true,"showSessions":true}'::jsonb,
     'published', v_admin, now(), now()),
    ('Retro Grain', 'Archive quality, none applied', '{"accentColor":"#b45309","heroTitle":"Retro Grain","tagline":"vintage"}'::jsonb,
     'archived', v_admin, now() - interval '10 days', now() - interval '10 days'),
    ('Mint Draft', 'Draft, never published', '{"accentColor":"#059669","heroTitle":"Mint Draft","tagline":"fresh"}'::jsonb,
     'draft', v_admin, now(), now());

  select id into v_theme_pub   from public.storefront_themes where name = 'Coral Dawn';
  select id into v_theme_arch  from public.storefront_themes where name = 'Retro Grain';
  select id into v_theme_draft from public.storefront_themes where name = 'Mint Draft';

  -- Copy-on-apply base: seller-b storefront carries a COPY of the published
  -- theme config plus its provenance link. Commerce tables are untouched.
  insert into public.creator_storefront (creator_id, config, is_published, published_at, applied_theme_id, updated_at)
  values
    (v_seller_a,
     '{"accentColor":"#7c3aed","heroTitle":"Acceptance Seller","tagline":"Creator catalogue","backgroundUrl":"","bannerText":"Welcome","showProducts":true,"showSessions":true}'::jsonb,
     true, now(), null, now()),
    (v_seller_b,
     '{"accentColor":"#e8813c","heroTitle":"Isolation Seller","tagline":"copy-on-apply","backgroundUrl":"","bannerText":"Themed","showProducts":true,"showSessions":false}'::jsonb,
     true, now(), v_theme_pub, now());

  -- ---------------------------------------------------------------------------
  -- 4. Catalogue (seller-a)
  -- ---------------------------------------------------------------------------
  insert into public.products (creator_id, title, description, price, status)
  values
    (v_seller_a, 'Acceptance Launchpad', 'Catalogue product for healthy paid order', 2000.00, 'published'),
    (v_seller_a, 'Acceptance Durable', 'Deleted after purchase (criterion 13)', 1500.00, 'published');
  select id into v_p1 from public.products where title = 'Acceptance Launchpad';
  select id into v_p2 from public.products where title = 'Acceptance Durable';

  insert into public.sessions (creator_id, title, description, duration_minutes, price, status)
  values
    (v_seller_a, 'Acceptance Strategy Call', 'Healthy confirmed booking', 30, 1000.00, 'active'),
    (v_seller_a, 'Acceptance Deep Dive', '1-hour deep dive on the acceptance dataset', 45, 1200.00, 'active');
  select id into v_s1 from public.sessions where title = 'Acceptance Strategy Call';
  select id into v_s2 from public.sessions where title = 'Acceptance Deep Dive';

  insert into public.session_slots (session_id, start_time, end_time, status)
  values
    (v_s1, now() + interval '2 days',      now() + interval '2 days'  + interval '30 minutes', 'booked'),   -- healthy (B1)
    (v_s2, now() + interval '3 days',      now() + interval '3 days'  + interval '45 minutes', 'booked'),   -- failed booking (capture_coverage)
    (v_s2, now() + interval '4 days',      now() + interval '4 days'  + interval '45 minutes', 'booked'),   -- completed-broken (fee_snapshot)
    (v_s1, now() + interval '5 days',      now() + interval '5 days'  + interval '30 minutes', 'cancelled');
  select id into v_sl1    from public.session_slots where session_id = v_s1 order by start_time limit 1;
  select id into v_sl_cov from public.session_slots where session_id = v_s2 and start_time < now() + interval '4 days' limit 1;
  select id into v_sl_bad from public.session_slots where session_id = v_s2 and start_time >= now() + interval '4 days' limit 1;

  -- ---------------------------------------------------------------------------
  -- 5. Commerce (all configured for the 8% commission / 3% txn fee defaults)
  -- ---------------------------------------------------------------------------
  insert into public.orders (product_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values
    (v_p1, v_seller_a, v_buyer, 'Acceptance Buyer', 'acceptance-buyer@paypage.test',
     2000.00, 8, 160.00, 3, 60.00, 1780.00, 1, 'paid', now() - interval '3 hours', now() - interval '3 hours'),
    (v_p2, v_seller_a, v_buyer, 'Acceptance Buyer', 'acceptance-buyer@paypage.test',
     1500.00, 8, 120.00, 3, 45.00, 1335.00, 1, 'paid', now() - interval '2 hours', now() - interval '2 hours');

  select id into v_o1    from public.orders where product_id = v_p1 and status = 'paid';
  select id into v_o_del from public.orders where product_id = v_p2 and status = 'paid';

  insert into public.bookings (session_id, slot_id, seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
    gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
    creator_net_amount, fee_config_version, status, created_at, updated_at)
  values
    (v_s1, v_sl1, v_seller_a, v_buyer, 'Acceptance Buyer', 'acceptance-buyer@paypage.test',
     1000.00, 8, 80.00, 3, 30.00, 890.00, 1, 'confirmed', now() - interval '3 hours', now() - interval '3 hours'),
    (v_s2, v_sl_bad, v_seller_a, v_buyer, 'Acceptance Buyer', 'acceptance-buyer@paypage.test',
     500.00, 8, 100.00, 3, 50.00, 300.00, 1, 'completed', now() - interval '1 hour', now() - interval '1 hour'),
    (v_s2, v_sl_cov, v_seller_a, v_buyer, 'Acceptance Buyer', 'acceptance-buyer@paypage.test',
     1200.00, null, null, null, null, null, 1, 'failed', now() - interval '1 hour', now() - interval '1 hour');

  select id into v_b1    from public.bookings where session_id = v_s1 and status = 'confirmed';
  select id into v_b_bad from public.bookings where slot_id = v_sl_bad;
  select id into v_b_fail from public.bookings where slot_id = v_sl_cov;

  insert into public.payments (reference_type, reference_id, seller_creator_id,
    razorpay_order_id, razorpay_payment_id, amount, currency, status, verified_at, created_at, updated_at)
  values
    ('order',   v_o1,     v_seller_a, 'rzp_o1',   'pay_o1',   2000.00, 'INR', 'captured', now() - interval '3 hours', now() - interval '3 hours', now() - interval '3 hours'),
    ('order',   v_o_del,  v_seller_a, 'rzp_odel', 'pay_odel', 1500.00, 'INR', 'captured', now() - interval '2 hours', now() - interval '2 hours', now() - interval '2 hours'),
    ('booking', v_b1,     v_seller_a, 'rzp_b1',   'pay_b1',   1000.00, 'INR', 'captured', now() - interval '3 hours', now() - interval '3 hours', now() - interval '3 hours'),
    ('booking', v_b_bad,  v_seller_a, 'rzp_bbad', 'pay_bbad',  500.00, 'INR', 'captured', now() - interval '1 hour',  now() - interval '1 hour',  now() - interval '1 hour'),
    ('booking', v_b_fail, v_seller_a, 'rzp_bcov', 'pay_bcov', 1200.00, 'INR', 'captured', now() - interval '1 hour',  now() - interval '1 hour',  now() - interval '1 hour'),
    ('order',   v_o1,     v_seller_a, 'rzp_orph', 'pay_orph', 2000.00, 'INR', 'created',  null,                       now() - interval '3 days',  now() - interval '3 days');

  select id into v_pay_o1   from public.payments where razorpay_payment_id = 'pay_o1';
  select id into v_pay_del  from public.payments where razorpay_payment_id = 'pay_odel';
  select id into v_pay_b1   from public.payments where razorpay_payment_id = 'pay_b1';
  select id into v_pay_bad  from public.payments where razorpay_payment_id = 'pay_bbad';
  select id into v_pay_cov  from public.payments where razorpay_payment_id = 'pay_bcov';
  select id into v_orphan   from public.payments where razorpay_payment_id = 'pay_orph';

  -- ---------------------------------------------------------------------------
  -- 6. Aged approved withdrawal (criterion 5b) with a proper ledger debit
  -- ---------------------------------------------------------------------------
  insert into public.withdrawals (creator_id, amount, status, reference_id,
    account_holder_name, account_number, ifsc_code, created_at, updated_at)
  values (v_seller_a, 400.00, 'approved', 'MREF-AGED',
    'Acceptance Seller', '0000000000', 'HDFC0000000',
    now() - interval '8 days', now() - interval '8 days');

  select id into v_w1 from public.withdrawals where reference_id = 'MREF-AGED';

  -- ---------------------------------------------------------------------------
  -- 7. Ledger (exact balance chains; single immutable append-only log)
  -- ---------------------------------------------------------------------------
  v_bal := 0;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller_a, 'adjustment',  5000.00, 'seed',   null, v_bal, v_bal + 5000.00, now() - interval '20 days');
  v_bal := v_bal + 5000.00;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller_a, 'withdrawal', -400.00, 'withdrawal', v_w1, v_bal, v_bal - 400.00, now() - interval '8 days');
  v_bal := v_bal - 400.00;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after, created_at) values
    (v_seller_a, 'sale', 1780.00, 'order',   v_o1,     v_bal, v_bal + 1780.00, now() - interval '3 hours'),
    (v_seller_a, 'sale',  890.00, 'booking', v_b1,     v_bal + 1780.00, v_bal + 1780.00 + 890.00, now() - interval '3 hours'),
    (v_seller_a, 'sale', 1335.00, 'order',   v_o_del,  v_bal + 1780.00 + 890.00, v_bal + 1780.00 + 890.00 + 1335.00, now() - interval '2 hours'),
    (v_seller_a, 'sale',  300.00, 'booking', v_b_bad,  v_bal + 1780.00 + 890.00 + 1335.00, v_bal + 1780.00 + 890.00 + 1335.00 + 300.00, now() - interval '1 hour');
  v_bal := v_bal + 1780.00 + 890.00 + 1335.00 + 300.00;

  -- ---------------------------------------------------------------------------
  -- 8. Criterion 13 (R10): delete the product behind O_DEL. Orders keep their
  --    snapshot; the storefront title is gone so the UI shows "(deleted item)".
  -- ---------------------------------------------------------------------------
  delete from public.products where id = v_p2;

  -- ---------------------------------------------------------------------------
  -- 9. Criterion 15: bootstrap audit rows for the seed actions
  -- ---------------------------------------------------------------------------
  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details, created_at)
  values
    (v_admin, 'seed.acceptance_dataset', 'seed', null,
     jsonb_build_object('profiles', 4, 'orders', 2, 'bookings', 3, 'payments', 6,
       'withdrawals', 1, 'themes', 3, 'balances', jsonb_build_object('seller_a', v_bal)), now()),
    (v_admin, 'admin.seed.theme_library', 'theme', v_theme_pub,
     jsonb_build_object('published', v_theme_pub, 'archived', v_theme_arch, 'draft', v_theme_draft), now() - interval '10 minutes');

  -- For a deterministic reconciliation evidence run, pin the sweep's own record.
  insert into public.reconciliation_sweeps (triggered_by, duration_ms, findings_found)
  values (v_admin, 0, 0)
  on conflict do nothing;

  raise notice 'acceptance dataset seeded (admin PIN 813057, marker acceptance-admin@paypage.test).';
end $$;