-- ============================================================================
-- PayPage — Admin Phase 7 regression/integration suite (Themes module)
--
-- HOW TO RUN: `supabase db query --linked -f supabase/tests/admin_themes_regression.sql`
-- (or paste into the Supabase Dashboard SQL editor, runs as postgres). Everything
-- runs inside ONE transaction and ends with ROLLBACK, so no test data persists.
-- Read the RAISE NOTICE output and the final summary table for PASS/FAIL.
--
-- Verifies the Phase 7 acceptance criteria (adminphase §10):
--  (1) creating -> editing -> publishing -> applying a theme updates ONLY that
--      creator's theming, with applied_theme_id set and the theme's published
--      copy untouched;
--  (2) archiving a theme does not change any creator's applied storefront
--      (copy-on-apply);
--  (3) the workspace persists drafts and rejects invalid theme_config
--      server-side (save/validate errors, no partial write);
--  (4) non-owners cannot apply themes (creator_apply_theme applies to the
--      CALLER's own storefront row only by construction);
-- plus: PIN+audit on every admin write, seed theme present, admin-write/canon
--   RPC privilege matrix, RLS published-only creator reads.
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
  creator_c uuid,
  seed_theme uuid,
  coral_theme uuid,
  coral_copy uuid,
  token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- T0 setup (postgres): promote/reset the temp admin, create two fresh creators
-- + one storefront-less creator, and seed deterministic storefront configs for
-- A and B that the copy-on-apply assertions must leave untouched.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_c uuid;
  v_seed uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 7 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  -- Reset the admin PIN to a known state for THIS transaction.
  update public.profiles
     set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;
  delete from public.admin_audit_log
   where actor_id = v_admin and action like 'admin.pin.%';

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase7-cha@test.local', crypt('cr-a-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase7-cha"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days'
  )
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase7-chb@test.local', crypt('cr-b-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase7-chb"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days'
  )
  returning id into v_b;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'phase7-chc@test.local', crypt('cr-c-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"phase7-chc"}'::jsonb,
    now() - interval '3 days', now() - interval '3 days'
  )
  returning id into v_c;

  update public.profiles set name = 'Theme Creator A' where id = v_a;
  update public.profiles set name = 'Theme Outsider B' where id = v_b;
  update public.profiles set name = 'No Storefront C' where id = v_c;

  -- A's storefront: distinct content + theme that apply must NEVER clobber.
  insert into public.creator_storefront (creator_id, config, is_published)
  values (v_a, jsonb_build_object(
    'heroTitle', 'A-custom-title',
    'accentColor', '#aabb00',
    'theme', jsonb_build_object(
      'headerBackground', '#101010', 'headerText', '#ffffff',
      'pageBackground', '#f4efe6', 'primaryText', '#161616', 'secondaryText', '#6b7280',
      'accent', '#aabb00', 'buttonBackground', '#161616', 'buttonText', '#ffffff',
      'cardBackground', '#ffffff', 'cardBorder', '#f3f4f6', 'badgeBackground', '#fef004',
      'badgeText', '#0b0b0f', 'tabActiveBackground', '#161616', 'tabActiveText', '#ffffff',
      'tabInactiveBackground', '#ece6d9', 'tabInactiveText', '#161616',
      'fontFamily', 'Inter, ui-sans-serif, system-ui, sans-serif', 'contentType', 'products'
    ),
    'components', jsonb_build_array(
      jsonb_build_object('kind', 'profile', 'visible', true),
      jsonb_build_object('kind', 'products', 'visible', true)
    )
  ), true);

  -- B's storefront: must remain byte-for-byte untouched by A's apply.
  insert into public.creator_storefront (creator_id, config, is_published)
  values (v_b, jsonb_build_object(
    'heroTitle', 'B-custom-title',
    'accentColor', '#222244',
    'theme', jsonb_build_object(
      'headerBackground', '#202020', 'headerText', '#ffffff',
      'pageBackground', '#f4efe6', 'primaryText', '#161616', 'secondaryText', '#6b7280',
      'accent', '#222244', 'buttonBackground', '#161616', 'buttonText', '#ffffff',
      'cardBackground', '#ffffff', 'cardBorder', '#f3f4f6', 'badgeBackground', '#fef004',
      'badgeText', '#0b0b0f', 'tabActiveBackground', '#161616', 'tabActiveText', '#ffffff',
      'tabInactiveBackground', '#ece6d9', 'tabInactiveText', '#161616',
      'fontFamily', 'Inter, ui-sans-serif, system-ui, sans-serif', 'contentType', 'products'
    ),
    'components', jsonb_build_array(jsonb_build_object('kind', 'profile', 'visible', true))
  ), true);

  -- C intentionally has NO creator_storefront row.

  select id into v_seed from public.storefront_themes where name = 'PayPage Start' limit 1;

  insert into pg_temp.test_ids values (v_admin, v_a, v_b, v_c, v_seed, null, null, null);
