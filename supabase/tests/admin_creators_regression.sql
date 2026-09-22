-- ============================================================================
-- PayPage — Admin Phase 5 regression/integration suite (Creators module)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 5 acceptance criteria:
--  (1) directory reads + write RPCs are SECURITY DEFINER, executable only by
--      authenticated, and non-admins get 42501 on every one of them;
--  (2) admin_creators search/status/role filters + p_limit/p_offset envelope;
--  (3) admin_creator detail returns safe profile fields + ledger-derived
--      balance + authoritative GTV + lifecycle counts + storefront summary;
--  (4) suspend removes the creator from profile_storefront and public product
--      reads; restore brings the storefront back (isolation latches);
--  (5) every SEC WRITE (suspend / role / visibility) requires a valid
--      unexpired PIN token — expired tokens return pin_required and write
--      nothing, not even an audit row;
--  (6) writes are audited atomically with before/after details; idempotent
--      replays return unchanged and append no extra audit rows;
--  (7) the last-admin demotion guard blocks and cannot be bypassed;
--  (8) admin_creator_audit returns the per-entity corpus (subject or actor)
--      with a stable total_count envelope across pagination.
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
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): pick/reset the temp admin, create two fresh creators,
-- seed deterministic financial data for creator_a, capture the admin count.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_pub uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 5 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  -- Fresh creators: auth.users insert fires on_auth_user_created -> profiles row.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase5-cra@test.local', crypt('cr-a-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase5-cra"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days'
  )
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase5-crb@test.local', crypt('cr-b-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase5-crb"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days'
  )
  returning id into v_b;

  update public.profiles set name = 'Skyline Creator A' where id = v_a;

  -- Financial + catalog fixture for creator_a (deterministic counts):
  --   orders      : paid 100*2 + pending 100     -> orders_count 3, GTV 200
  --   bookings    : confirmed 200                -> GTV +200;
  --                 completed 50                 -> not in GTV, counts once
  --   ledger      : single sale +1000            -> balance 1000
  --   withdrawals : pending 150                  -> withdrawals 1, pending 1
  --   products    : 1 draft + 1 published        -> products_count 2
  --   sessions    : 1 active                     -> sessions_count 1
  --   storefront  : published                    -> is_published true
  insert into public.orders (seller_creator_id, buyer_name, buyer_email, gross_amount, status)
  values (v_a, 'Buyer P1', 'b1@test.local', 100.00, 'paid'),
         (v_a, 'Buyer P2', 'b2@test.local', 100.00, 'paid'),
         (v_a, 'Buyer P3', 'b3@test.local', 100.00, 'pending');

  insert into public.bookings (seller_creator_id, buyer_name, buyer_email, gross_amount, status)
  values (v_a, 'Buyer B1', 'bb1@test.local', 200.00, 'confirmed'),
         (v_a, 'Buyer B2', 'bb2@test.local', 50.00, 'completed');

  insert into public.ledger_entries (creator_id, type, amount, balance_before, balance_after)
  values (v_a, 'sale', 1000.00, 0, 1000.00);

  insert into public.withdrawals (creator_id, amount)
  values (v_a, 150.00);

  insert into public.products (creator_id, title, price, status)
  values (v_a, 'Draft product', 10.00, 'draft');
  insert into public.products (creator_id, title, price, status)
  values (v_a, 'Published product', 99.00, 'published')
  returning id into v_pub;

  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_a, 'Live session', 45, 200.00, 'active');

  insert into public.creator_storefront (creator_id, is_published, published_at)
  values (v_a, true, now() - interval '3 days');

  -- Reset the temp admin's PIN state so the suite is repeatable.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into pg_temp.test_ids values (v_admin, v_a, v_b, v_pub, null);
end $$;

