-- ============================================================================
-- PayPage — Per-entity Page Customizer regression suite (schema + RLS + view)
--
-- HOW TO RUN:
--   node supabase/tests/run-regression.mjs supabase/tests/page_customization_regression.sql
-- (needs SUPABASE_PROJECT_REF and the management token, per the repo convention).
-- Everything runs inside ONE transaction and ends with ROLLBACK, so no test data
-- persists. Read the RAISE NOTICE output, or the runner's
-- `TOTAL <rows>  FAILS <n>` summary, for PASS/FAIL.
--
-- This is a SEPARATE system from creator_storefront. The suite proves:
--  (1) Schema — both tables exist with RLS enabled, the exact owner/admin read
--      policies, and the column set the client/edge function depend on.
--  (2) Grants — `anon` and `authenticated` can never write; only service_role
--      may INSERT/UPDATE (the edge function is the sole write path).
--  (3) Entity guard — a config can only reference an entity that exists AND
--      belongs to owner_id (proven by ATTEMPTED DML).
--  (4) Uniqueness — one config per (owner, entity type, entity id).
--  (5) Public view — only published rows for visible, active creators leak, and
--      only through page_customization_public (the base table stays shut).
--  (6) RLS — an owner reads their own rows; another creator reads none; anon
--      reads nothing from the base table.
--  (7) Storage — the page-assets bucket exists with the size/mime guard and the
--      owner-scoped write policies.
-- ============================================================================

begin;

create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated, anon;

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
  creator_a uuid,
  creator_b uuid,
  product_a uuid,
  session_a uuid
) on commit drop;
grant select on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): two creators (A visible, B visible), A's published product
-- and active session. Ids are resolved as postgres because profiles RLS hides
-- rows from an authenticated session.
-- ---------------------------------------------------------------------------
do $setup$
declare
  v_a uuid;
  v_b uuid;
  v_product uuid;
  v_session uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'page-cust-creator-a@test.local', crypt('pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"pagecusta"}'::jsonb,
    now() - interval '3 days', now() - interval '3 days'
  )
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'page-cust-creator-b@test.local', crypt('pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"pagecustb"}'::jsonb,
    now() - interval '2 days', now() - interval '2 days'
  )
  returning id into v_b;

  update public.profiles
     set role = 'creator', is_suspended = false, storefront_visible = true
   where id in (v_a, v_b);

  insert into public.products (creator_id, title, price, status)
  values (v_a, 'Page Customizer Fixture Product', 499.00, 'published')
  returning id into v_product;

  insert into public.sessions (creator_id, title, duration_minutes, price, status)
  values (v_a, 'Page Customizer Fixture Session', 45, 999.00, 'active')
  returning id into v_session;

  insert into pg_temp.test_ids values (v_a, v_b, v_product, v_session);
end $setup$;

-- ===========================================================================
-- T1: Schema — tables, columns, RLS enabled, policies present
-- ===========================================================================
do $t1$
declare
  v_exists boolean;
  v_cols int;
  v_rls boolean;
  v_policies int;
begin
  select exists(
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'page_customizations'
  ) into v_exists;
  perform pg_temp.ok('page_customizations exists', v_exists);

  select count(*) into v_cols from information_schema.columns
  where table_schema = 'public' and table_name = 'page_customizations'
    and column_name in ('owner_id','entity_type','entity_id','schema_version','draft_config',
                        'published_config','draft_version','published_version','status',
                        'published_at','created_at','updated_at');
  perform pg_temp.ok('page_customizations has the full column set', v_cols = 12, 'cols=' || v_cols);

  select relrowsecurity into v_rls from pg_class
  where oid = 'public.page_customizations'::regclass;
  perform pg_temp.ok('page_customizations has RLS enabled', v_rls);

  select relrowsecurity into v_rls from pg_class
  where oid = 'public.page_customization_versions'::regclass;
  perform pg_temp.ok('page_customization_versions has RLS enabled', v_rls);

  select count(*) into v_policies from pg_policies
  where schemaname = 'public' and tablename = 'page_customizations';
  perform pg_temp.ok('page_customizations has owner + admin read policies only',
    v_policies = 2, 'policies=' || v_policies);

  select count(*) into v_cols from information_schema.columns
  where table_schema = 'public' and table_name = 'page_customization_versions'
    and column_name in ('customization_id','version','config','created_at');
  perform pg_temp.ok('page_customization_versions has the full column set', v_cols = 4, 'cols=' || v_cols);
