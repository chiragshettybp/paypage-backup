-- ===========================================================================
-- PayPage - Admin pricing columns
-- ===========================================================================
-- The Admin catalogue and commerce RPCs are the read model the Admin UI
-- renders, so they must carry the pricing columns the pricing UI shows. This
-- migration republishes the eight affected functions with those columns
-- included. Beyond exposing fields there is one deliberate behavioural fix:
--
--   The Admin product price filter bound products.price, which is forced to 0
--   for every customer_decides row, so a "min 199" filter silently matched
--   every pay-what-you-like product. It now bounds the *effective listing
--   price* via public.effective_listing_price (fixed price, or the
--   customer_decides minimum).
--
-- `returns table (...)` signatures cannot be changed by CREATE OR REPLACE, so
-- each list function is dropped and recreated with identical parameters,
-- volatility and grants.
-- ===========================================================================

-- ----------------------------------------------------------------------------
-- Shared: the price a listing is actually entered at.
-- ----------------------------------------------------------------------------
-- fixed            -> price
-- customer_decides -> minimum_price (the lowest a customer may pay)
create or replace function public.effective_listing_price(
  p_pricing_type text,
  p_price numeric,
  p_minimum_price numeric
)
returns numeric
language sql
immutable
as $$
  select case
    when p_pricing_type = 'customer_decides' then coalesce(p_minimum_price, 0)
    else coalesce(p_price, 0)
  end;
$$;

