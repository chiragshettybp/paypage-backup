-- ============================================================================
-- Phase 15 — Security & audit hardening (docs/adminphase.md §18, architecture
-- §18.12, adminfeatures §14.4). Closes residual R4 (audit viewer surface) and
-- runs the §21 grant/RLS/storage verification pass.
--
--  1. `admin_audit(...)` formalized as the global Audit Log viewer (overload of
--     the Phase 0 writer helper `admin_audit(text,text,uuid,jsonb)`): filters
--     by action / actor / entity type / entity id / date range, plus free-text
--     search, paginated 100-cap with `total_count` envelope (like every other
--     admin list RPC).
--  2. `admin_audit_export(p_from, p_to, p_pin_token)`: SEC WRITE export of
--     CSV-safe rows (details flattened to text) gated by a valid PIN token and
--     bounded to a running 365-day window.
--  3. Verification pass (REVOKE audit) + storage policy final pass; results
--     documented in the block comments below.
--
-- REVIEW DIFF (verified against the live schema on 2026-09-24):
--   * storefront_themes carried direct `authenticated` INSERT/UPDATE/DELETE
--     grants (Phase 7) while every write path is a SECURITY DEFINER RPC
--     (admin_save_theme / admin_duplicate_theme / admin_publish_theme /
--     admin_set_theme_status / creator_apply_theme). Direct DML is now revoked
--     from `authenticated` (SELECT kept for reads); `service_role` unchanged.
--   * admin_audit_log / reconciliation_findings were already SELECT-only for
--     `authenticated` with no insert/update/delete grants or policies — the
--     re-RUN below re-asserts that idempotently (no diff).
--   * Function-grant audit: every admin% function granted to `authenticated`
--     must carry an internal `is_admin()` guard (or `admin_token_valid()` for
--     PIN helpers). The DO block revokes any that lack both; the run found none
--     besides the intended helpers (which revoke no-op).
--   * Storage final pass: avatars / product-thumbnails / storefront-images are
--     public-read; product-files is private with an admin-only SELECT policy.
--     Policies re-created idempotently (no diff from Phase 0/1/4 definitions).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Global Audit Log viewer (formalized Phase 15 surface)
-- ----------------------------------------------------------------------------
create or replace function public.admin_audit(
  p_action text,
  p_actor text,
  p_entity_type text,
  p_entity_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_page integer default 0,
  p_limit integer default 20,
  p_search text default null
)
returns table (
  id uuid,
  action text,
  entity_type text,
  entity_id uuid,
  actor_id uuid,
  actor_username text,
  actor_name text,
  details jsonb,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_page, 0), 0) * least(greatest(coalesce(p_limit, 20), 1), 100);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range - up to 365 days.' using errcode = '22023';
  end if;

  return query
  select
    a.id,
    a.action,
    a.entity_type,
    a.entity_id,
    a.actor_id,
    coalesce(pr.username, '')  as actor_username,
    coalesce(pr.name, '')      as actor_name,
    a.details,
    a.created_at,
    count(*) over () as total_count
  from public.admin_audit_log a
  left join public.profiles pr on pr.id = a.actor_id
  where (p_action is null or a.action = p_action)
    and (p_entity_type is null or a.entity_type = p_entity_type)
    and (p_entity_id is null or a.entity_id = p_entity_id)
    and (
      p_actor is null
      or coalesce(pr.username, '') ilike '%' || p_actor || '%'
      or coalesce(pr.name, '') ilike '%' || p_actor || '%'
      or coalesce(pr.email, '') ilike '%' || p_actor || '%'
    )
    and (p_from is null or a.created_at >= p_from)
    and (p_to is null or a.created_at <= p_to)
    and (
      p_search is null
      or a.action ilike '%' || p_search || '%'
      or a.entity_type ilike '%' || p_search || '%'
      or a.entity_id::text ilike '%' || p_search || '%'
      or coalesce(pr.username, '') ilike '%' || p_search || '%'
      or coalesce(pr.name, '') ilike '%' || p_search || '%'
      or coalesce(pr.email, '') ilike '%' || p_search || '%'
    )
  order by a.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_audit(text, text, text, uuid, timestamptz, timestamptz, integer, integer, text) from public, anon;
grant execute on function public.admin_audit(text, text, text, uuid, timestamptz, timestamptz, integer, integer, text) to authenticated;

comment on function public.admin_audit(text, text, text, uuid, timestamptz, timestamptz, integer, integer, text) is
  'Admin-only Audit Log viewer (Phase 15). Overload of the Phase 0 writer helper: filters by action/actor/entity/date plus free-text search (action, entity, id, actor contact), newest-first, 100-cap with total_count. Requires is_admin().';