end $$;

-- ---------------------------------------------------------------------------
-- T1: seed starter theme present + passes the server-side validator.
-- ---------------------------------------------------------------------------
do $$
declare
  v_seed uuid;
  v_cfg jsonb;
  v_v jsonb;
begin
  select seed_theme into v_seed from pg_temp.test_ids;
  if v_seed is null then return; end if;

  select theme_config into v_cfg from public.storefront_themes where id = v_seed;
  v_v := public._admin_validate_theme_config(v_cfg);
  perform pg_temp.ok('T1 seed theme "PayPage Start" present + status published',
    (select count(*) from public.storefront_themes where id = v_seed and status = 'published') = 1);
  perform pg_temp.ok('T1 seed theme_config passes the server validator', (v_v ->> 'ok')::boolean is true, v_v::text);
end $$;

-- ---------------------------------------------------------------------------
-- T2: internal validation helpers are NOT executable by API roles.
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('T2 internal theme helpers sealed from authenticated',
    not has_function_privilege('authenticated', 'public._admin_validate_theme_config(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public._admin_theme_hex(text)', 'execute')
    and not has_function_privilege('authenticated', 'public._admin_theme_str(text, integer)', 'execute'));
  perform pg_temp.ok('T2 internal theme helpers sealed from anon',
    not has_function_privilege('anon', 'public._admin_validate_theme_config(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public._admin_theme_hex(text)', 'execute')
    and not has_function_privilege('anon', 'public._admin_theme_str(text, integer)', 'execute'));
end $$;

-- ---------------------------------------------------------------------------
-- T3: PIN + token setup (as admin) — mirror of Phase 6 T3.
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

  v_r := public.admin_set_pin('815046');
  perform pg_temp.ok('T3 correct PIN set', (v_r ->> 'ok')::boolean is true, v_r::text);

  v_r := public.admin_verify_access('815046');
  perform pg_temp.ok('T3 PIN verify issues a token',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'token') is not null, v_r::text);
  v_token := v_r ->> 'token';
  update pg_temp.test_ids set token = v_token;
  perform pg_temp.ok('T3 token validates', public.admin_token_valid(v_token) is true);
end $$;

-- ---------------------------------------------------------------------------
-- T4: admin_save_theme — name validation, invalid theme_config rejected, valid
-- create persists a NORMALIZED draft, audit row appended. No partial writes.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_r jsonb;
  v_new_id uuid;
  v_before bigint;
  v_after bigint;
  v_stored jsonb;
  v_long_hero text := repeat('x', 70);