revoke all on function public.effective_listing_price(text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.effective_listing_price(text, numeric, numeric) to service_role;

comment on function public.effective_listing_price(text, numeric, numeric) is
  'The amount a listing is entered at: the fixed price for pricing_type=fixed, otherwise the customer_decides minimum. Used by Admin price filters so a pay-what-you-like row is never treated as a 0 product.';

-- ===========================================================================
-- 1. admin_products - list
-- ===========================================================================
drop function if exists public.admin_products(text, text, text, numeric, numeric, integer, integer);

create function public.admin_products(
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
  pricing_type text,
  minimum_price numeric(12,2),
  suggested_price numeric(12,2),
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
    p.pricing_type,
    p.minimum_price,
    p.suggested_price,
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
      (v_min < 0 or public.effective_listing_price(p.pricing_type, p.price, p.minimum_price) >= v_min)
      and (v_max < 0 or public.effective_listing_price(p.pricing_type, p.price, p.minimum_price) <= v_max)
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
  'Admin-only product catalogue. Filters: p_status in (all|draft|published|archived), p_search matches title or creator username/name, p_creator matches creator username/name, p_price_min/p_price_max bound the effective listing price (fixed price, or the customer_decides minimum; min<=max enforced). Per-order paid stats are derived from orders (authoritative). Envelope {rows, total_count}.';

-- ===========================================================================
-- 2. admin_product - detail
-- ===========================================================================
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
      'pricing_type', v_product.pricing_type,
      'minimum_price', v_product.minimum_price,
      'suggested_price', v_product.suggested_price,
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
  'Admin-only product detail: the full listing row (pricing fields and description are inspect-only), the owning creator, paid-order revenue figures from fee-snapshot columns (authoritative) and the delivered product_access count. Raises product_not_found (22023) when the product no longer exists.';

-- ===========================================================================
-- 3. admin_sessions - list
-- ===========================================================================
drop function if exists public.admin_sessions(text, text, text, integer, integer);

create function public.admin_sessions(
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
  pricing_type text,
  minimum_price numeric(12,2),
  suggested_price numeric(12,2),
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
    s.pricing_type,
    s.minimum_price,
    s.suggested_price,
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
  'Admin-only session catalogue. Filters: p_status in (all|active|inactive|archived), p_search and p_creator match title / creator username / creator name. Slot occupancy is aggregated per session; confirmed_gross is the definitive confirmed-bookings revenue. Envelope {rows, total_count}.';

-- ===========================================================================
-- 4. admin_session - detail
-- ===========================================================================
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
      'pricing_type', v_session.pricing_type,
      'minimum_price', v_session.minimum_price,
      'suggested_price', v_session.suggested_price,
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
  'Admin-only session detail: the listing row (pricing fields inspect-only), the owning creator, per-slot occupancy and confirmed-bookings revenue from fee-snapshot columns (authoritative). Raises session_not_found (22023) when the session no longer exists.';

-- ===========================================================================
-- 5. admin_orders - list
-- ===========================================================================
drop function if exists public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer);

create function public.admin_orders(
  p_search text default null,
  p_status text default 'all',
  p_payment_status text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator text default null,
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  id uuid,
  product_id uuid,
  item_title text,
  seller_creator_id uuid,
  seller_username text,
  seller_name text,
  buyer_creator_id uuid,
  buyer_name text,
  buyer_email text,
  gross_amount numeric(12,2),
  commission_rate numeric(5,2),
  commission_amount numeric(12,2),
  transaction_fee_rate numeric(5,2),
  transaction_fee_amount numeric(12,2),
  creator_net_amount numeric(12,2),
  fee_config_version integer,
  pricing_type text,
  priced_fixed_amount numeric(12,2),
  priced_minimum_amount numeric(12,2),
  priced_suggested_amount numeric(12,2),
  customer_selected_amount numeric(12,2),
  is_free boolean,
  status text,
  payment_id uuid,
  payment_status text,
  created_at timestamptz,
  updated_at timestamptz,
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
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'pending', 'paid', 'failed', 'refunded') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if p_payment_status is not null
     and p_payment_status not in ('all', 'created', 'pending', 'authorized', 'captured', 'failed', 'refunded') then
    raise exception 'Invalid payment status filter.' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    o.id,
    o.product_id,
    pr.title as item_title,
    o.seller_creator_id,
    sp.username as seller_username,
    sp.name as seller_name,
    o.buyer_creator_id,
    o.buyer_name,
    o.buyer_email,
    o.gross_amount,
    o.commission_rate,
    o.commission_amount,
    o.transaction_fee_rate,
    o.transaction_fee_amount,
    o.creator_net_amount,
    o.fee_config_version,
    o.pricing_type,
    o.priced_fixed_amount,
    o.priced_minimum_amount,
    o.priced_suggested_amount,
    o.customer_selected_amount,
    o.is_free,
    o.status,
    pp.payment_id,
    pp.payment_status,
    o.created_at,
    o.updated_at,
    count(*) over () as total_count
  from public.orders o
  left join public.products pr on pr.id = o.product_id
  left join public.profiles sp on sp.id = o.seller_creator_id
  left join lateral (
    select pa.id as payment_id, pa.status as payment_status
    from public.payments pa
    where pa.reference_type = 'order' and pa.reference_id = o.id
    order by pa.created_at desc
    limit 1
  ) pp on true
  where (
    v_search = ''
    or o.id::text ilike '%' || v_search || '%'
    or pr.title ilike '%' || v_search || '%'
    or o.buyer_email ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or o.status = p_status)
    and (
      p_payment_status is null
      or p_payment_status = 'all'
      or pp.payment_status is null
      or pp.payment_status = p_payment_status
    )
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at <= p_to)
    and (
      v_creator = ''
      or sp.username ilike '%' || v_creator || '%'
      or sp.name ilike '%' || v_creator || '%'
    )
  order by o.created_at desc
  limit v_limit offset v_page * v_limit;
end;
$$;

revoke all on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) from public, anon;
grant execute on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) to authenticated;

comment on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) is
  'Admin-only order list. Filters: p_status, p_payment_status, p_from/p_to on created_at, p_search on id / item title / buyer email, p_creator on seller username or name. The money and pricing columns are the immutable snapshots frozen on the order, so a later catalogue price change never rewrites a row. Envelope {rows, total_count}.';

-- ===========================================================================
-- 6. admin_bookings - list
-- ===========================================================================
drop function if exists public.admin_bookings(text, text, text, timestamptz, timestamptz, text, text, integer, integer);

