-- ============================================================================
-- PayPage — Admin Phase 5: Creators module
--
-- Creator directory + account detail with moderation and role management
-- (architecture §18.1). All reads/writes are SECURITY DEFINER RPCs gated by
-- is_admin(); the three write RPCs are SEC-classified and additionally require
-- a valid, unexpired Admin PIN token (admin_token_valid), and every write
-- appends an admin_audit_log row (before/after) in the same transaction.
--
-- RPCs:
--   admin_creators(...)                 READ  — searchable/filterable directory
--   admin_creator(p_id)                 READ  — detail: profile + balance + counts
--                                                + storefront summary
--   admin_creator_audit(p_user_id, ..)  READ  — audit corpus for the entity
--                                                (small by-entity feed; the full
--                                                admin audit page is Phase 15)
--   admin_set_creator_status(p_id, ..)  SEC   — suspend/restore (PIN + audit)
--   admin_set_role(p_id, ..)            SEC   — promote/demote (PIN + audit,
--                                                last-admin guard, no deletion)
--   admin_set_storefront_visible(..)    SEC   — hide/unhide from storefront (PIN + audit)
--   is_creator_suspended(p_id)          READ  — reusable suspended-flag helper
--
-- Signature note: the phase plan named `p_page` for admin_creators; following
-- the codebase convention (admin_withdrawals, admin_transactions) and the
-- "code wins" source-of-truth rule (adminphase §1 rule 2), listing RPCs use
-- p_limit/p_offset. Deviation recorded in adminphase.md §8.
--
-- EXACT ORDERING (authoritative definitions, consistent with admin_platform_stats):
--  - balance        : sum(ledger_entries.amount) for the creator — the same
--                      "available" figure creator_balance_summary reports.
--  - gtv            : orders(status='paid').gross_amount + bookings(status='confirmed')
--                      .gross_amount where seller_creator_id = the creator —
--                      the Phase 3 authoritative GTV definition, creator-scoped.
--  - orders_count   : count(*) of ALL orders sold by the creator (any status) —
--                      full listing history (see detail page).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ: audit-feed indexes (corpus by entity / actor for the detail Audit tab)
-- ----------------------------------------------------------------------------
create index if not exists admin_audit_log_entity_idx
  on public.admin_audit_log (entity_type, entity_id);
