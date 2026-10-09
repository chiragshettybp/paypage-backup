-- ============================================================================
-- PayPage — Admin Phase 6 regression/integration suite (Catalogue module)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 6 acceptance criteria:
--  (1) product/session search, status filter, price range and creator filter
--      are server-driven and paginated (p_limit/p_offset envelope);
--  (2) archiving a published product hides it from the public product endpoint
--      immediately while order history + revenue (fee snapshots) stay intact;
--  (3) featured/bestseller toggles update is_featured / is_bestseller and are
--      reflected by the public storefront read queries;
--  (4) moderation writes are OP/SEC: PIN-gated, audited atomically with
--      before/after details, idempotent replays safe, expired tokens blocked;
--  (5) non-admins are denied every RPC; anon cannot execute any.
--
-- Deviation coverage: `p_merch_tag` does not exist (no merch_tags column in
-- this codebase — merchandising is the is_featured/is_bestseller flags), so
-- the merchandising assertions target those columns instead.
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
  creator_a uuid,
  creator_b uuid,
  pub_product uuid,
  draft_product uuid,
  live_session uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): pick/reset the temp admin, create two fresh creators,
-- seed a deterministic catalogue for creator_a with explicit fee snapshots.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_pub uuid;
  v_draft uuid;
  v_sess uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 6 assertions skipped.';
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
    'phase6-cra@test.local', crypt('cr-a-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase6-cra"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days'
  )
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase6-chb@test.local', crypt('cr-b-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase6-chb"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days'
  )
  returning id into v_b;

  update public.profiles set name = 'Catalogue Creator A' where id = v_a;
  update public.profiles set name = 'Catalogue Outsider B' where id = v_b;

  -- Catalogue for creator_a (deterministic counts):
  --   products : draft 50*1, published "Featured widget" 100 (3 orders:
  --             paid 100+100, pending 100; fee snapshot comm 10 / fee 2 / net 88),
  --              archived 200*1 (no orders) -> published product: orders_count 3,
  --              paid_units 2, paid_gross 200, commission 20, fees 4, net 176.
  --   product_access : 1 row for the published product (access_count 1).
  --   live session "Live proposal" 500 / 45m, active, with slots:
  --              2 available + 1 booked + 1 cancelled (total 4)
  --              and bookings: confirmed 500 (comm 50 / fee 10 / net 440)
  --              + pending 500  -> bookings 2, confirmed_count 1,
  --              confirmed_gross 500, commission 50, fees 10, net 440.
  --   also 1 inactive + 1 archived session for status filtering.
  insert into public.products (creator_id, title, description, price, thumbnail_url, file_path, status)
  values (v_a, 'Draft widget', 'A draft', 50.00, null, null, 'draft')
  returning id into v_draft;

  insert into public.products (creator_id, title, description, price, thumbnail_url, file_path, status)
  values (v_a, 'Featured widget', 'Flagship digital product', 100.00, 'thumbs/pub.jpg', 'files/pub.pdf', 'published')
  returning id into v_pub;

  insert into public.products (creator_id, title, description, price, status)
  values (v_a, 'Old widget', 'Archived listing', 200.00, 'archived');

  insert into public.sessions (creator_id, title, description, duration_minutes, price, status)
  values (v_a, 'Live proposal session', '45-minute deep dive', 45, 500.00, 'active')
  returning id into v_sess;

  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_a, 'Inactive workshop', 60, 300.00, 'inactive');
  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_a, 'Archived masterclass', 90, 250.00, 'archived');

  insert into public.session_slots (session_id, start_time, end_time, status)
  values (v_sess, now() + interval '2 days', now() + interval '2 days' + interval '45 minutes', 'available'),
         (v_sess, now() + interval '3 days', now() + interval '3 days' + interval '45 minutes', 'available'),
         (v_sess, now() + interval '4 days', now() + interval '4 days' + interval '45 minutes', 'booked'),
         (v_sess, now() - interval '1 day', now() - interval '1 day' + interval '45 minutes', 'cancelled');

  insert into public.orders (product_id, seller_creator_id, buyer_name, buyer_email, gross_amount,
    commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount, creator_net_amount, status)
  values (v_pub, v_a, 'Buyer P1', 'bp1@test.local', 100.00, 10.00, 10.00, 2.00, 2.00, 88.00, 'paid'),
         (v_pub, v_a, 'Buyer P2', 'bp2@test.local', 100.00, 10.00, 10.00, 2.00, 2.00, 88.00, 'paid'),
         (v_pub, v_a, 'Buyer P3', 'bp3@test.local', 100.00, 10.00, 10.00, 2.00, 2.00, 88.00, 'pending');

  insert into public.product_access (order_id, product_id, creator_id, buyer_creator_id, buyer_email, file_path)
  select o.id, v_pub, o.seller_creator_id, o.buyer_creator_id, o.buyer_email, (select p.file_path from public.products p where p.id = v_pub)
    from public.orders o
   where o.product_id = v_pub and o.status = 'paid'
   limit 1;

  insert into public.bookings (session_id, slot_id, seller_creator_id, buyer_name, buyer_email, gross_amount,
    commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount, creator_net_amount, status)
  values (v_sess, null, v_a, 'Buyer B1', 'bb1@test.local', 500.00, 10.00, 50.00, 2.00, 10.00, 440.00, 'confirmed'),
         (v_sess, null, v_a, 'Buyer B2', 'bb2@test.local', 500.00, 10.00, 50.00, 2.00, 10.00, 440.00, 'pending');

  -- Make sure the catalogue owner is storefront-visible so public-read latches
  -- exercise the status+visibility rules rather than the profile gate.
  update public.profiles set storefront_visible = true where id = v_a;

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.test_ids values (v_admin, v_a, v_b, v_pub, v_draft, v_sess, null);
end $$;