create function public.admin_bookings(
  p_search text default null,
  p_status text default 'all',
  p_scope text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator text default null,
  p_slot_flag text default 'all',
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  id uuid,
  session_id uuid,
  slot_id uuid,
  session_title text,
  duration_minutes integer,
  slot_start_time timestamptz,
  slot_end_time timestamptz,
  seller_creator_id uuid,
  seller_username text,
  seller_name text,
  buyer_creator_id uuid,
  buyer_name text,
  buyer_email text,
  gross_amount numeric(12,2),
  commission_rate numeric(5,2),
  commission_amount numeric(12,2),
  transaction_fee_rate numeric(5,2),
  transaction_fee_amount numeric(12,2),
  creator_net_amount numeric(12,2),
  fee_config_version integer,
  pricing_type text,
  priced_fixed_amount numeric(12,2),
  priced_minimum_amount numeric(12,2),
  priced_suggested_amount numeric(12,2),
  customer_selected_amount numeric(12,2),
  is_free boolean,
  status text,
  payment_id uuid,
  payment_status text,
  slot_unavailable boolean,
  created_at timestamptz,
  updated_at timestamptz,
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
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'pending', 'confirmed', 'completed', 'cancelled', 'failed') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if p_scope is not null and p_scope not in ('all', 'upcoming', 'past') then
    raise exception 'Invalid scope filter.' using errcode = '22023';
  end if;
  if p_slot_flag is not null and p_slot_flag not in ('all', 'slot_unavailable', 'normal') then
    raise exception 'Invalid slot flag filter.' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    b.id,
    b.session_id,
    b.slot_id,
    se.title as session_title,
    se.duration_minutes,
    sl.start_time as slot_start_time,
    sl.end_time as slot_end_time,
    b.seller_creator_id,
    sp.username as seller_username,
    sp.name as seller_name,
    b.buyer_creator_id,
    b.buyer_name,
    b.buyer_email,
    b.gross_amount,
    b.commission_rate,
    b.commission_amount,
    b.transaction_fee_rate,
    b.transaction_fee_amount,
    b.creator_net_amount,
    b.fee_config_version,
    b.pricing_type,
    b.priced_fixed_amount,
    b.priced_minimum_amount,
    b.priced_suggested_amount,
    b.customer_selected_amount,
    b.is_free,
    b.status,
    pp.payment_id,
    pp.payment_status,
    (b.status = 'failed' and pp.payment_status = 'captured') as slot_unavailable,
    b.created_at,
    b.updated_at,
    count(*) over () as total_count
  from public.bookings b
  left join public.sessions se on se.id = b.session_id
  left join public.session_slots sl on sl.id = b.slot_id
  left join public.profiles sp on sp.id = b.seller_creator_id
  left join lateral (
    select pa.id as payment_id, pa.status as payment_status
    from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = b.id
    order by pa.created_at desc
    limit 1
  ) pp on true
  where (
    v_search = ''
    or b.id::text ilike '%' || v_search || '%'
    or se.title ilike '%' || v_search || '%'
    or b.buyer_email ilike '%' || v_search || '%'
    or b.buyer_name ilike '%' || v_search || '%'
    or sp.username ilike '%' || v_search || '%'
    or sp.name ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or b.status = p_status)
    and (
      p_scope = 'all'
      or (p_scope = 'upcoming' and sl.start_time is not null and sl.start_time >= now())
      or (p_scope = 'past' and (sl.start_time is null or sl.start_time < now()))
    )
    and (
      p_slot_flag = 'all'
      or (
        p_slot_flag = 'slot_unavailable'
        and b.status = 'failed' and pp.payment_status = 'captured'
      )
      or (
        p_slot_flag = 'normal'
        and not (b.status = 'failed' and pp.payment_status = 'captured')
      )
    )
    and (p_from is null or b.created_at >= p_from)
    and (p_to is null or b.created_at <= p_to)
    and (
      v_creator = ''
      or sp.username ilike '%' || v_creator || '%'
      or sp.name ilike '%' || v_creator || '%'
      or sp.email ilike '%' || v_creator || '%'
    )
  order by b.created_at desc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_bookings(text, text, text, timestamptz, timestamptz, text, text, integer, integer) from public, anon;