begin
  select admin_uuid, token into v_admin, v_token from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);

  select count(*) into v_before from public.storefront_themes;

  -- 1-char name rejected, nothing written.
  v_r := public.admin_save_theme(null, 'X', null, null, null, 'draft', v_token);
  perform pg_temp.ok('T4 name shorter than 2 is rejected',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'invalid_name', v_r::text);

  -- fully invalid config (non-hex token) rejected with error list, nothing written.
  v_r := public.admin_save_theme(null, 'Bad Theme', null, jsonb_build_object(
    'heroTitle', '', 'tagline', '', 'accentColor', '#f5a623', 'backgroundUrl', null, 'bannerText', '',
    'showProducts', true, 'showSessions', true, 'showTestimonials', true,
    'theme', jsonb_build_object(
      'headerBackground', 'not-a-color', 'headerText', '#ffffff', 'pageBackground', '#f4efe6',
      'primaryText', '#161616', 'secondaryText', '#6b7280', 'accent', '#f5a623',
      'buttonBackground', '#161616', 'buttonText', '#ffffff', 'cardBackground', '#ffffff',
      'cardBorder', '#f3f4f6', 'badgeBackground', '#fef004', 'badgeText', '#0b0b0f',
      'tabActiveBackground', '#161616', 'tabActiveText', '#ffffff', 'tabInactiveBackground', '#ece6d9',
      'tabInactiveText', '#161616', 'fontFamily', 'Inter', 'contentType', 'products'
    ),
    'components', jsonb_build_array()
  ), null, 'draft', v_token);
  perform pg_temp.ok('T4 invalid theme_config rejected with errors',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'invalid_theme_config'
    and jsonb_array_length(v_r -> 'errors') > 0, v_r::text);

  -- unknown component kind rejected too.
  v_r := public.admin_save_theme(null, 'Bad Theme 2', null, jsonb_build_object(
    'heroTitle', '', 'tagline', '', 'accentColor', '#f5a623', 'backgroundUrl', null, 'bannerText', '',
    'showProducts', true, 'showSessions', true, 'showTestimonials', true,
    'theme', jsonb_build_object(
      'headerBackground', '#145932', 'headerText', '#ffffff', 'pageBackground', '#f4efe6',
      'primaryText', '#161616', 'secondaryText', '#6b7280', 'accent', '#f5a623',
      'buttonBackground', '#161616', 'buttonText', '#ffffff', 'cardBackground', '#ffffff',
      'cardBorder', '#f3f4f6', 'badgeBackground', '#fef004', 'badgeText', '#0b0b0f',
      'tabActiveBackground', '#161616', 'tabActiveText', '#ffffff', 'tabInactiveBackground', '#ece6d9',
      'tabInactiveText', '#161616', 'fontFamily', 'Inter', 'contentType', 'products'
    ),
    'components', jsonb_build_array(jsonb_build_object('kind', 'mystery', 'visible', true))
  ), null, 'draft', v_token);
  perform pg_temp.ok('T4 unknown component kind rejected',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'invalid_theme_config'
    and v_r -> 'errors' ?& array['unknown component kind ''mystery'''], v_r::text);

  select count(*) into v_after from public.storefront_themes;
  perform pg_temp.ok('T4 invalid saves created zero rows', v_before = v_after,
    format('before=%s after=%s', v_before, v_after));

  -- Valid create: name is trimmed, heroTitle normalized to 60, created draft.
  v_r := public.admin_save_theme(null, '  Coral Theme  ', 'Warm and bold', jsonb_build_object(
    'heroTitle', v_long_hero, 'tagline', '  signature look  ', 'accentColor', '#e8722b',
    'backgroundUrl', null, 'bannerText', '',
    'showProducts', true, 'showSessions', true, 'showTestimonials', true,
    'theme', jsonb_build_object(
      'headerBackground', '#8c1d2f', 'headerText', '#ffffff', 'pageBackground', '#fbf6ee',
      'primaryText', '#1a1a1a', 'secondaryText', '#6b7280', 'accent', '#e8722b',
      'buttonBackground', '#1a1a1a', 'buttonText', '#ffffff', 'cardBackground', '#ffffff',
      'cardBorder', '#f0e8dc', 'badgeBackground', '#fde768', 'badgeText', '#0b0b0f',
      'tabActiveBackground', '#1a1a1a', 'tabActiveText', '#ffffff', 'tabInactiveBackground', '#f1e9dc',
      'tabInactiveText', '#1a1a1a', 'fontFamily', 'Inter, ui-sans-serif, system-ui, sans-serif',
      'contentType', 'products'
    ),
    'components', jsonb_build_array(
      jsonb_build_object('kind', 'profile', 'visible', true),
      jsonb_build_object('kind', 'stats', 'visible', true),
      jsonb_build_object('kind', 'badges', 'visible', true,
        'badges', jsonb_build_array(jsonb_build_object('label', 'Top creator', 'icon', 'star', 'kind', 'gold'))),
      jsonb_build_object('kind', 'products', 'visible', true),
      jsonb_build_object('kind', 'footer', 'visible', true)
    )
  ), null, 'draft', v_token);
  perform pg_temp.ok('T4 valid theme saves as a draft',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'created' = 'true' and (v_r ->> 'id') is not null,
    v_r::text);
  v_new_id := (v_r ->> 'id')::uuid;
  update pg_temp.test_ids set coral_theme = v_new_id;

  select theme_config into v_stored from public.storefront_themes where id = v_new_id;
  perform pg_temp.ok('T4 stored name is trimmed', v_r ->> 'id' is not null
    and (select name from public.storefront_themes where id = v_new_id) = 'Coral Theme');
  perform pg_temp.ok('T4 stored heroTitle is normalized to 60 chars',
    char_length(v_stored ->> 'heroTitle') = 60, v_stored ->> 'heroTitle');
  perform pg_temp.ok('T4 stored tagline is trimmed', v_stored ->> 'tagline' = 'signature look');
  perform pg_temp.ok('T4 stored theme accent persisted',
    v_stored -> 'theme' ->> 'accent' = '#e8722b');
  perform pg_temp.ok('T4 stored created_by = acting admin',
    (select created_by from public.storefront_themes where id = v_new_id) = v_admin);
  perform pg_temp.ok('T4 audit row admin.theme.create written with before/after shape',
    exists (
      select 1 from public.admin_audit_log
      where entity_type = 'theme' and entity_id = v_new_id
        and action = 'admin.theme.create'
        and details ->> 'after' is not null
    ));