end $t1$;

-- ===========================================================================
-- T2: Grants — no client DML; service_role owns writes
-- ===========================================================================
do $t2$
begin
  perform pg_temp.ok('anon cannot SELECT page_customizations',
    not has_table_privilege('anon', 'public.page_customizations', 'select'));
  perform pg_temp.ok('authenticated cannot INSERT page_customizations',
    not has_table_privilege('authenticated', 'public.page_customizations', 'insert'));
  perform pg_temp.ok('authenticated cannot UPDATE page_customizations',
    not has_table_privilege('authenticated', 'public.page_customizations', 'update'));
  perform pg_temp.ok('authenticated cannot DELETE page_customizations',
    not has_table_privilege('authenticated', 'public.page_customizations', 'delete'));
  perform pg_temp.ok('authenticated CAN SELECT page_customizations',
    has_table_privilege('authenticated', 'public.page_customizations', 'select'));
  perform pg_temp.ok('service_role can INSERT page_customizations',
    has_table_privilege('service_role', 'public.page_customizations', 'insert'));
  perform pg_temp.ok('authenticated cannot INSERT page_customization_versions',
    not has_table_privilege('authenticated', 'public.page_customization_versions', 'insert'));
end $t2$;

-- ===========================================================================
-- T3: Entity guard + uniqueness (proven by attempted DML)
-- ===========================================================================
do $t3$
declare
  v_a uuid;
  v_b uuid;
  v_product uuid;
  v_session uuid;
begin
  select creator_a, creator_b, product_a, session_a into v_a, v_b, v_product, v_session
  from pg_temp.test_ids;

  -- Valid: A's own product.
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id, draft_config)
    values (v_a, 'product', v_product, '{"schemaVersion":1}'::jsonb);
    perform pg_temp.ok('a valid own-entity config inserts', true);
  exception when others then
    perform pg_temp.ok('a valid own-entity config inserts', false, sqlerrm);
  end;

  -- Invalid: B claims A's product.
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_b, 'product', v_product);
    perform pg_temp.ok('a config for someone else''s entity is refused', false, 'insert succeeded');
  exception when others then
    perform pg_temp.ok('a config for someone else''s entity is refused', true, sqlerrm);
  end;

  -- Invalid: entity does not exist.
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_a, 'session', gen_random_uuid());
    perform pg_temp.ok('a config for a non-existent entity is refused', false, 'insert succeeded');
  exception when others then
    perform pg_temp.ok('a config for a non-existent entity is refused', true, sqlerrm);
  end;

  -- Invalid: unknown entity type.
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_a, 'widget', v_product);
    perform pg_temp.ok('an unknown entity_type is refused', false, 'insert succeeded');
  exception when others then
    perform pg_temp.ok('an unknown entity_type is refused', true, sqlerrm);
  end;

  -- Unique: one config per (owner, type, id).
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_a, 'product', v_product);
    perform pg_temp.ok('a duplicate (owner, entity) config is refused', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('a duplicate (owner, entity) config is refused', true);
  end;

  -- A's own session is accepted too.
  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_a, 'session', v_session);
    perform pg_temp.ok('a session config inserts for its owner', true);
  exception when others then
    perform pg_temp.ok('a session config inserts for its owner', false, sqlerrm);
  end;
end $t3$;

-- ===========================================================================
-- T4: Public view — published-only, visible + active creator
-- ===========================================================================
do $t4$
declare
  v_a uuid;
  v_product uuid;
  v_session uuid;