grant execute on function public.admin_bookings(text, text, text, timestamptz, timestamptz, text, text, integer, integer) to authenticated;

comment on function public.admin_bookings(text, text, text, timestamptz, timestamptz, text, text, integer, integer) is
  'Admin-only booking ledger. p_status in (all|pending|confirmed|completed|cancelled|failed); p_scope in (all|upcoming|past) by slot start time; p_slot_flag in (all|slot_unavailable|normal) where slot_unavailable means the booking failed while its payment was captured (reconciliation-class); p_search matches booking id, session title, buyer email/name or seller; p_creator matches seller identity. The money and pricing columns are the immutable snapshots frozen on the booking. Buyer PII returned admin-authorized; the UI collapses it by default.';

-- ===========================================================================
-- 7. admin_order - detail (adds the pricing snapshot to the payload)
-- ===========================================================================
create or replace function public.admin_order(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_seller public.profiles%rowtype;
  v_buyer public.profiles%rowtype;
  v_item jsonb;
  v_payments jsonb;
  v_ledger jsonb;
  v_withdrawals jsonb;
  v_access jsonb;
  v_sale_at timestamptz;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_id;
  if not found then
    raise exception 'order_not_found' using errcode = '22023';
  end if;

  select * into v_seller from public.profiles where id = v_order.seller_creator_id;
  if v_order.buyer_creator_id is not null then
    select * into v_buyer from public.profiles where id = v_order.buyer_creator_id;
  end if;

  -- Item reference with R10 fallback handled on the client (title may be NULL).
  select jsonb_build_object(
    'product_id', p.id,
    'title', p.title,
    'price', p.price,
    'pricing_type', p.pricing_type,
    'minimum_price', p.minimum_price,
    'suggested_price', p.suggested_price,
    'status', p.status,
    'thumbnail_url', p.thumbnail_url
  ) into v_item
  from public.products p where p.id = v_order.product_id;
  v_item := coalesce(v_item, 'null'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pa.id,
    'razorpay_order_id', pa.razorpay_order_id,
    'razorpay_payment_id', pa.razorpay_payment_id,
    'amount', pa.amount,
    'currency', pa.currency,
    'status', pa.status,
    'verified_at', pa.verified_at,
    'created_at', pa.created_at,
    'updated_at', pa.updated_at
  ) order by pa.created_at asc), '[]'::jsonb) into v_payments
  from public.payments pa
  where pa.reference_type = 'order' and pa.reference_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'type', l.type,
    'amount', l.amount,
    'balance_before', l.balance_before,
    'balance_after', l.balance_after,
    'created_at', l.created_at
  ) order by l.created_at asc), '[]'::jsonb) into v_ledger
  from public.ledger_entries l
  where l.reference_type = 'order' and l.reference_id = p_id;

  select min(created_at) into v_sale_at
    from public.ledger_entries
    where reference_type = 'order' and reference_id = p_id and type = 'sale';
  v_sale_at := coalesce(v_sale_at, v_order.created_at);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id,
    'amount', w.amount,
    'status', w.status,
    'reference_id', w.reference_id,
    'created_at', w.created_at,
    'completed_at', w.completed_at
  ) order by w.created_at asc), '[]'::jsonb) into v_withdrawals
  from public.withdrawals w
  where w.creator_id = v_order.seller_creator_id
    and w.created_at >= v_sale_at;

  select jsonb_build_object(
    'id', pa.id,
    'product_id', pa.product_id,
    'buyer_email', pa.buyer_email,
    'file_path', pa.file_path,
    'created_at', pa.created_at
  ) into v_access
  from public.product_access pa where pa.order_id = p_id;
  v_access := coalesce(v_access, 'null'::jsonb);

  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', v_order.id,
      'product_id', v_order.product_id,
      'seller_creator_id', v_order.seller_creator_id,
      'buyer_creator_id', v_order.buyer_creator_id,
      'buyer_name', v_order.buyer_name,
      'buyer_email', v_order.buyer_email,
      'gross_amount', round(v_order.gross_amount, 2),
      'commission_rate', v_order.commission_rate,
      'commission_amount', coalesce(round(v_order.commission_amount, 2), 0),
      'transaction_fee_rate', v_order.transaction_fee_rate,
      'transaction_fee_amount', coalesce(round(v_order.transaction_fee_amount, 2), 0),
      'creator_net_amount', coalesce(round(v_order.creator_net_amount, 2), 0),
      'fee_config_version', v_order.fee_config_version,
      'pricing_type', v_order.pricing_type,
      'priced_fixed_amount', v_order.priced_fixed_amount,
      'priced_minimum_amount', v_order.priced_minimum_amount,
      'priced_suggested_amount', v_order.priced_suggested_amount,
      'customer_selected_amount', v_order.customer_selected_amount,
      'is_free', v_order.is_free,
      'status', v_order.status,
      'created_at', v_order.created_at,
      'updated_at', v_order.updated_at
    ),
    'item', v_item,
    'seller', jsonb_build_object(
      'id', v_seller.id,
      'username', v_seller.username,
      'name', v_seller.name,
      'email', v_seller.email
    ),
    'buyer', jsonb_build_object(
      'id', v_buyer.id,
      'username', v_buyer.username,
      'name', v_buyer.name,
      'email', v_buyer.email
    ),
    'payments', v_payments,
    'ledger_entries', v_ledger,
    'withdrawals', v_withdrawals,
    'product_access', v_access
  );