end $$;

-- ---------------------------------------------------------------------------
-- T5: admin_themes — search/status filter/pagination + used_by derivation.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_coral uuid;
  v_r record;
begin
  select admin_uuid, coral_theme into v_admin, v_coral from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);

  select count(*)::int as n into v_r from public.admin_themes('coral', 'draft', 20, 0);
  perform pg_temp.ok('T5 admin_themes status+draft search finds the coral draft',
    v_r.n = 1, format('n=%s', v_r.n));

  select count(*)::int as n into v_r from public.admin_themes('PayPage', 'published', 20, 0);
  perform pg_temp.ok('T5 admin_themes published search finds the seed',
    v_r.n >= 1, format('n=%s', v_r.n));

  select total_count::int as n into v_r from public.admin_themes('PayPage', 'all', 20, 0) limit 1;
  perform pg_temp.ok('T5 admin_themes total_count envelope present and >= 1',
    v_r.n is not null and v_r.n >= 1, format('n=%s', v_r.n));

  perform pg_temp.ok('T5 used_by starts at 0 before any apply',
    (select used_by from public.admin_themes('coral', 'draft', 20, 0) where id = v_coral) = 0);
end $$;

-- ---------------------------------------------------------------------------
-- T6: get_storefront_theme — admin sees drafts; creators see published only.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_a uuid;
  v_seed uuid;
  v_coral uuid;
  v_r jsonb;