create index if not exists admin_audit_log_actor_idx
  on public.admin_audit_log (actor_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 2. READ RPC: creator directory (searchable, status/role filterable, paged)
-- ----------------------------------------------------------------------------
create or replace function public.admin_creators(
  p_search text default null,
  p_status text default 'all',
  p_role text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  username text,
  name text,
  email text,
  role text,
  is_suspended boolean,
  storefront_visible boolean,
  avatar_url text,
  created_at timestamptz,
  updated_at timestamptz,
  balance numeric(12,2),
  orders_count bigint,
  gtv numeric(12,2),
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'active', 'suspended') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if p_role is not null and p_role not in ('creator', 'admin') then
    raise exception 'Invalid role filter.' using errcode = '22023';
  end if;

  return query
  select
    pr.id,
    pr.username,
    pr.name,
    pr.email,
    pr.role,
    pr.is_suspended,
    pr.storefront_visible,
    pr.avatar_url,
    pr.created_at,
    pr.updated_at,
    coalesce((
      select sum(l.amount) from public.ledger_entries l
      where l.creator_id = pr.id
    ), 0)::numeric(12,2) as balance,
    (
      select count(*) from public.orders o
      where o.seller_creator_id = pr.id
    ) as orders_count,
    (
      coalesce((
        select sum(o.gross_amount) from public.orders o
        where o.seller_creator_id = pr.id and o.status = 'paid'
      ), 0)
      +
      coalesce((
        select sum(b.gross_amount) from public.bookings b
        where b.seller_creator_id = pr.id and b.status = 'confirmed'
      ), 0)
    )::numeric(12,2) as gtv,
    count(*) over () as total_count
  from public.profiles pr
  where (
    v_search = ''
    or pr.username ilike '%' || v_search || '%'
    or pr.name ilike '%' || v_search || '%'
    or pr.email ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null
         or (p_status = 'active' and pr.is_suspended = false)
         or (p_status = 'suspended' and pr.is_suspended = true))
    and (p_role is null or pr.role = p_role)
  order by pr.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_creators(text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_creators(text, text, text, integer, integer) to authenticated;

comment on function public.admin_creators(text, text, text, integer, integer) is
  'Admin-only creator directory. Filters: p_status in (all|active|suspended), p_role in (creator|admin), p_search matches username/name/email (case-insensitive contains). balance is the ledger-derived available balance; gtv is the Phase 3 authoritative GTV scoped to the creator; orders_count is the full seller history. Envelope {rows, total_count} via count(*) over ().';

-- ----------------------------------------------------------------------------
-- 3. READ RPC: creator detail (profile + balance + counts + storefront summary)
-- ----------------------------------------------------------------------------
create or replace function public.admin_creator(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_balance jsonb;
  v_orders_count bigint;
  v_gtv numeric(12,2);
  v_products_count bigint;
  v_sessions_count bigint;
  v_bookings_count bigint;
  v_withdrawals_count bigint;
  v_pending_withdrawals_count bigint;
  v_storefront jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_id;
  if not found then
    raise exception 'creator_not_found' using errcode = '22023';
  end if;

  -- Reuse the existing creator balance summary (single source of truth;
  -- its own guard admits is_admin() for the definer caller).
  v_balance := public.creator_balance_summary(p_id);

  select count(*) into v_orders_count
    from public.orders o where o.seller_creator_id = p_id;

  select
    coalesce((select sum(o.gross_amount) from public.orders o
              where o.seller_creator_id = p_id and o.status = 'paid'), 0)
    +
    coalesce((select sum(b.gross_amount) from public.bookings b
              where b.seller_creator_id = p_id and b.status = 'confirmed'), 0)
  into v_gtv;

  select count(*) into v_products_count
    from public.products pr where pr.creator_id = p_id;

  select count(*) into v_sessions_count
    from public.sessions s where s.creator_id = p_id;

  select count(*) into v_bookings_count
    from public.bookings b where b.seller_creator_id = p_id;

  select count(*) into v_withdrawals_count
    from public.withdrawals w where w.creator_id = p_id;

  select count(*) into v_pending_withdrawals_count
    from public.withdrawals w where w.creator_id = p_id and w.status = 'pending';

  select jsonb_build_object(
    'is_published', s.is_published,
    'published_at', s.published_at,
    'updated_at', s.updated_at,
    'config', coalesce(s.config, '{}'::jsonb)
  ) into v_storefront
    from public.creator_storefront s where s.creator_id = p_id;
  v_storefront := coalesce(v_storefront, jsonb_build_object('is_published', false));

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'email', v_profile.email,
      'name', v_profile.name,
      'username', v_profile.username,
      'avatar_url', v_profile.avatar_url,
      'bio', v_profile.bio,
      'social_links', coalesce(v_profile.social_links, '{}'::jsonb),
      'role', v_profile.role,
      'is_suspended', v_profile.is_suspended,
      'storefront_visible', v_profile.storefront_visible,
      'created_at', v_profile.created_at,
      'updated_at', v_profile.updated_at
    ),
    'balance', v_balance,
    'counts', jsonb_build_object(
      'orders_count', v_orders_count,
      'gtv', round(coalesce(v_gtv, 0), 2),
      'products_count', v_products_count,
      'sessions_count', v_sessions_count,
      'bookings_count', v_bookings_count,
      'withdrawals_count', v_withdrawals_count,
      'pending_withdrawals_count', v_pending_withdrawals_count
    ),
    'storefront', v_storefront
  );
end;
$$;

revoke all on function public.admin_creator(uuid) from public, anon;
grant execute on function public.admin_creator(uuid) to authenticated;

comment on function public.admin_creator(uuid) is
  'Admin-only creator detail: safe profile columns, ledger-derived balance (creator_balance_summary), lifecycle counts, Phase 3 scoped GTV and storefront summary. Raises creator_not_found (22023) for missing profiles.';

-- ----------------------------------------------------------------------------
-- 4. READ RPC: per-creator audit corpus (detail Audit tab; full audit page Phase 15)
-- ----------------------------------------------------------------------------
create or replace function public.admin_creator_audit(
  p_user_id uuid,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  action text,
  entity_type text,
  entity_id uuid,
  actor_id uuid,
  actor_username text,
  details jsonb,
  created_at timestamptz,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.action,
    a.entity_type,
    a.entity_id,
    a.actor_id,
    p.username,
    a.details,
    a.created_at,
    count(*) over () as total_count
  from public.admin_audit_log a
  left join public.profiles p on p.id = a.actor_id
  where a.entity_id = p_user_id or a.actor_id = p_user_id
  order by a.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_creator_audit(uuid, integer, integer) from public, anon;
grant execute on function public.admin_creator_audit(uuid, integer, integer) to authenticated;

comment on function public.admin_creator_audit(uuid, integer, integer) is
  'Admin-only per-creator audit feed: rows where the profile is the audit subject (entity_id) or the operator (actor_id), newest first, with total_count envelope. Serves the Creator detail Audit tab; the global audit viewer is Phase 15.';

-- ----------------------------------------------------------------------------
-- 5. Helper: suspended flag for reuse across modules (banners etc.)
-- ----------------------------------------------------------------------------
create or replace function public.is_creator_suspended(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when (p_id = auth.uid() or public.is_admin()) then
        coalesce((select is_suspended from public.profiles where id = p_id), false)
      else null
    end
$$;

revoke all on function public.is_creator_suspended(uuid) from public, anon;
grant execute on function public.is_creator_suspended(uuid) to authenticated;

comment on function public.is_creator_suspended(uuid) is
  'Reusable suspended-flag helper: an admin may check any creator; a creator may check themself. Non-authorized callers receive NULL silently rather than 42501, so public surfaces can tolerate the check safely.';

-- ----------------------------------------------------------------------------
-- 6. SEC WRITE: suspend / restore (PIN + audit, atomic)
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_creator_status(
  p_user_id uuid,
  p_is_suspended boolean,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_previous boolean;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select is_suspended into v_previous from public.profiles where id = p_user_id;
  if not found then
    raise exception 'creator_not_found' using errcode = '22023';
  end if;

  if v_previous is distinct from p_is_suspended then
    update public.profiles
       set is_suspended = p_is_suspended
     where id = p_user_id;

    perform public.admin_audit(
      case when p_is_suspended then 'admin.creator.suspend' else 'admin.creator.restore' end,
      'profile', p_user_id,
      jsonb_build_object(
        'before', jsonb_build_object('is_suspended', v_previous),
        'after', jsonb_build_object('is_suspended', p_is_suspended)
      )
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'is_suspended', p_is_suspended,
    'unchanged', (v_previous = p_is_suspended)
  );
end;
$$;

revoke all on function public.admin_set_creator_status(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_creator_status(uuid, boolean, text) to authenticated;

comment on function public.admin_set_creator_status(uuid, boolean, text) is
  'Admin SEC write: suspend (true) or restore (false) a creator. PIN token required; changing state appends an admin.creator.suspend/restore audit row with before/after in the same transaction. Idempotent replays return unchanged.';

-- ----------------------------------------------------------------------------
-- 7. SEC WRITE: promote/demote role (PIN + audit, last-admin guard)
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_role(
  p_user_id uuid,
  p_role text,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_previous text;
  v_admin_count bigint;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_role is null or p_role not in ('creator', 'admin') then
    return jsonb_build_object('ok', false, 'error', 'invalid_role');
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select role into v_previous from public.profiles where id = p_user_id;
  if not found then
    raise exception 'creator_not_found' using errcode = '22023';
  end if;

  -- Last-admin guard: never demote the final remaining admin.
  if v_previous = 'admin' and p_role = 'creator' then
    select count(*) into v_admin_count from public.profiles where role = 'admin';
    if v_admin_count <= 1 then
      return jsonb_build_object('ok', false, 'error', 'cannot_demote_last_admin');
    end if;
  end if;

  if v_previous is distinct from p_role then
    update public.profiles
       set role = p_role
     where id = p_user_id;

    perform public.admin_audit(
      'admin.creator.role_change', 'profile', p_user_id,
      jsonb_build_object(
        'before', jsonb_build_object('role', v_previous),
        'after', jsonb_build_object('role', p_role)
      )
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'role', p_role,
    'unchanged', (v_previous = p_role)
  );
end;
$$;

revoke all on function public.admin_set_role(uuid, text, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text, text) to authenticated;

comment on function public.admin_set_role(uuid, text, text) is
  'Admin SEC write: promote/demote a profile role (creator|admin). PIN token required; demoting the final admin is rejected (cannot_demote_last_admin). Audited with before/after in the same transaction. No deletion path exists.';

-- ----------------------------------------------------------------------------
-- 8. SEC WRITE: storefront visibility toggle (PIN + audit)
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_storefront_visible(
  p_user_id uuid,
  p_visible boolean,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_previous boolean;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select storefront_visible into v_previous from public.profiles where id = p_user_id;
  if not found then
    raise exception 'creator_not_found' using errcode = '22023';
  end if;

  if v_previous is distinct from p_visible then
    update public.profiles
       set storefront_visible = p_visible
     where id = p_user_id;

    perform public.admin_audit(
      'admin.creator.storefront_visibility', 'profile', p_user_id,
      jsonb_build_object(
        'before', jsonb_build_object('storefront_visible', v_previous),
        'after', jsonb_build_object('storefront_visible', p_visible)
      )
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'storefront_visible', p_visible,
    'unchanged', (v_previous = p_visible)
  );
end;
$$;

revoke all on function public.admin_set_storefront_visible(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_storefront_visible(uuid, boolean, text) to authenticated;

comment on function public.admin_set_storefront_visible(uuid, boolean, text) is
  'Admin SEC write: set whether a creator''s storefront is visible on the platform (storefront_visible). PIN token required; audited with before/after in the same transaction. Public listing/session/storefront policies read this flag, so it takes effect immediately.';

commit;