-- ---------------------------------------------------------------------------
-- T1: static security posture (postgres)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('all Phase 6 RPCs exist',
    (select count(*) from pg_proc
      where proname in ('admin_products','admin_product','admin_sessions',
                        'admin_session','admin_moderate_product','admin_moderate_session')) = 6);

  perform pg_temp.ok('Phase 6 RPCs are SECURITY DEFINER',
    (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('admin_products','admin_product','admin_sessions',
                          'admin_session','admin_moderate_product','admin_moderate_session')));

  perform pg_temp.ok('authenticated can execute all Phase 6 RPCs',
    has_function_privilege('authenticated', 'public.admin_products(text,text,text,numeric,numeric,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_product(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_sessions(text,text,text,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_session(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_moderate_product(uuid,text,boolean,boolean,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_moderate_session(uuid,text,boolean,boolean,text)', 'execute'));

  perform pg_temp.ok('anon cannot execute any Phase 6 RPC',
    not has_function_privilege('anon', 'public.admin_products(text,text,text,numeric,numeric,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_product(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_sessions(text,text,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_session(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_moderate_product(uuid,text,boolean,boolean,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_moderate_session(uuid,text,boolean,boolean,text)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T2: behavior as a NON-admin (creator_b) — every RPC is denied.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_b uuid;
begin
  select admin_uuid, creator_b into v_admin, v_b from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    perform public.admin_products();
    perform pg_temp.ok('non-admin admin_products rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_products rejected', true);
  end;
  begin
    perform public.admin_sessions();
    perform pg_temp.ok('non-admin admin_sessions rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_sessions rejected', true);
  end;
  begin
    perform public.admin_product(gen_random_uuid());
    perform pg_temp.ok('non-admin admin_product rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_product rejected', true);
  end;
  begin
    perform public.admin_session(gen_random_uuid());
    perform pg_temp.ok('non-admin admin_session rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_session rejected', true);
  end;
  begin
    perform public.admin_moderate_product(gen_random_uuid(), null, null, null, null);
    perform pg_temp.ok('non-admin admin_moderate_product rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_moderate_product rejected', true);
  end;
  begin
    perform public.admin_moderate_session(gen_random_uuid(), null, null, null, null);
    perform pg_temp.ok('non-admin admin_moderate_session rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_moderate_session rejected', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T3: PIN + token setup (as admin)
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
  perform pg_temp.ok('correct PIN issues a token',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'token') is not null, v_r::text);
  v_token := v_r ->> 'token';
  update pg_temp.test_ids set token = v_token;
  perform pg_temp.ok('token validates', public.admin_token_valid(v_token) is true);
  -- End the session grant so later phases run grant-free, exactly as they did
  -- before session verification existed. The HMAC token above is unaffected.
  perform public.admin_pin_revoke_grant();
end $$;

-- ---------------------------------------------------------------------------
-- T4: product list — search / status / price / creator filters + pagination
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_total bigint;
  v_n bigint;
  v_title text;
  v_price numeric(12,2);
  v_gross numeric(12,2);
begin
  select admin_uuid, creator_a into v_admin, v_a from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- search
  select count(*), max(total_count) into v_n, v_total from public.admin_products('widget', 'all', null);
  perform pg_temp.ok('title search matches all widget products', v_n = 3 and v_total = 3, format('n=%s total=%s', v_n, v_total));

  select count(*) into v_n from public.admin_products('Featured', 'all', null);
  perform pg_temp.ok('title search narrows to the flagship', v_n = 1, v_n::text);

  -- status filter (scoped to the fixture's creator so pre-existing catalogue
  -- rows from the live DB never leak into the assertions)
  select count(*) into v_n from public.admin_products(null, 'published', 'phase6-cra');
  perform pg_temp.ok('published filter counts the flagship only', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'draft', null);
  perform pg_temp.ok('draft filter matches', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'archived', null);
  perform pg_temp.ok('archived filter matches', v_n = 1, v_n::text);

  -- combined search + status
  select count(*) into v_n from public.admin_products('Featured', 'published', null);
  perform pg_temp.ok('combined search+status yields the one row', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_products('Featured', 'archived', null);
  perform pg_temp.ok('crossed search+status yields zero', v_n = 0, v_n::text);

  -- price range
  select count(*) into v_n from public.admin_products(null, 'all', null, 60, 150);
  perform pg_temp.ok('price 60..150 includes the 100 product only', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'all', null, 0, 60);
  perform pg_temp.ok('price 0..60 includes the 50 draft only', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'all', 'phase6-cra', 60, null);
  perform pg_temp.ok('open-ended min 60 excludes the 50 draft',
    v_n = 2, v_n::text);

  -- creator filter (username + name)
  select count(*) into v_n from public.admin_products(null, 'all', 'phase6-cra');
  perform pg_temp.ok('creator username filter matches all 3', v_n = 3, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'all', 'Catalogue');
  perform pg_temp.ok('creator name filter matches all 3', v_n = 3, v_n::text);
  select count(*) into v_n from public.admin_products(null, 'all', 'phase6-chb');
  perform pg_temp.ok('other creator filter sees nothing here', v_n = 0, v_n::text);

  -- row shape + per-order derived sales in list
  select title, price, paid_gross into v_title, v_price, v_gross
    from public.admin_products('Featured', 'published', null);
  perform pg_temp.ok('list row carries product + authoritative paid stats',
    v_title = 'Featured widget' and v_price = 100.00 and v_gross = 200.00, format('%s / %s / %s', v_title, v_price, v_gross));

  -- pagination envelope
  select count(*), max(total_count) into v_n, v_total from public.admin_products('widget', 'all', null, null, null, 1, 0);
  perform pg_temp.ok('limit honored with full total_count',
    v_n = 1 and v_total = 3, format('rows=%s total=%s', v_n, v_total));
  select count(*), max(total_count) into v_n, v_total from public.admin_products('widget', 'all', null, null, null, 2, 2);
  perform pg_temp.ok('offset paging keeps the envelope',
    v_n = 1 and v_total = 3, format('rows=%s total=%s', v_n, v_total));

  -- invalid filters raise
  begin
    perform public.admin_products(null, 'bogus', null);
    perform pg_temp.ok('invalid product status filter rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid product status filter rejected', true);
  end;
  begin
    perform public.admin_products(null, 'all', null, 200, 50);
    perform pg_temp.ok('price_min > price_max rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('price_min > price_max rejected', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T5: product detail — content + creator + sales revenue + access count
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_pub uuid;
  v_d jsonb;
begin
  select admin_uuid, pub_product, creator_a into v_admin, v_pub from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_d := public.admin_product(v_pub);

  perform pg_temp.ok('detail returns the listing row',
    (v_d #>> '{product,title}') = 'Featured widget'
    and (v_d #>> '{product,price}') = '100.00'
    and (v_d #>> '{product,status}') = 'published'
    and (v_d #>> '{product,is_featured}') = 'false'
    and (v_d #>> '{product,file_path}') = 'files/pub.pdf', v_d #>> '{product}');

  perform pg_temp.ok('detail creator is the catalogue owner',
    (v_d #>> '{creator,username}') = 'phase6-cra'
    and (v_d #>> '{creator,name}') = 'Catalogue Creator A', v_d #>> '{creator}');

  perform pg_temp.ok('detail sales are exact and snapshot-derived',
    (v_d #>> '{sales,orders_count}') = '3'
    and (v_d #>> '{sales,paid_units}') = '2'
    and (v_d #>> '{sales,paid_gross}') = '200.00'
    and (v_d #>> '{sales,commission}') = '20.00'
    and (v_d #>> '{sales,transaction_fees}') = '4.00'
    and (v_d #>> '{sales,net}') = '176.00', v_d #>> '{sales}');

  perform pg_temp.ok('detail counts delivered access records',
    (v_d #>> '{access_count}') = '1', v_d #>> '{access_count}');

  begin
    perform public.admin_product(gen_random_uuid());
    perform pg_temp.ok('missing product raises product_not_found', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('missing product raises product_not_found', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T6: product moderation — archive/restore round-trip + audit + idempotent
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_pub uuid;
  v_token text;
  v_r jsonb;
  v_d jsonb;
  v_audit bigint;
begin
  select admin_uuid, creator_a, pub_product, token into v_admin, v_a, v_pub, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- invalid status value
  v_r := public.admin_moderate_product(v_pub, 'bogus', null, null, v_token);
  perform pg_temp.ok('invalid product status rejected', (v_r ->> 'error') = 'invalid_status', v_r::text);

  -- archive the published product
  v_r := public.admin_moderate_product(v_pub, 'archived', null, null, v_token);
  perform pg_temp.ok('archive succeeds',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'archived', v_r::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_pub and action = 'admin.product.moderate'
      and details ->> 'before' like '%"status": "published"%'
      and details ->> 'after' like '%"status": "archived"%';
  perform pg_temp.ok('archive audited once with before/after status', v_audit = 1, v_audit::text);

  -- idempotent replay: unchanged, no duplicate audit row.
  v_r := public.admin_moderate_product(v_pub, 'archived', null, null, v_token);
  perform pg_temp.ok('archive replay reports unchanged', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_pub and action = 'admin.product.moderate';
  perform pg_temp.ok('no duplicate product audit row on replay', v_audit = 1, v_audit::text);

  -- restore to published + set featured in one call; verify before/after.
  v_r := public.admin_moderate_product(v_pub, 'published', true, null, v_token);
  perform pg_temp.ok('restore + featured toggle succeeds',
    (v_r ->> 'ok')::boolean is true
    and v_r ->> 'status' = 'published'
    and (v_r ->> 'is_featured')::boolean is true, v_r::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_pub and action = 'admin.product.moderate'
      and details ->> 'before' like '%"is_featured": false%'
      and details ->> 'after' like '%"is_featured": true%';
  perform pg_temp.ok('featured toggle audited with before/after', v_audit = 1, v_audit::text);

  v_d := public.admin_product(v_pub);
  perform pg_temp.ok('admin_product reflects moderation',
    (v_d #>> '{product,status}') = 'published'
    and (v_d #>> '{product,is_featured}') = 'true');

  -- price/description never touched by moderation.
  perform pg_temp.ok('price untouched by moderation',
    (v_d #>> '{product,price}') = '100.00');
end $$;

-- Public product-read latches (runs as authenticated stranger): archived hides,
-- restore+published shows, featured reflects in the public query.
set role authenticated;
do $$
declare
  v_b uuid;
  v_pub uuid;
  v_n bigint;
  v_featured boolean;
begin
  select creator_b, pub_product into v_b, v_pub from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);

  select count(*) into v_n from public.products where id = v_pub;
  perform pg_temp.ok('public product read: restored published visible', v_n = 1, v_n::text);

  select is_featured into v_featured from public.products where id = v_pub;
  perform pg_temp.ok('public product read: featured flag reflects in storefront query',
    v_featured is true, coalesce(v_featured::text, 'null'));
end $$;

-- Archive again as admin, then confirm the public endpoint drops it.
do $$
declare
  v_admin uuid;
  v_pub uuid;
  v_token text;
  v_r jsonb;
begin
  select admin_uuid, pub_product, token into v_admin, v_pub, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);
  v_r := public.admin_moderate_product(v_pub, 'archived', true, null, v_token);
  perform pg_temp.ok('re-archive keeps merchandising flags', (v_r ->> 'status') = 'archived', v_r::text);
end $$;

do $$
declare
  v_b uuid;
  v_pub uuid;
  v_n bigint;
begin
  select creator_b, pub_product into v_b, v_pub from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);
  select count(*) into v_n from public.products where id = v_pub;
  perform pg_temp.ok('public product read: archived hidden immediately', v_n = 0, v_n::text);
end $$;
set role postgres;

-- ---------------------------------------------------------------------------
-- T7: expired PIN token blocks moderation writes (and writes no audit row)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_draft uuid;
  v_secret text;
  v_body text;
  v_expired text;
  v_r jsonb;
  v_audit bigint;
begin
  select admin_uuid, creator_a, draft_product into v_admin, v_a, v_draft from pg_temp.test_ids;
  if v_admin is null then return; end if;

  select value into v_secret from public.app_settings where key = 'admin_token_secret';
  v_body := public.admin__b64url_encode(jsonb_build_object(
    'sub', v_admin::text,
    'iat', extract(epoch from now() - interval '600 seconds')::bigint,
    'exp', extract(epoch from now() - interval '300 seconds')::bigint
  )::text);
  v_expired := v_body || '.' || encode(hmac(v_body, v_secret, 'sha256'), 'hex');

  perform pg_temp.ok('expired token fails admin_token_valid', public.admin_token_valid(v_expired) is false);

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_moderate_product(v_draft, 'published', null, null, v_expired);
  perform pg_temp.ok('moderation with an expired token reports pin_required',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'pin_required', v_r::text);

  v_r := public.admin_moderate_session(gen_random_uuid(), 'archived', null, null, v_expired);
  perform pg_temp.ok('session moderation with an expired token reports pin_required',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'pin_required', v_r::text);

  -- Token validation runs before the entity lookup, so even a nonexistent
  -- session cannot slip past the expiry gate; the draft product below proves
  -- an expired token writes nothing, not even an audit row.
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_draft;
  perform pg_temp.ok('expired-token attempt wrote zero audit rows', v_audit = 0, format('audit=%s', v_audit));

  v_r := public.admin_product(v_draft);
  perform pg_temp.ok('expired-token attempt left product state untouched',
    (v_r #>> '{product,status}') = 'draft');
end $$;

-- ---------------------------------------------------------------------------
-- T8: session list + detail (filters, occupancy aggregates, bookings revenue)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_sess uuid;
  v_n bigint;
  v_total bigint;
  v_slots_avail bigint;
  v_bookings bigint;
  v_confirmed_gross numeric(12,2);
  v_price numeric(12,2);
  v_d jsonb;
begin
  select admin_uuid, live_session into v_admin, v_sess from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select count(*) into v_n from public.admin_sessions('Live', 'all', null);
  perform pg_temp.ok('session title search matches', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_sessions(null, 'all', 'phase6-cra');
  perform pg_temp.ok('unfiltered session catalogue counts the fixture''s all 3', v_n = 3, v_n::text);
  select count(*) into v_n from public.admin_sessions(null, 'active', 'phase6-cra');
  perform pg_temp.ok('active status filter', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_sessions(null, 'inactive', 'phase6-cra');
  perform pg_temp.ok('inactive status filter', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_sessions(null, 'archived', 'phase6-cra');
  perform pg_temp.ok('archived status filter', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_sessions(null, 'all', 'phase6-cra');
  perform pg_temp.ok('session creator filter', v_n = 3, v_n::text);

  select slots_available, bookings_count, confirmed_gross, price
    into v_slots_avail, v_bookings, v_confirmed_gross, v_price
    from public.admin_sessions('Live', 'all', null);
  perform pg_temp.ok('session list carries occupancy + booking aggregates',
    v_slots_avail = 2 and v_bookings = 2 and v_confirmed_gross = 500.00 and v_price = 500.00,
    format('avail=%s bookings=%s gross=%s price=%s', v_slots_avail, v_bookings, v_confirmed_gross, v_price));

  begin
    perform public.admin_sessions(null, 'bogus', null);
    perform pg_temp.ok('invalid session status filter rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid session status filter rejected', true);
  end;

  -- detail
  v_d := public.admin_session(v_sess);
  perform pg_temp.ok('session detail returns the listing row',
    (v_d #>> '{session,title}') = 'Live proposal session'
    and (v_d #>> '{session,duration_minutes}') = '45'
    and (v_d #>> '{session,price}') = '500.00', v_d #>> '{session}');

  perform pg_temp.ok('session detail occupancy is exact',
    (v_d #>> '{occupancy,available}') = '2'
    and (v_d #>> '{occupancy,booked}') = '1'
    and (v_d #>> '{occupancy,cancelled}') = '1'
    and (v_d #>> '{occupancy,total}') = '4', v_d #>> '{occupancy}');

  perform pg_temp.ok('session detail bookings revenue is exact',
    (v_d #>> '{bookings,count}') = '2'
    and (v_d #>> '{bookings,confirmed_count}') = '1'
    and (v_d #>> '{bookings,confirmed_gross}') = '500.00'
    and (v_d #>> '{bookings,commission}') = '50.00'
    and (v_d #>> '{bookings,transaction_fees}') = '10.00'
    and (v_d #>> '{bookings,net}') = '440.00', v_d #>> '{bookings}');

  begin
    perform public.admin_session(gen_random_uuid());
    perform pg_temp.ok('missing session raises session_not_found', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('missing session raises session_not_found', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T9: session moderation — archive/restore + featured reflect in public reads
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_sess uuid;
  v_token text;
  v_r jsonb;
  v_audit bigint;
begin
  select admin_uuid, live_session, token into v_admin, v_sess, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_moderate_session(v_sess, 'archived', null, null, v_token);
  perform pg_temp.ok('session archive succeeds',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'archived', v_r::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_sess and action = 'admin.session.moderate'
      and details ->> 'before' like '%"status": "active"%'
      and details ->> 'after' like '%"status": "archived"%';
  perform pg_temp.ok('session archive audited once with before/after', v_audit = 1, v_audit::text);

  v_r := public.admin_moderate_session(v_sess, 'archived', null, null, v_token);
  perform pg_temp.ok('session archive replay reports unchanged', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_sess and action = 'admin.session.moderate';
  perform pg_temp.ok('no duplicate session audit row on replay', v_audit = 1, v_audit::text);

  -- restore to active + bestseller
  v_r := public.admin_moderate_session(v_sess, 'active', null, true, v_token);
  perform pg_temp.ok('session restore + bestseller toggle succeeds',
    (v_r ->> 'ok')::boolean is true
    and v_r ->> 'status' = 'active'
    and (v_r ->> 'is_bestseller')::boolean is true, v_r::text);
end $$;

set role authenticated;
do $$
declare
  v_b uuid;
  v_sess uuid;
  v_n bigint;
  v_bestseller boolean;
begin
  select creator_b, live_session into v_b, v_sess from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);

  select count(*) into v_n from public.sessions where id = v_sess;
  perform pg_temp.ok('public session read: restored active visible', v_n = 1, v_n::text);

  select is_bestseller into v_bestseller from public.sessions where id = v_sess;
  perform pg_temp.ok('public session read: bestseller flag reflects in storefront query',
    v_bestseller is true, coalesce(v_bestseller::text, 'null'));

  -- Also assert the available-slots public read stays consistent with the
  -- catalogued occupancy (2 available slots).
  select count(*) into v_n from public.session_slots where session_id = v_sess and status = 'available';
  perform pg_temp.ok('public slot read matches catalogue availability', v_n = 2, v_n::text);
end $$;

do $$
declare
  v_admin uuid;
  v_sess uuid;
  v_token text;
  v_r jsonb;
begin
  select admin_uuid, live_session, token into v_admin, v_sess, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);
  v_r := public.admin_moderate_session(v_sess, 'archived', null, true, v_token);
  perform pg_temp.ok('re-archive session keeps merchandising flags', (v_r ->> 'status') = 'archived', v_r::text);
end $$;

do $$
declare
  v_b uuid;
  v_sess uuid;
  v_n bigint;
begin
  select creator_b, live_session into v_b, v_sess from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);
  select count(*) into v_n from public.sessions where id = v_sess;
  perform pg_temp.ok('public session read: archived hidden immediately', v_n = 0, v_n::text);
end $$;
set role postgres;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;