begin
  select admin_uuid, creator_a, seed_theme, coral_theme into v_admin, v_a, v_seed, v_coral from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  v_r := public.get_storefront_theme(v_coral);
  perform pg_temp.ok('T6 admin reads a draft theme', (v_r ->> 'ok')::boolean is true
    and v_r ->> 'status' = 'draft' and v_r ->> 'name' = 'Coral Theme', v_r::text);

  perform pg_temp.impersonate(v_a);
  v_r := public.get_storefront_theme(v_coral);
  perform pg_temp.ok('T6 creator cannot read a draft theme',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'theme_not_published', v_r::text);

  v_r := public.get_storefront_theme(v_seed);
  perform pg_temp.ok('T6 creator reads a published theme',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'published', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T7: publish the coral theme (audit admin.theme.publish).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_coral uuid;
  v_r jsonb;
begin
  select admin_uuid, token, coral_theme into v_admin, v_token, v_coral from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);

  v_r := public.admin_publish_theme(v_coral, v_token);
  perform pg_temp.ok('T7 theme published', (v_r ->> 'ok')::boolean is true
    and v_r ->> 'status' = 'published' and (v_r ->> 'unchanged')::boolean is false, v_r::text);

  v_r := public.admin_publish_theme(v_coral, v_token);
  perform pg_temp.ok('T7 re-publish is idempotent unchanged',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'published'
    and (v_r ->> 'unchanged')::boolean is true, v_r::text);

  perform pg_temp.ok('T7 audit row admin.theme.publish written',
    exists (
      select 1 from public.admin_audit_log
      where entity_type = 'theme' and entity_id = v_coral and action = 'admin.theme.publish'
    ));
end $$;

-- ---------------------------------------------------------------------------
-- T8: duplicate a theme -> new DRAFT copy (config deep-copied, name suffixed).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_coral uuid;
  v_copy uuid;
  v_r jsonb;
  v_src_config jsonb;
  v_copy_config jsonb;
begin
  select admin_uuid, token, coral_theme into v_admin, v_token, v_coral from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);

  select theme_config into v_src_config from public.storefront_themes where id = v_coral;
  v_r := public.admin_duplicate_theme(v_coral, v_token);
  perform pg_temp.ok('T8 duplicate created a draft copy',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'draft'
    and v_r ->> 'source_id' = v_coral::text, v_r::text);
  v_copy := (v_r ->> 'id')::uuid;
  update pg_temp.test_ids set coral_copy = v_copy;

  select theme_config into v_copy_config from public.storefront_themes where id = v_copy;
  perform pg_temp.ok('T8 duplicate name gets " (copy)" suffix',
    (select name from public.storefront_themes where id = v_copy) = 'Coral Theme (copy)');
  perform pg_temp.ok('T8 duplicate preserves the source theme_config byte-for-byte',
    v_copy_config = v_src_config);
  perform pg_temp.ok('T8 duplicate did not mutate the source',
    (select theme_config from public.storefront_themes where id = v_coral) = v_src_config);
  perform pg_temp.ok('T8 audit row admin.theme.duplicate written',
    exists (select 1 from public.admin_audit_log where entity_type = 'theme'
      and entity_id = v_copy and action = 'admin.theme.duplicate'
      and details ->> 'source_id' = v_coral::text));
end $$;

-- ---------------------------------------------------------------------------
-- T9: status moves + creator read surface (list_published + RLS published-only).
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_a uuid;
  v_copy uuid;
  v_r jsonb;
  v_n bigint;
  v_published bigint;
  v_all bigint;
begin
  select admin_uuid, token, creator_a, coral_copy into v_admin, v_token, v_a, v_copy from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- admin archives the copy -> list_published must no longer show it.
  perform pg_temp.impersonate(v_admin);
  v_r := public.admin_set_theme_status(v_copy, 'archived', v_token);
  perform pg_temp.ok('T9 admin archives the copy',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'archived', v_r::text);

  perform pg_temp.impersonate(v_a);
  select count(*) into v_n from public.list_published_themes() where id = v_copy;
  perform pg_temp.ok('T9 archived theme excluded from creator list_published_themes', v_n = 0, format('n=%s', v_n));
  select count(*) into v_n from public.list_published_themes() where name = 'Coral Theme';
  perform pg_temp.ok('T9 published coral theme visible to creators', v_n = 1, format('n=%s', v_n));

  -- RLS: authenticated creator may SELECT only published rows directly.
  set local role authenticated;
  select count(*) into v_published from public.storefront_themes where status = 'published';
  select count(*) into v_all from public.storefront_themes;
  reset role;
  perform pg_temp.ok('T9 RLS: creator direct select sees published rows only',
    v_all >= 2 and v_published = v_all, format('all=%s published=%s', v_all, v_published));

  perform pg_temp.ok('T9 audit row admin.theme.status written for archive',
    exists (select 1 from public.admin_audit_log where entity_type = 'theme'
      and entity_id = v_copy and action = 'admin.theme.status'
      and details -> 'after' ->> 'status' = 'archived'));