begin
  select creator_a, product_a, session_a into v_a, v_product, v_session from pg_temp.test_ids;

  -- A published snapshot for A's product; the session row stays draft with a
  -- (normally impossible) published_config to prove the view gates on status.
  update public.page_customizations
     set draft_config = '{"schemaVersion":1,"sections":[]}'::jsonb,
         published_config = '{"schemaVersion":1,"sections":[]}'::jsonb,
         draft_version = 1, published_version = 1,
         status = 'published', published_at = now()
   where owner_id = v_a and entity_type = 'product' and entity_id = v_product;

  update public.page_customizations
     set draft_config = null,
         published_config = '{"schemaVersion":1,"leak":true}'::jsonb
   where owner_id = v_a and entity_type = 'session' and entity_id = v_session;

  -- Hide A from the storefront, then restore: the view must follow.
  update public.profiles set storefront_visible = false where id = v_a;
  perform pg_temp.ok('a hidden creator''s published config is not exposed',
    (select count(*) from public.page_customization_public where entity_id = v_product) = 0);
  update public.profiles set storefront_visible = true where id = v_a;

  perform pg_temp.ok('a published config is exposed to the public view',
    (select count(*) from public.page_customization_public where entity_id = v_product) = 1);
  perform pg_temp.ok('a draft row''s config is never exposed by the view',
    (select count(*) from public.page_customization_public where entity_id = v_session) = 0);

  -- Suspended creator is excluded as well.
  update public.profiles set is_suspended = true where id = v_a;
  perform pg_temp.ok('a suspended creator''s published config is not exposed',
    (select count(*) from public.page_customization_public where entity_id = v_product) = 0);
  update public.profiles set is_suspended = false where id = v_a;
end $t4$;

-- ===========================================================================
-- T5: RLS — anon shut out; owner reads own; peers read nothing
-- ===========================================================================
set role anon;
do $t5a$
begin
  begin
    perform count(*) from public.page_customizations;
    perform pg_temp.ok('anon cannot read page_customizations', false, 'select succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('anon cannot read page_customizations', true);
  end;

  -- But anon DOES see published configs through the view.
  perform pg_temp.ok('anon can read the public customization view',
    (select count(*) from public.page_customization_public) >= 1);
end $t5a$;
reset role;

set role authenticated;
do $t5b$
declare
  v_a uuid;
  v_b uuid;
  v_product uuid;
  v_seen int;
begin
  select creator_a, creator_b, product_a into v_a, v_b, v_product from pg_temp.test_ids;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select count(*) into v_seen from public.page_customizations where entity_id = v_product;
  perform pg_temp.ok('creator A reads their own config', v_seen = 1, 'seen=' || v_seen);

  perform pg_temp.impersonate(v_b);
  select count(*) into v_seen from public.page_customizations where entity_id = v_product;
  perform pg_temp.ok('creator B cannot read creator A''s config', v_seen = 0, 'seen=' || v_seen);

  begin
    insert into public.page_customizations (owner_id, entity_type, entity_id)
    values (v_b, 'session', gen_random_uuid());
    perform pg_temp.ok('authenticated cannot INSERT page_customizations', false, 'insert succeeded');
  exception when others then
    perform pg_temp.ok('authenticated cannot INSERT page_customizations', true, sqlerrm);
  end;

  begin
    update public.page_customizations set status = 'draft' where entity_id = v_product;
    perform pg_temp.ok('authenticated cannot UPDATE page_customizations', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('authenticated cannot UPDATE page_customizations', true, sqlerrm);
  end;
end $t5b$;
reset role;

-- ===========================================================================
-- T6: Storage — page-assets bucket + owner-scoped write policies
-- ===========================================================================
do $t6$
declare
  v_public boolean;
  v_limit bigint;
  v_mimes text[];
  v_policies int;
begin
  select public, file_size_limit, allowed_mime_types into v_public, v_limit, v_mimes
  from storage.buckets where id = 'page-assets';
  perform pg_temp.ok('page-assets bucket exists and is public', v_public is true);
  perform pg_temp.ok('page-assets enforces the 5 MB cap', v_limit = 5242880, 'limit=' || v_limit);
  perform pg_temp.ok('page-assets restricts to image mime types',
    v_mimes @> array['image/png','image/jpeg','image/webp']::text[], array_to_string(v_mimes, ','));

  select count(*) into v_policies from pg_policies
  where schemaname = 'storage' and tablename = 'objects' and policyname like 'page_assets_%';
  perform pg_temp.ok('page-assets has read + owner insert/update/delete policies',
    v_policies = 4, 'policies=' || v_policies);
end $t6$;

-- ===========================================================================
-- Summary
-- ===========================================================================
select n, ok, detail from pg_temp.t_results order by n;

rollback;