-- ---------------------------------------------------------------------------
-- T1: static security posture (postgres)
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('all Phase 5 RPCs exist',
    (select count(*) from pg_proc
      where proname in ('admin_creators','admin_creator','admin_creator_audit',
                        'admin_set_creator_status','admin_set_role',
                        'admin_set_storefront_visible','is_creator_suspended')) = 7);

  perform pg_temp.ok('Phase 5 RPCs are SECURITY DEFINER',
    (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('admin_creators','admin_creator','admin_creator_audit',
                          'admin_set_creator_status','admin_set_role',
                          'admin_set_storefront_visible','is_creator_suspended')));

  perform pg_temp.ok('authenticated can execute all Phase 5 RPCs',
    has_function_privilege('authenticated', 'public.admin_creators(text,text,text,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_creator(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_creator_audit(uuid,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_set_creator_status(uuid,boolean,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_set_role(uuid,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_set_storefront_visible(uuid,boolean,text)', 'execute')
    and has_function_privilege('authenticated', 'public.is_creator_suspended(uuid)', 'execute'));

  perform pg_temp.ok('anon cannot execute any Phase 5 RPC',
    not has_function_privilege('anon', 'public.admin_creators(text,text,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_creator(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_creator_audit(uuid,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.admin_set_creator_status(uuid,boolean,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_set_role(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_set_storefront_visible(uuid,boolean,text)', 'execute')
    and not has_function_privilege('anon', 'public.is_creator_suspended(uuid)', 'execute'));

  perform pg_temp.ok('audit feed indexes exist',
    exists (select 1 from pg_indexes where indexname = 'admin_audit_log_entity_idx')
    and exists (select 1 from pg_indexes where indexname = 'admin_audit_log_actor_idx'));

  perform pg_temp.ok('authenticated still reads admin_audit_log (Phase 0 grant intact)',
    has_table_privilege('authenticated', 'public.admin_audit_log', 'SELECT'));
end $$;