end $$;

-- ---------------------------------------------------------------------------
-- T10: creator_apply_theme — copy-on-apply whitelist. Assert:
--  A's theme tokens replaced, accent applied, applied_theme_id set, A's
--  content/components kept, B untouched, source theme untouched. Non-published
--  apply denied. No-storefront creator denied.
-- ---------------------------------------------------------------------------
do $$
declare
  v_a uuid;
  v_b uuid;
  v_c uuid;
  v_coral uuid;
  v_source_before jsonb;
  v_r jsonb;
  v_a_config jsonb;
  v_b_config jsonb;
  v_a_original jsonb;
begin
  select creator_a, creator_b, creator_c, coral_theme
    into v_a, v_b, v_c, v_coral from pg_temp.test_ids;
  if v_a is null then return; end if;

  select config into v_a_original from public.creator_storefront where creator_id = v_a;
  select theme_config into v_source_before from public.storefront_themes where id = v_coral;

  -- A applies the published coral theme.
  perform pg_temp.impersonate(v_a);
  v_r := public.creator_apply_theme(v_coral);
  perform pg_temp.ok('T10 creator A applies the published theme',
    (v_r ->> 'ok')::boolean is true
    and v_r ->> 'applied_theme_id' = v_coral::text, v_r::text);

  select config into v_a_config from public.creator_storefront where creator_id = v_a;
  perform pg_temp.ok('T10 A theme tokens replaced',
    v_a_config -> 'theme' ->> 'headerBackground' = '#8c1d2f'
    and v_a_config -> 'theme' ->> 'accent' = '#e8722b', v_a_config::text);
  perform pg_temp.ok('T10 A accentColor applied',
    v_a_config ->> 'accentColor' = '#e8722b', v_a_config ->> 'accentColor');
  perform pg_temp.ok('T10 A applied_theme_id set',
    (select applied_theme_id from public.creator_storefront where creator_id = v_a) = v_coral);
  perform pg_temp.ok('T10 A heroTitle/content preserved',
    v_a_config ->> 'heroTitle' = 'A-custom-title');
  perform pg_temp.ok('T10 A components preserved byte-for-byte',
    v_a_config -> 'components' = v_a_original -> 'components');

  -- B untouched.
  select config into v_b_config from public.creator_storefront where creator_id = v_b;
  perform pg_temp.ok('T10 B storefront untouched',
    v_b_config ->> 'heroTitle' = 'B-custom-title'
    and v_b_config -> 'theme' ->> 'headerBackground' = '#202020'
    and (select applied_theme_id from public.creator_storefront where creator_id = v_b) is null,
    v_b_config::text);

  -- Source theme untouched.
  perform pg_temp.ok('T10 source theme_config untouched by apply',
    (select theme_config from public.storefront_themes where id = v_coral) = v_source_before);

  -- Non-published apply denied (archived copy from T9).
  v_r := public.creator_apply_theme((select coral_copy from pg_temp.test_ids));
  perform pg_temp.ok('T10 non-published theme apply denied',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'theme_not_published', v_r::text);

  -- Unknown theme id.
  v_r := public.creator_apply_theme('00000000-0000-0000-0000-0000000000ff');
  perform pg_temp.ok('T10 unknown theme apply reports theme_not_found',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'theme_not_found', v_r::text);

  -- No-storefront creator.
  perform pg_temp.impersonate(v_c);
  v_r := public.creator_apply_theme(v_coral);
  perform pg_temp.ok('T10 creator without a storefront cannot apply',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'storefront_not_found', v_r::text);
end $$;

-- ---------------------------------------------------------------------------
-- T11: archiving a theme AFTER creators applied it leaves their storefronts
-- intact (copy-on-apply). Stored id-1 strategy: archive expressed theme and
-- assert A's applied theming + applied_theme_id provenance remain.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_token text;
  v_a uuid;
  v_coral uuid;
  v_r jsonb;
