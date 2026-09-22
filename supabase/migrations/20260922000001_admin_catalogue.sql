-- ============================================================================
-- PayPage — Admin Phase 6: Products & Sessions catalogue module
--
-- Platform catalogue oversight + moderation (architecture §18.2). All reads
-- and writes are SECURITY DEFINER RPCs gated by is_admin(). The two write
-- RPCs are OP/SEC-classified: they require a valid, unexpired Admin PIN token
-- (admin_token_valid) and every mutation appends an admin_audit_log row with
-- before/after details in the same transaction. Admin never deletes — archive
-- only (products -> 'archived', sessions -> 'archived'), reversible, and
-- price/description are inspect-only.
--
-- RPCs:
--   admin_products(...)                READ — searchable/filterable product list
--   admin_product(p_id)                READ — detail: content, creator, sales
--                                                revenue + product_access count
--   admin_sessions(...)                READ — searchable/filterable session list
--                                                with slot occupancy aggregates
--   admin_session(p_id)                READ — detail: session + creator +
--                                                slot occupancy + bookings revenue
--   admin_moderate_product(p_id, ..)   SEC  — archive/restore + featured/
--                                                bestseller toggles (PIN + audit)
--   admin_moderate_session(p_id, ..)   SEC  — same for sessions (PIN + audit)
--
-- Deviation notes (recorded in adminphase.md §9):
--  * The phase plan listed a `p_merch_tag` filter driven by a "merch tag set".
--    No `merch_tags` column or tag table exists anywhere in the schema (verified
--    against every migration and the live DB); the merchandising surface in this
--    codebase is the `is_featured` / `is_bestseller` boolean columns (migration
--    #0011) consumed by the storefront sort. Per the "code wins" source-of-truth
--    rule the filter is therefore NOT shipped; moderation operates the boolean
--    merchandising flags instead.
--  * The plan named `p_page` for the listing RPCs; following the codebase
--    convention (admin_withdrawals, admin_creators — see §8), listing RPCs use
--    p_limit/p_offset.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ RPC: product catalogue list (search / status / creator / price)
-- ----------------------------------------------------------------------------
create or replace function public.admin_products(
  p_search text default null,
  p_status text default 'all',
  p_creator text default null,
  p_price_min numeric default null,
  p_price_max numeric default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  title text,
  description text,
  price numeric(12,2),
  status text,
  is_featured boolean,
  is_bestseller boolean,
  thumbnail_url text,
  file_path text,
  creator_id uuid,
  creator_username text,
  creator_name text,
  created_at timestamptz,
  updated_at timestamptz,
  orders_count bigint,
  paid_units bigint,
  paid_gross numeric(12,2),
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_creator text := btrim(coalesce(p_creator, ''));
  v_min numeric := coalesce(p_price_min, -1);
  v_max numeric := coalesce(p_price_max, -1);
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'draft', 'published', 'archived') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if v_min >= 0 and v_max >= 0 and v_min > v_max then
    raise exception 'Invalid price range.' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    p.title,
    p.description,
    p.price,
    p.status,
    p.is_featured,
    p.is_bestseller,
    p.thumbnail_url,
    p.file_path,
    p.creator_id,
    c.username as creator_username,
    c.name as creator_name,
    p.created_at,
    p.updated_at,
    (
      select count(*) from public.orders o where o.product_id = p.id
    ) as orders_count,
    (
      select count(*) from public.orders o where o.product_id = p.id and o.status = 'paid'
    ) as paid_units,
    coalesce((
      select sum(o.gross_amount) from public.orders o
      where o.product_id = p.id and o.status = 'paid'
    ), 0)::numeric(12,2) as paid_gross,
    count(*) over () as total_count
  from public.products p
  left join public.profiles c on c.id = p.creator_id
  where (
    v_search = ''
    or p.title ilike '%' || v_search || '%'
    or c.username ilike '%' || v_search || '%'
    or c.name ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or p.status = p_status)
    and (
      (v_min < 0 or p.price >= v_min)
      and (v_max < 0 or p.price <= v_max)
    )
    and (
      v_creator = ''
      or c.username ilike '%' || v_creator || '%'
      or c.name ilike '%' || v_creator || '%'
    )
  order by p.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_products(text, text, text, numeric, numeric, integer, integer) from public, anon;
grant execute on function public.admin_products(text, text, text, numeric, numeric, integer, integer) to authenticated;

comment on function public.admin_products(text, text, text, numeric, numeric, integer, integer) is
  'Admin-only product catalogue. Filters: p_status in (all|draft|published|archived), p_search matches title or creator username/name, p_creator matches creator username/name, p_price_min/p_price_max bound the listed price (min<=max enforced). Per-order paid stats are derived from orders (authoritative). Envelope {rows, total_count}.';

-- ----------------------------------------------------------------------------
-- 2. READ RPC: product detail (content + creator + sales revenue + access)
-- ----------------------------------------------------------------------------
create or replace function public.admin_product(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_creator public.profiles%rowtype;
  v_orders_count bigint;
  v_paid_units bigint;
  v_paid_gross numeric(12,2);
  v_commission numeric(12,2);
  v_fees numeric(12,2);
  v_net numeric(12,2);
  v_access_count bigint;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_product from public.products where id = p_id;
  if not found then
    raise exception 'product_not_found' using errcode = '22023';
  end if;

  select * into v_creator from public.profiles where id = v_product.creator_id;

  select
    count(*),
    count(*) filter (where o.status = 'paid'),
    coalesce(sum(o.gross_amount) filter (where o.status = 'paid'), 0),
    coalesce(sum(o.commission_amount) filter (where o.status = 'paid'), 0),
    coalesce(sum(o.transaction_fee_amount) filter (where o.status = 'paid'), 0),
    coalesce(sum(o.creator_net_amount) filter (where o.status = 'paid'), 0)
  into v_orders_count, v_paid_units, v_paid_gross, v_commission, v_fees, v_net
    from public.orders o where o.product_id = p_id;

  select count(*) into v_access_count
    from public.product_access pa where pa.product_id = p_id;

  return jsonb_build_object(
    'product', jsonb_build_object(
      'id', v_product.id,
      'title', v_product.title,
      'description', v_product.description,
      'price', v_product.price,
      'status', v_product.status,
      'is_featured', v_product.is_featured,
      'is_bestseller', v_product.is_bestseller,
      'thumbnail_url', v_product.thumbnail_url,
      'file_path', v_product.file_path,
      'created_at', v_product.created_at,
      'updated_at', v_product.updated_at
    ),
    'creator', jsonb_build_object(
      'id', v_creator.id,
      'username', v_creator.username,
      'name', v_creator.name,
      'email', v_creator.email,
      'is_suspended', v_creator.is_suspended,
      'storefront_visible', v_creator.storefront_visible
    ),
    'sales', jsonb_build_object(
      'orders_count', v_orders_count,
      'paid_units', v_paid_units,
      'paid_gross', round(v_paid_gross, 2),
      'commission', round(v_commission, 2),
      'transaction_fees', round(v_fees, 2),
      'net', round(v_net, 2)
    ),
    'access_count', v_access_count
  );
end;
$$;

revoke all on function public.admin_product(uuid) from public, anon;
grant execute on function public.admin_product(uuid) to authenticated;

comment on function public.admin_product(uuid) is
  'Admin-only product detail: the full listing row (price/description inspect-only), the owning creator, paid-order revenue figures from fee-snapshot columns (authoritative) and the delivered product_access count. Raises product_not_found (22023) when the product no longer exists.';

-- ----------------------------------------------------------------------------
-- 3. READ RPC: session catalogue list (search / status / creator + occupancy)
-- ----------------------------------------------------------------------------
create or replace function public.admin_sessions(
  p_search text default null,
  p_status text default 'all',
  p_creator text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  title text,
  description text,
  duration_minutes integer,
  price numeric(12,2),
  status text,
  is_featured boolean,
  is_bestseller boolean,
  creator_id uuid,
  creator_username text,
  creator_name text,
  created_at timestamptz,
  updated_at timestamptz,
  slots_total bigint,
  slots_available bigint,
  slots_booked bigint,
  bookings_count bigint,
  confirmed_gross numeric(12,2),
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_creator text := btrim(coalesce(p_creator, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'active', 'inactive', 'archived') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;

  return query
  select
    s.id,
    s.title,
    s.description,
    s.duration_minutes,
    s.price,
    s.status,
    s.is_featured,
    s.is_bestseller,
    s.creator_id,
    c.username as creator_username,
    c.name as creator_name,
    s.created_at,
    s.updated_at,
    (
      select count(*) from public.session_slots sl where sl.session_id = s.id
    ) as slots_total,
    (
      select count(*) from public.session_slots sl
      where sl.session_id = s.id and sl.status = 'available'
    ) as slots_available,
    (
      select count(*) from public.session_slots sl
      where sl.session_id = s.id and sl.status = 'booked'
    ) as slots_booked,
    (
      select count(*) from public.bookings b where b.session_id = s.id
    ) as bookings_count,
    coalesce((
      select sum(b.gross_amount) from public.bookings b
      where b.session_id = s.id and b.status = 'confirmed'
    ), 0)::numeric(12,2) as confirmed_gross,
    count(*) over () as total_count
  from public.sessions s
  left join public.profiles c on c.id = s.creator_id
  where (
    v_search = ''
    or s.title ilike '%' || v_search || '%'
    or c.username ilike '%' || v_search || '%'
    or c.name ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or s.status = p_status)
    and (
      v_creator = ''
      or c.username ilike '%' || v_creator || '%'
      or c.name ilike '%' || v_creator || '%'
    )
  order by s.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_sessions(text, text, text, integer, integer) from public, anon;
grant execute on function public.admin_sessions(text, text, text, integer, integer) to authenticated;

comment on function public.admin_sessions(text, text, text, integer, integer) is
  'Admin-only session catalogue. Filters: p_status in (all|active|inactive|archived), p_search and p_creator match title / creator username / creator name. Slot occupancy is aggregated per session; confirmed_gross is the Phase 3 definitive confirmed-bookings revenue. Envelope {rows, total_count}.';

-- ----------------------------------------------------------------------------
-- 4. READ RPC: session detail (content + creator + occupancy + bookings revenue)
-- ----------------------------------------------------------------------------
create or replace function public.admin_session(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_session public.sessions%rowtype;
  v_creator public.profiles%rowtype;
  v_available bigint;
  v_reserved bigint;
  v_booked bigint;
  v_cancelled bigint;
  v_bookings_count bigint;
  v_confirmed_count bigint;
  v_confirmed_gross numeric(12,2);
  v_commission numeric(12,2);
  v_fees numeric(12,2);
  v_net numeric(12,2);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_session from public.sessions where id = p_id;
  if not found then
    raise exception 'session_not_found' using errcode = '22023';
  end if;

  select * into v_creator from public.profiles where id = v_session.creator_id;

  select
    count(*) filter (where sl.status = 'available'),
    count(*) filter (where sl.status = 'reserved'),
    count(*) filter (where sl.status = 'booked'),
    count(*) filter (where sl.status = 'cancelled')
  into v_available, v_reserved, v_booked, v_cancelled
    from public.session_slots sl where sl.session_id = p_id;

  select
    count(*),
    count(*) filter (where b.status = 'confirmed'),
    coalesce(sum(b.gross_amount) filter (where b.status = 'confirmed'), 0),
    coalesce(sum(b.commission_amount) filter (where b.status = 'confirmed'), 0),
    coalesce(sum(b.transaction_fee_amount) filter (where b.status = 'confirmed'), 0),
    coalesce(sum(b.creator_net_amount) filter (where b.status = 'confirmed'), 0)
  into v_bookings_count, v_confirmed_count, v_confirmed_gross, v_commission, v_fees, v_net
    from public.bookings b where b.session_id = p_id;

  return jsonb_build_object(
    'session', jsonb_build_object(
      'id', v_session.id,
      'title', v_session.title,
      'description', v_session.description,
      'duration_minutes', v_session.duration_minutes,
      'price', v_session.price,
      'status', v_session.status,
      'is_featured', v_session.is_featured,
      'is_bestseller', v_session.is_bestseller,
      'created_at', v_session.created_at,
      'updated_at', v_session.updated_at
    ),
    'creator', jsonb_build_object(
      'id', v_creator.id,
      'username', v_creator.username,
      'name', v_creator.name,
      'email', v_creator.email,
      'is_suspended', v_creator.is_suspended,
      'storefront_visible', v_creator.storefront_visible
    ),
    'occupancy', jsonb_build_object(
      'available', v_available,
      'reserved', v_reserved,
      'booked', v_booked,
      'cancelled', v_cancelled,
      'total', v_available + v_reserved + v_booked + v_cancelled
    ),
    'bookings', jsonb_build_object(
      'count', v_bookings_count,
      'confirmed_count', v_confirmed_count,
      'confirmed_gross', round(v_confirmed_gross, 2),
      'commission', round(v_commission, 2),
      'transaction_fees', round(v_fees, 2),
      'net', round(v_net, 2)
    )
  );
end;
$$;

revoke all on function public.admin_session(uuid) from public, anon;
grant execute on function public.admin_session(uuid) to authenticated;

comment on function public.admin_session(uuid) is
  'Admin-only session detail: the listing row (inspect-only), the owning creator, per-slot occupancy and confirmed-bookings revenue from fee-snapshot columns (authoritative). Raises session_not_found (22023) when the session no longer exists.';

-- ----------------------------------------------------------------------------
-- 5. SEC WRITE: moderate a product (status + featured/bestseller, PIN + audit)
-- ----------------------------------------------------------------------------
create or replace function public.admin_moderate_product(
  p_product_id uuid,
  p_status text default null,
  p_is_featured boolean default null,
  p_is_bestseller boolean default null,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prev_status text;
  v_prev_featured boolean;
  v_prev_bestseller boolean;
  v_new_status text;
  v_new_featured boolean;
  v_new_bestseller boolean;
  v_changed boolean := false;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if p_status is not null and p_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  select status, is_featured, is_bestseller
    into v_prev_status, v_prev_featured, v_prev_bestseller
    from public.products where id = p_product_id;
  if not found then
    raise exception 'product_not_found' using errcode = '22023';
  end if;

  v_new_status := coalesce(p_status, v_prev_status);
  v_new_featured := coalesce(p_is_featured, v_prev_featured);
  v_new_bestseller := coalesce(p_is_bestseller, v_prev_bestseller);

  if v_prev_status is distinct from v_new_status
     or v_prev_featured is distinct from v_new_featured
     or v_prev_bestseller is distinct from v_new_bestseller
  then
    v_changed := true;
    update public.products
       set status = v_new_status,
           is_featured = v_new_featured,
           is_bestseller = v_new_bestseller
     where id = p_product_id;

    perform public.admin_audit(
      'admin.product.moderate', 'product', p_product_id,
      jsonb_build_object(
        'before', jsonb_build_object(
          'status', v_prev_status,
          'is_featured', v_prev_featured,
          'is_bestseller', v_prev_bestseller
        ),
        'after', jsonb_build_object(
          'status', v_new_status,
          'is_featured', v_new_featured,
          'is_bestseller', v_new_bestseller
        )
      )
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_new_status,
    'is_featured', v_new_featured,
    'is_bestseller', v_new_bestseller,
    'unchanged', not v_changed
  );
end;
$$;

revoke all on function public.admin_moderate_product(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function public.admin_moderate_product(uuid, text, boolean, boolean, text) to authenticated;

comment on function public.admin_moderate_product(uuid, text, boolean, boolean, text) is
  'Admin OP/SEC write: change a product''s visibility state (archive/restore = status in draft|published|archived) and/or its featured/bestseller merchandising flags. Null params leave the field untouched. PIN token required; audited with before/after in the same transaction; idempotent replays return unchanged. Price/description are never modified.';

-- ----------------------------------------------------------------------------
-- 6. SEC WRITE: moderate a session (status + featured/bestseller, PIN + audit)
-- ----------------------------------------------------------------------------
create or replace function public.admin_moderate_session(
  p_session_id uuid,
  p_status text default null,
  p_is_featured boolean default null,
  p_is_bestseller boolean default null,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prev_status text;
  v_prev_featured boolean;
  v_prev_bestseller boolean;
  v_new_status text;
  v_new_featured boolean;
  v_new_bestseller boolean;
  v_changed boolean := false;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if p_status is not null and p_status not in ('active', 'inactive', 'archived') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  select status, is_featured, is_bestseller
    into v_prev_status, v_prev_featured, v_prev_bestseller
    from public.sessions where id = p_session_id;
  if not found then
    raise exception 'session_not_found' using errcode = '22023';
  end if;

  v_new_status := coalesce(p_status, v_prev_status);
  v_new_featured := coalesce(p_is_featured, v_prev_featured);
  v_new_bestseller := coalesce(p_is_bestseller, v_prev_bestseller);

  if v_prev_status is distinct from v_new_status
     or v_prev_featured is distinct from v_new_featured
     or v_prev_bestseller is distinct from v_new_bestseller
  then
    v_changed := true;
    update public.sessions
       set status = v_new_status,
           is_featured = v_new_featured,
           is_bestseller = v_new_bestseller
     where id = p_session_id;

    perform public.admin_audit(
      'admin.session.moderate', 'session', p_session_id,
      jsonb_build_object(
        'before', jsonb_build_object(
          'status', v_prev_status,
          'is_featured', v_prev_featured,
          'is_bestseller', v_prev_bestseller
        ),
        'after', jsonb_build_object(
          'status', v_new_status,
          'is_featured', v_new_featured,
          'is_bestseller', v_new_bestseller
        )
      )
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_new_status,
    'is_featured', v_new_featured,
    'is_bestseller', v_new_bestseller,
    'unchanged', not v_changed
  );
end;
$$;

revoke all on function public.admin_moderate_session(uuid, text, boolean, boolean, text) from public, anon;
grant execute on function public.admin_moderate_session(uuid, text, boolean, boolean, text) to authenticated;

comment on function public.admin_moderate_session(uuid, text, boolean, boolean, text) is
  'Admin OP/SEC write: change a session''s visibility state (archive/restore = status in active|inactive|archived) and/or its featured/bestseller merchandising flags. Null params leave the field untouched. PIN token required; audited with before/after in the same transaction; idempotent replays return unchanged. Price/duration/description are never modified.';

commit;