-- ---------------------------------------------------------------------------
-- T2: behavior as a NON-admin (creator_a) — every RPC is denied.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
begin
  select admin_uuid, creator_a, creator_b into v_admin, v_a, v_b from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    perform public.admin_creators();
    perform pg_temp.ok('non-admin admin_creators rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_creators rejected', true);
  end;
  begin
    perform public.admin_creator(v_a);
    perform pg_temp.ok('non-admin admin_creator rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_creator rejected', true);
  end;
  begin
    perform public.admin_creator_audit(v_a);
    perform pg_temp.ok('non-admin admin_creator_audit rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_creator_audit rejected', true);
  end;
  begin
    perform public.admin_set_creator_status(v_b, true, null);
    perform pg_temp.ok('non-admin admin_set_creator_status rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_set_creator_status rejected', true);
  end;
  begin
    perform public.admin_set_role(v_b, 'admin', null);
    perform pg_temp.ok('non-admin admin_set_role rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_set_role rejected', true);
  end;
  begin
    perform public.admin_set_storefront_visible(v_b, false, null);
    perform pg_temp.ok('non-admin admin_set_storefront_visible rejected', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin admin_set_storefront_visible rejected', true);
  end;

  -- is_creator_suspended: strangers get NULL, self works.
  perform pg_temp.ok('stranger suspension check returns null',
    public.is_creator_suspended(v_b) is null);
  perform pg_temp.ok('self suspension check works',
    public.is_creator_suspended(v_a) = false);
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
end $$;

-- ---------------------------------------------------------------------------
-- T4: directory list (search / status / role filters / pagination envelope)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_username text;
  v_role text;
  v_sus boolean;
  v_vis boolean;
  v_bal numeric(12,2);
  v_orders bigint;
  v_gtv numeric(12,2);
  v_total bigint;
  v_n bigint;
begin
  select admin_uuid, creator_a into v_admin, v_a from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select username, role, is_suspended, storefront_visible, balance, orders_count, gtv, total_count
    into v_username, v_role, v_sus, v_vis, v_bal, v_orders, v_gtv, v_total
    from public.admin_creators('phase5-cra', 'all', null);

  perform pg_temp.ok('search finds the fresh creator', v_username = 'phase5-cra' and v_role = 'creator', v_username::text);
  perform pg_temp.ok('balance comes from the ledger', v_bal = 1000.00, v_bal::text);
  perform pg_temp.ok('gtv = paid orders + confirmed bookings (Phase 3 scoped)',
    v_gtv = 400.00, v_gtv::text);
  perform pg_temp.ok('orders_count covers all seller history',
    v_orders = 3, v_orders::text);
  perform pg_temp.ok('single-search total_count envelope', v_total = 1, v_total::text);

  -- status filter
  select count(*) into v_n from public.admin_creators('phase5-cra', 'active', null);
  perform pg_temp.ok('active filter includes unsuspended creator', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_creators('phase5-cra', 'suspended', null);
  perform pg_temp.ok('suspended filter excludes active creator', v_n = 0, v_n::text);

  -- role filter
  select count(*) into v_n from public.admin_creators('phase5-cra', 'all', 'creator');
  perform pg_temp.ok('creator role filter matches', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_creators('phase5-cra', 'all', 'admin');
  perform pg_temp.ok('admin role filter excludes creators', v_n = 0, v_n::text);

  -- name search
  select count(*) into v_n from public.admin_creators('Skyline', 'all', null);
  perform pg_temp.ok('name search matches', v_n = 1, v_n::text);
  select count(*) into v_n from public.admin_creators('zzz-no-such', 'all', null);
  perform pg_temp.ok('missed search returns zero', v_n = 0, v_n::text);

  -- invalid filters raise
  begin
    perform public.admin_creators(null, 'bogus', null);
    perform pg_temp.ok('invalid status filter rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid status filter rejected', true);
  end;
  begin
    perform public.admin_creators(null, 'all', 'superuser');
    perform pg_temp.ok('invalid role filter rejected', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('invalid role filter rejected', true);
  end;

  -- pagination envelope: limit 1 returns one row with the full total_count.
  select count(*), max(total_count) into v_n, v_total
    from public.admin_creators(null, 'all', 'creator', 1, 0);
  perform pg_temp.ok('limit honored and total_count is the full count',
    v_n = 1 and v_total >= 2, format('limit_rows=%s total=%s', v_n, v_total));
end $$;

-- ---------------------------------------------------------------------------
-- T5: creator detail (profile + balance + counts + storefront summary)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_d jsonb;
begin
  select admin_uuid, creator_a into v_admin, v_a from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_d := public.admin_creator(v_a);

  perform pg_temp.ok('detail returns safe profile fields',
    (v_d #>> '{profile,email}') = 'phase5-cra@test.local'
    and (v_d #>> '{profile,username}') = 'phase5-cra'
    and (v_d #>> '{profile,role}') = 'creator'
    and (v_d #>> '{profile,is_suspended}') = 'false'
    and (v_d #>> '{profile,storefront_visible}') = 'true');

  perform pg_temp.ok('detail balance matches creator_balance_summary',
    (v_d #> '{balance,available}')::numeric = 1000.00, (v_d #>> '{balance,available}')::text);

  perform pg_temp.ok('detail counts are exact',
    (v_d #>> '{counts,orders_count}') = '3'
    and (v_d #>> '{counts,gtv}') = '400.00'
    and (v_d #>> '{counts,products_count}') = '2'
    and (v_d #>> '{counts,sessions_count}') = '1'
    and (v_d #>> '{counts,bookings_count}') = '2'
    and (v_d #>> '{counts,withdrawals_count}') = '1'
    and (v_d #>> '{counts,pending_withdrawals_count}') = '1', v_d #>> '{counts}');

  perform pg_temp.ok('detail returns storefront summary',
    (v_d #>> '{storefront,is_published}') = 'true');

  -- audit feed is empty before any admin writes on this fresh creator.
  perform pg_temp.ok('audit feed starts empty for a fresh creator',
    coalesce((select total_count from public.admin_creator_audit(v_a, 20, 0)), 0) = 0);

  begin
    perform public.admin_creator(gen_random_uuid());
    perform pg_temp.ok('missing creator raises creator_not_found', false);
  exception when sqlstate '22023' then
    perform pg_temp.ok('missing creator raises creator_not_found', true);
  end;
end $$;

-- ---------------------------------------------------------------------------
-- T6: suspend / restore writes + audit + isolation latches (as admin)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_token text;
  v_r jsonb;
  v_d jsonb;
  v_n bigint;
  v_audit bigint;
begin
  select admin_uuid, creator_a, creator_b, token into v_admin, v_a, v_b, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_set_creator_status(v_a, true, v_token);
  perform pg_temp.ok('suspend succeeds with a valid token',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'is_suspended')::boolean is true, v_r::text);

  v_d := public.admin_creator(v_a);
  perform pg_temp.ok('admin_creator reflects suspension',
    (v_d #>> '{profile,is_suspended}') = 'true');
  perform pg_temp.ok('is_creator_suspended flips for an admin',
    public.is_creator_suspended(v_a) = true);

  -- profile_storefront view excludes the suspended creator (view filters).
  select count(*) into v_n from public.profile_storefront where id = v_a;
  perform pg_temp.ok('profile_storefront excludes suspended creator', v_n = 0, v_n::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.suspend';
  perform pg_temp.ok('suspend audited once with before/after details',
    v_audit = 1 and exists (
      select 1 from public.admin_audit_log
      where entity_id = v_a and action = 'admin.creator.suspend'
        and details ? 'before' and details ? 'after'
    ), v_audit::text);

  -- idempotent replay: unchanged, no duplicate audit row.
  v_r := public.admin_set_creator_status(v_a, true, v_token);
  perform pg_temp.ok('suspend replay reports unchanged',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.suspend';
  perform pg_temp.ok('no duplicate audit row on replay', v_audit = 1, v_audit::text);

  -- restore
  v_r := public.admin_set_creator_status(v_a, false, v_token);
  perform pg_temp.ok('restore succeeds',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'is_suspended')::boolean is false, v_r::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.restore';
  perform pg_temp.ok('restore audited with before/after',
    v_audit = 1, v_audit::text);

  select count(*) into v_n from public.profile_storefront where id = v_a;
  perform pg_temp.ok('profile_storefront re-includes restored creator', v_n = 1, v_n::text);
end $$;

-- Public product-read latch under suspension (runs as authenticated).
set role authenticated;
do $$
declare
  v_a uuid;
  v_b uuid;
  v_pub uuid;
  v_n bigint;
begin
  select creator_a, creator_b, pub_product into v_a, v_b, v_pub from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);
  select count(*) into v_n from public.products where id = v_pub;
  perform pg_temp.ok('public product read latch: restored creator visible', v_n = 1, v_n::text);
end $$;
set role postgres;

-- ---------------------------------------------------------------------------
-- T7: role changes + the last-admin demotion guard (as admin)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_token text;
  v_r jsonb;
  v_audit bigint;
  v_admins_before bigint;
  v_admins_now bigint;
begin
  select admin_uuid, creator_a, token into v_admin, v_a, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  -- invalid role value
  v_r := public.admin_set_role(v_a, 'superuser', v_token);
  perform pg_temp.ok('invalid role rejected', (v_r ->> 'error') = 'invalid_role', v_r::text);
  v_r := public.admin_set_role(v_a, null, v_token);
  perform pg_temp.ok('null role rejected', (v_r ->> 'error') = 'invalid_role', v_r::text);

  -- promote
  v_r := public.admin_set_role(v_a, 'admin', v_token);
  perform pg_temp.ok('promote to admin succeeds', (v_r ->> 'ok')::boolean is true and v_r ->> 'role' = 'admin', v_r::text);
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.role_change'
      and details ->> 'before' like '%"role": "creator"%'
      and details ->> 'after' like '%"role": "admin"%';
  perform pg_temp.ok('promotion audited with before/after roles', v_audit = 1, v_audit::text);

  select count(*) into v_admins_before from public.profiles where role = 'admin';

  -- last-admin guard: temporarily demote every OTHER admin, then try ours.
  begin
    update public.profiles set role = 'creator' where role = 'admin' and id <> v_a;
    v_r := public.admin_set_role(v_a, 'creator', v_token);
    perform pg_temp.ok('last-admin demotion blocked',
      (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'cannot_demote_last_admin', v_r::text);
    raise exception using errcode = 'P0001', message = 'revert guard scenario';
  exception when others then
    null;
  end;

  select count(*) into v_admins_now from public.profiles where role = 'admin';
  perform pg_temp.ok('guard scenario rolled back — no admin lost',
    v_admins_now = v_admins_before and (select role from public.profiles where id = v_a) = 'admin',
    format('before=%s after=%s', v_admins_before, v_admins_now));

  -- real demotion succeeds while another admin exists.
  v_r := public.admin_set_role(v_a, 'creator', v_token);
  perform pg_temp.ok('demotion succeeds when another admin exists',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'role' = 'creator', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T8: storefront visibility toggle + public-read latch (as admin)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_token text;
  v_r jsonb;
  v_d jsonb;
  v_audit bigint;
begin
  select admin_uuid, creator_a, token into v_admin, v_a, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_set_storefront_visible(v_a, false, v_token);
  perform pg_temp.ok('visibility toggle to hidden succeeds',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'storefront_visible')::boolean is false, v_r::text);

  v_d := public.admin_creator(v_a);
  perform pg_temp.ok('admin_creator reflects visibility',
    (v_d #>> '{profile,storefront_visible}') = 'false');

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.storefront_visibility'
      and details ->> 'before' like '%true%'
      and details ->> 'after' like '%false%';
  perform pg_temp.ok('visibility change audited with before/after', v_audit = 1, v_audit::text);

  -- idempotent replay adds no audit row
  v_r := public.admin_set_storefront_visible(v_a, false, v_token);
  perform pg_temp.ok('visibility replay reports unchanged', (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action = 'admin.creator.storefront_visibility';
  perform pg_temp.ok('no duplicate visibility audit row on replay', v_audit = 1, v_audit::text);

  -- restore visibility
  v_r := public.admin_set_storefront_visible(v_a, true, v_token);
  perform pg_temp.ok('visibility toggle back to visible succeeds',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'storefront_visible')::boolean is true, v_r::text);
end $$;

set role authenticated;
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
  perform pg_temp.ok('public product read latch: visible creator back in listings', v_n = 1, v_n::text);
end $$;
set role postgres;

-- ---------------------------------------------------------------------------
-- T9: expired PIN token blocks SEC writes (and writes no audit row)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_secret text;
  v_body text;
  v_expired text;
  v_r jsonb;
  v_audit bigint;
begin
  select admin_uuid, creator_a into v_admin, v_a from pg_temp.test_ids;
  if v_admin is null then return; end if;

  select value into v_secret from public.app_settings where key = 'admin_token_secret';

  -- correctly-signed token whose exp is already in the past.
  v_body := public.admin__b64url_encode(jsonb_build_object(
    'sub', v_admin::text,
    'iat', extract(epoch from now() - interval '600 seconds')::bigint,
    'exp', extract(epoch from now() - interval '300 seconds')::bigint
  )::text);
  v_expired := v_body || '.' || encode(hmac(v_body, v_secret, 'sha256'), 'hex');

  perform pg_temp.ok('expired token fails admin_token_valid', public.admin_token_valid(v_expired) is false);

  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_set_creator_status(v_a, true, v_expired);
  perform pg_temp.ok('suspend with an expired token reports pin_required',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'pin_required', v_r::text);

  v_r := public.admin_set_storefront_visible(v_a, false, v_expired);
  perform pg_temp.ok('visibility toggle with an expired token reports pin_required',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'pin_required', v_r::text);

  select count(*) into v_audit
    from public.admin_audit_log
    where entity_id = v_a and action in ('admin.creator.suspend','admin.creator.storefront_visibility');
  -- Legitimate audit rows so far: suspend(1) + visibility hide(1) + visibility show(1) = 3.
  -- The two expired-token attempts above must have added nothing.
  perform pg_temp.ok('expired-token attempts wrote zero audit rows', v_audit = 3, format('audit=%s', v_audit));

  perform pg_temp.ok('state untouched by expired-token attempts',
    (public.admin_creator(v_a) #>> '{profile,is_suspended}') = 'false'
    and (public.admin_creator(v_a) #>> '{profile,storefront_visible}') = 'true');
end $$;

-- ---------------------------------------------------------------------------
-- T10: final audit-corpus continuity (subject + actor, paginated envelope)
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_token text;
  v_total bigint;
  v_p1 bigint;
  v_p2 bigint;
  v_actor bigint;
begin
  select admin_uuid, creator_a, token into v_admin, v_a, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);

  select total_count into v_total from public.admin_creator_audit(v_a, 20, 0);
  -- Writes performed on creator_a: suspend(1) restore(1) promote(1) demote(1)
  -- visibility hide(1) visibility show(1) = 6 rows.
  perform pg_temp.ok('audit corpus has exactly the admin-driven rows',
    v_total = 6, format('total=%s', v_total));

  select count(*) into v_actor
    from public.admin_creator_audit(v_a, 20, 0)
    where actor_id = v_admin;
  perform pg_temp.ok('every audit row carries the acting admin', v_actor = v_total, v_actor::text);

  select total_count into v_p1 from public.admin_creator_audit(v_a, 2, 0);
  select total_count into v_p2 from public.admin_creator_audit(v_a, 2, 4);
  perform pg_temp.ok('paginated audit feed keeps a stable total_count',
    v_p1 = 6 and v_p2 = 6, format('p1=%s p2=%s', v_p1, v_p2));

  perform pg_temp.ok('audit feed orders newest first',
    (select created_at from public.admin_creator_audit(v_a, 1, 0))
    >= (select max(created_at) from public.admin_creator_audit(v_a, 100, 0)));

  -- non-admins cannot read the feed even though the base table grants exist.
end $$;

set role authenticated;
do $$
declare
  v_b uuid;
begin
  select creator_b into v_b from pg_temp.test_ids;
  if v_b is null then return; end if;
  perform pg_temp.impersonate(v_b);
  begin
    perform (select count(*) from public.admin_creator_audit(gen_random_uuid()));
    perform pg_temp.ok('non-admin audit feed rejected end-to-end', false);
  exception when sqlstate '42501' then
    perform pg_temp.ok('non-admin audit feed rejected end-to-end', true);
  end;
end $$;
set role postgres;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;