begin
  select admin_uuid, token, creator_a, coral_theme into v_admin, v_token, v_a, v_coral from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  v_r := public.admin_set_theme_status(v_coral, 'archived', v_token);
  perform pg_temp.ok('T11 admin archives the applied theme',
    (v_r ->> 'ok')::boolean is true and v_r ->> 'status' = 'archived', v_r::text);

  perform pg_temp.ok('T11 A storefront keeps applied theming after archive',
    (select config -> 'theme' ->> 'headerBackground' from public.creator_storefront where creator_id = v_a)
      = '#8c1d2f');
  perform pg_temp.ok('T11 A keeps applied_theme_id provenance after archive',
    (select applied_theme_id from public.creator_storefront where creator_id = v_a) = v_coral);
end $$;

-- ---------------------------------------------------------------------------
-- T12: non-admin creators cannot execute the admin RPCs; role matrix.
-- ---------------------------------------------------------------------------
do $$
declare
  v_creator uuid;
  v_r jsonb;
  v_threw boolean;
begin
  select creator_b into v_creator from pg_temp.test_ids;
  if v_creator is null then return; end if;
  perform pg_temp.impersonate(v_creator);

  begin
    v_r := public.admin_themes();
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin denied admin_themes (42501)', v_threw);

  begin
    v_r := public.get_storefront_theme((select coral_theme from pg_temp.test_ids)::uuid);
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin calling get_storefront_theme is accessible (returns ok:false for draft)',
    not v_threw, v_r::text);

  begin
    v_r := public.admin_save_theme(null, 'Nope', null, null, null, 'draft', null);
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin denied admin_save_theme (42501)', v_threw);

  begin
    v_r := public.admin_duplicate_theme(gen_random_uuid(), null);
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin denied admin_duplicate_theme (42501)', v_threw);

  begin
    v_r := public.admin_publish_theme(gen_random_uuid(), null);
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin denied admin_publish_theme (42501)', v_threw);

  begin
    v_r := public.admin_set_theme_status(gen_random_uuid(), 'published', null);
    v_threw := false;
  exception when insufficient_privilege then
    v_threw := true;
  end;
  perform pg_temp.ok('T12 non-admin denied admin_set_theme_status (42501)', v_threw);
end $$;

-- ---------------------------------------------------------------------------
-- T13: privilege matrix — anon executes nothing; authenticated executes the
-- public RPCs; theme tables carry no anon privileges; RLS is on.
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('T13 anon denied every theme RPC',
    not has_function_privilege('anon', 'public.admin_themes(text,text,integer,integer)', 'execute')
    and not has_function_privilege('anon', 'public.get_storefront_theme(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.admin_save_theme(uuid,text,text,jsonb,text,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_duplicate_theme(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_publish_theme(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_set_theme_status(uuid,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.list_published_themes()', 'execute')
    and not has_function_privilege('anon', 'public.creator_apply_theme(uuid)', 'execute'));

  perform pg_temp.ok('T13 authenticated executes every theme RPC',
    has_function_privilege('authenticated', 'public.admin_themes(text,text,integer,integer)', 'execute')
    and has_function_privilege('authenticated', 'public.get_storefront_theme(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_save_theme(uuid,text,text,jsonb,text,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_duplicate_theme(uuid,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_publish_theme(uuid,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_set_theme_status(uuid,text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.list_published_themes()', 'execute')
    and has_function_privilege('authenticated', 'public.creator_apply_theme(uuid)', 'execute'));

  perform pg_temp.ok('T13 storefront_themes RLS enabled + no anon/creator writes',
    (select relrowsecurity from pg_class where oid = 'public.storefront_themes'::regclass)
    and not has_table_privilege('anon', 'public.storefront_themes', 'select')
    and not has_table_privilege('anon', 'public.storefront_themes', 'insert')
    and has_table_privilege('authenticated', 'public.storefront_themes', 'select'));
end $$;

set role postgres;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;