end;
$$;

revoke all on function public.admin_order(uuid) from public, anon;
grant execute on function public.admin_order(uuid) to authenticated;

comment on function public.admin_order(uuid) is
  'Admin-only order detail: full snapshot economics including the immutable pricing snapshot, item reference (title NULL when deleted -> (deleted item)), seller/buyer identity, the paired payment(s), append-only ledger entries for the sale/adjustment, the seller pooled withdrawal hops created at/after the sale credit, and the product_access delivery record. Raises order_not_found (22023).';

-- ===========================================================================
-- 8. admin_booking - detail (adds the pricing snapshot to the payload)
-- ===========================================================================
create or replace function public.admin_booking(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_seller public.profiles%rowtype;
  v_buyer public.profiles%rowtype;
  v_session jsonb;
  v_slot jsonb;
  v_payments jsonb;
  v_ledger jsonb;
  v_withdrawals jsonb;
  v_paid boolean := false;
  v_refund_required boolean := false;
  v_sale_at timestamptz;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings where id = p_id;
  if not found then
    raise exception 'booking_not_found' using errcode = '22023';
  end if;

  select * into v_seller from public.profiles where id = v_booking.seller_creator_id;
  if v_booking.buyer_creator_id is not null then
    select * into v_buyer from public.profiles where id = v_booking.buyer_creator_id;
  end if;

  select jsonb_build_object(
    'id', s.id,
    'title', s.title,
    'duration_minutes', s.duration_minutes,
    'price', s.price,
    'pricing_type', s.pricing_type,
    'minimum_price', s.minimum_price,
    'suggested_price', s.suggested_price,
    'status', s.status
  ) into v_session
  from public.sessions s where s.id = v_booking.session_id;
  v_session := coalesce(v_session, 'null'::jsonb);

  select jsonb_build_object(
    'id', sl.id,
    'start_time', sl.start_time,
    'end_time', sl.end_time,
    'status', sl.status
  ) into v_slot
  from public.session_slots sl where sl.id = v_booking.slot_id;
  v_slot := coalesce(v_slot, 'null'::jsonb);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pa.id,
    'razorpay_order_id', pa.razorpay_order_id,
    'razorpay_payment_id', pa.razorpay_payment_id,
    'amount', pa.amount,
    'currency', pa.currency,
    'status', pa.status,
    'verified_at', pa.verified_at,
    'created_at', pa.created_at,
    'updated_at', pa.updated_at
  ) order by pa.created_at asc), '[]'::jsonb) into v_payments
  from public.payments pa
  where pa.reference_type = 'booking' and pa.reference_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'type', l.type,
    'amount', l.amount,
    'balance_before', l.balance_before,
    'balance_after', l.balance_after,
    'created_at', l.created_at
  ) order by l.created_at asc), '[]'::jsonb) into v_ledger
  from public.ledger_entries l
  where l.reference_type = 'booking' and l.reference_id = p_id;

  -- Flags from immutable payment rows: paid = money captured (or since
  -- refunded); refund_required = currently captured, not yet refunded.
  select exists (
    select 1 from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = p_id
      and pa.status in ('captured', 'refunded')
  ) into v_paid;
  select exists (
    select 1 from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = p_id
      and pa.status = 'captured'
  ) into v_refund_required;

  select min(created_at) into v_sale_at
    from public.ledger_entries
    where reference_type = 'booking' and reference_id = p_id and type = 'sale';
  v_sale_at := coalesce(v_sale_at, v_booking.created_at);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id,
    'amount', w.amount,
    'status', w.status,
    'reference_id', w.reference_id,
    'created_at', w.created_at,
    'completed_at', w.completed_at
  ) order by w.created_at asc), '[]'::jsonb) into v_withdrawals
  from public.withdrawals w
  where w.creator_id = v_booking.seller_creator_id
    and w.created_at >= v_sale_at;

  return jsonb_build_object(
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'session_id', v_booking.session_id,
      'slot_id', v_booking.slot_id,
      'seller_creator_id', v_booking.seller_creator_id,
      'buyer_creator_id', v_booking.buyer_creator_id,
      'buyer_name', v_booking.buyer_name,
      'buyer_email', v_booking.buyer_email,
      'gross_amount', round(v_booking.gross_amount, 2),
      'commission_rate', v_booking.commission_rate,
      'commission_amount', coalesce(round(v_booking.commission_amount, 2), 0),
      'transaction_fee_rate', v_booking.transaction_fee_rate,
      'transaction_fee_amount', coalesce(round(v_booking.transaction_fee_amount, 2), 0),
      'creator_net_amount', coalesce(round(v_booking.creator_net_amount, 2), 0),
      'fee_config_version', v_booking.fee_config_version,
      'pricing_type', v_booking.pricing_type,
      'priced_fixed_amount', v_booking.priced_fixed_amount,
      'priced_minimum_amount', v_booking.priced_minimum_amount,
      'priced_suggested_amount', v_booking.priced_suggested_amount,
      'customer_selected_amount', v_booking.customer_selected_amount,
      'is_free', v_booking.is_free,
      'meeting_link', v_booking.meeting_link,
      'cancel_reason', v_booking.cancel_reason,
      'cancelled_at', v_booking.cancelled_at,
      'completion_notes', v_booking.completion_notes,
      'status', v_booking.status,
      'created_at', v_booking.created_at,
      'updated_at', v_booking.updated_at
    ),
    'session', v_session,
    'slot', v_slot,
    'seller', jsonb_build_object(
      'id', v_seller.id,
      'username', v_seller.username,
      'name', v_seller.name,
      'email', v_seller.email
    ),
    'buyer', jsonb_build_object(
      'id', v_buyer.id,
      'username', v_buyer.username,
      'name', v_buyer.name,
      'email', v_buyer.email
    ),
    'payments', v_payments,
    'ledger_entries', v_ledger,
    'withdrawals', v_withdrawals,
    'meeting_link', v_booking.meeting_link,
    'flags', jsonb_build_object(
      'paid', v_paid,
      'slot_unavailable', (v_booking.status = 'failed' and v_paid),
      'refund_required', v_refund_required
    )
  );
end;
$$;

revoke all on function public.admin_booking(uuid) from public, anon;
grant execute on function public.admin_booking(uuid) to authenticated;

comment on function public.admin_booking(uuid) is
  'Admin-only booking detail: full snapshot economics including the immutable pricing snapshot, session reference (title NULL when deleted), slot, seller/buyer identity, payments, append-only ledger entries, pooled withdrawal hops, meeting link and lifecycle flags (paid / slot_unavailable / refund_required). Raises booking_not_found (22023).';