-- ----------------------------------------------------------------------------
-- 2. Audit export — SEC WRITE, PIN-gated, 365-day bound, CSV-safe rows
-- ----------------------------------------------------------------------------
create or replace function public.admin_audit_export(
  p_from timestamptz,
  p_to timestamptz,
  p_pin_token text
)
returns table (
  created_at timestamptz,
  actor_id uuid,
  actor_username text,
  actor_name text,
  action text,
  entity_type text,
  entity_id uuid,
  details text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    raise exception 'pin_required' using errcode = '42501';
  end if;

  if p_from is null or p_to is null then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  if p_from > p_to then
    raise exception 'Invalid date range - up to 365 days.' using errcode = '22023';
  end if;

  if p_to - p_from > interval '365 days' then
    raise exception 'Export range cannot exceed 365 days per run.' using errcode = '22023';
  end if;

  return query
  select
    a.created_at,
    a.actor_id,
    coalesce(pr.username, '') as actor_username,
    coalesce(pr.name, '')     as actor_name,
    a.action,
    a.entity_type,
    a.entity_id,
    a.details::text
  from public.admin_audit_log a
  left join public.profiles pr on pr.id = a.actor_id
  where a.created_at >= p_from
    and a.created_at <= p_to
  order by a.created_at desc;
end;
$$;

revoke all on function public.admin_audit_export(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.admin_audit_export(timestamptz, timestamptz, text) to authenticated;

comment on function public.admin_audit_export(timestamptz, timestamptz, text) is
  'Admin-only CSV-safe audit export (SEC WRITE). Requires is_admin() + a valid, unexpired admin_token_valid(p_pin_token); range is bounded to 365 days per run; returns rows with details flattened to text so the client CSV never embeds raw jsonb. No PIN/hash columns are ever selected.';

-- ----------------------------------------------------------------------------
-- 3. Index for the action filter (created_at desc is already covered)
-- ----------------------------------------------------------------------------
create index if not exists admin_audit_log_action_idx
  on public.admin_audit_log (action, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. Verification pass
-- ----------------------------------------------------------------------------

-- 4a. storefront_themes: RPC-only writes (REVIEW DIFF above).
revoke select, insert, update, delete on public.storefront_themes from authenticated;
grant select, insert, update, delete on public.storefront_themes to service_role;
grant select on public.storefront_themes to authenticated;

-- 4b. admin_audit_log + reconciliation_findings: SELECT-only for authenticated
-- (re-asserted idempotently; no diff from prior phases).
revoke all on public.admin_audit_log from public, anon, authenticated;
grant select on public.admin_audit_log to authenticated;

revoke all on public.reconciliation_findings from public, anon, authenticated;
grant select on public.reconciliation_findings to authenticated;

-- 4c. Function-grant REVOKE audit: every admin% function granted to
--     `authenticated` must carry an internal is_admin() (or PIN) guard.
do $$
declare
  r record;
  v_count integer := 0;
  v_acl_ok boolean;
begin
  for r in
    select
      p.oid,
      p.proname,
      pg_get_function_identity_arguments(p.oid) as args,
      pg_get_functiondef(p.oid) as body
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'admin%'
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    order by p.proname
  loop
    if position('is_admin()' in r.body) = 0
       and position('admin_token_valid(' in r.body) = 0 then
      execute format('revoke execute on function public.%I(%s) from authenticated;', r.proname, r.args);
      v_count := v_count + 1;
      raise notice 'admin security pass: revoked EXECUTE on public.%(%) — carries no is_admin()/admin_token_valid() guard', r.proname, r.args;
    end if;
  end loop;

  if v_count = 0 then
    raise notice 'admin security pass: every admin%% function granted to authenticated carries an is_admin()/admin_token_valid() guard — no revokes needed';
  end if;
end;
$$;

-- 4d. Storage policy final pass: public-read buckets + private product-files
--     with an admin-only SELECT. Re-created idempotently to match Phase 0/1/4
--     definitions exactly (owner upload policies are untouched).
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select to public
  using (bucket_id = 'avatars');

drop policy if exists "thumbnails_public_read" on storage.objects;
create policy "thumbnails_public_read"
  on storage.objects for select to public
  using (bucket_id = 'product-thumbnails');

drop policy if exists "storefront_images_public_read" on storage.objects;
create policy "storefront_images_public_read"
  on storage.objects for select to public
  using (bucket_id = 'storefront-images');

drop policy if exists "product_files_admin_read" on storage.objects;
create policy "product_files_admin_read"
  on storage.objects for select to authenticated
  using (bucket_id = 'product-files' and public.is_admin());