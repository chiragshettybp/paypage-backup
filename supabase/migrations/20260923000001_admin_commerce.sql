-- ============================================================================
-- PayPage — Admin Phase 8: Orders & Bookings commerce module
--
-- Full platform order/booking visibility + trace chains + buyer cohort +
-- booking lifecycle operations (architecture §18.4). The first place real
-- money history is displayed.
--
-- Reads (READ-class):
--   admin_orders(...)            — searchable/filterable order ledger
--   admin_order(p_id)            — order detail: order + item (R10 fallback) +
--                                  payments + ledger + pooled withdrawals +
--                                  product_access (full buyer PII, detail only)
--   admin_order_cohorts(...)     — buyer cohort aggregates (derived, labeled)
--   admin_bookings(...)          — searchable/filterable booking ledger with
--                                  scope + slot_unavailable flag filters
--   admin_booking(p_id)          — booking detail: booking + session (R10) +
--                                  slot + payments + ledger + meeting_link +
--                                  lifecycle flags
--
-- Lifecycle writes (OP-class: is_admin + PIN + audit):
--   admin_confirm_booking / admin_cancel_booking / admin_complete_booking
--
-- Decisions recorded here:
--  * The architecture assumes `bookings.meeting_link` (arch §18.4: "Completed
--    bookings have meeting_link"); it and the cancellation fields did not
--    exist in the schema, so this migration adds them (nullable — nothing
--    writes them yet; the creator capture flow will set them). The module
--    exposes meeting_link and renders an honest empty state when absent.
--  * The phase contract names `p_page`/`p_limit` for the list RPCs, so this
--    module uses page-number + page-size (offset = p_page * p_limit) rather
--    than the p_limit/p_offset convention of earlier phases.
--  * Refunds are deliberately OUT of scope (Phase 9, single Payments entry
--    point): cancelling a paid booking returns refund_required + payment_id
--    so the UI can link out instead of touching the ledger.
--  * Trace chains render the "withdrawal" hop as the seller's withdrawal
--    reservations created at/after this sale's ledger credit (pooled funds —
--    the only deterministic link available from immutable rows).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. bookings: meeting + cancellation surface (documented but absent)
-- ----------------------------------------------------------------------------
alter table public.bookings
  add column if not exists meeting_link text,
  add column if not exists cancel_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists completion_notes text;

comment on column public.bookings.meeting_link is
  'Meeting/join URL for a confirmed or completed 1:1 session. Captured by the creator flow; Admin displays it on the booking detail page only.';
comment on column public.bookings.cancel_reason is
  'Required operator-facing reason recorded when an admin cancels a booking.';
comment on column public.bookings.cancelled_at is
  'Timestamp of the admin cancellation.';
comment on column public.bookings.completion_notes is
  'Optional admin notes attached when completing a booking (audited alongside the status change).';

-- ----------------------------------------------------------------------------
-- 1. READ RPC: order ledger (search / status / payment status / date / creator)
-- ----------------------------------------------------------------------------
create or replace function public.admin_orders(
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
    or o.buyer_name ilike '%' || v_search || '%'
    or sp.username ilike '%' || v_search || '%'
    or sp.name ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or o.status = p_status)
    and (
      p_payment_status is null or p_payment_status = 'all'
      or pp.payment_status = p_payment_status
    )
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at <= p_to)
    and (
      v_creator = ''
      or sp.username ilike '%' || v_creator || '%'
      or sp.name ilike '%' || v_creator || '%'
      or sp.email ilike '%' || v_creator || '%'
    )
  order by o.created_at desc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) from public, anon;
grant execute on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) to authenticated;

comment on function public.admin_orders(text, text, text, timestamptz, timestamptz, text, integer, integer) is
  'Admin-only order ledger. p_status in (all|pending|paid|failed|refunded); p_payment_status in (all|created|pending|authorized|captured|failed|refunded) matches the latest linked payment; p_search matches order id, item title, buyer email/name or seller username/name; p_creator matches seller username/name/email; p_from/p_to bound created_at. Buyer PII is returned (admin-authorized) — the UI collapses it by default.';

-- ----------------------------------------------------------------------------
-- 2. READ RPC: order detail (full trace: item + payments + ledger + withdrawal)
-- ----------------------------------------------------------------------------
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

  -- Withdrawal hop: the seller's reservations created at/after this sale's
  -- ledger credit (pooled funds — deterministic from immutable rows).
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
  'Admin-only order detail: full snapshot economics, item reference (title NULL when deleted -> (deleted item)), seller/buyer identity, the paired payment(s), append-only ledger entries for the sale/adjustment, the seller''s pooled withdrawal hops created at/after the sale credit, and the product_access delivery record. Raises order_not_found (22023).';

-- ----------------------------------------------------------------------------
-- 3. READ RPC: buyer cohorts (derived, labeled — orders only)
-- ----------------------------------------------------------------------------
create or replace function public.admin_order_cohorts(
  p_search text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator text default null,
  p_limit integer default 10
)
returns table (
  buyer_email text,
  buyer_name text,
  orders_count bigint,
  paid_orders_count bigint,
  refunded_count bigint,
  gross_total numeric(12,2),
  first_order_at timestamptz,
  last_order_at timestamptz,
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
  v_limit integer := least(greatest(coalesce(p_limit, 10), 1), 100);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    max(o.buyer_email) as buyer_email,
    max(o.buyer_name) as buyer_name,
    count(*) as orders_count,
    count(*) filter (where o.status = 'paid') as paid_orders_count,
    count(*) filter (where o.status = 'refunded') as refunded_count,
    round(coalesce(sum(o.gross_amount), 0)::numeric(12,2), 2) as gross_total,
    min(o.created_at) as first_order_at,
    max(o.created_at) as last_order_at,
    count(*) over () as total_count
  from public.orders o
  left join public.profiles sp on sp.id = o.seller_creator_id
  where (
    v_search = ''
    or o.buyer_email ilike '%' || v_search || '%'
    or o.buyer_name ilike '%' || v_search || '%'
  )
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at <= p_to)
    and (
      v_creator = ''
      or sp.username ilike '%' || v_creator || '%'
      or sp.name ilike '%' || v_creator || '%'
      or sp.email ilike '%' || v_creator || '%'
    )
  group by lower(o.buyer_email)
  order by gross_total desc
  limit v_limit;
end;
$$;

revoke all on function public.admin_order_cohorts(text, timestamptz, timestamptz, text, integer) from public, anon;
grant execute on function public.admin_order_cohorts(text, timestamptz, timestamptz, text, integer) to authenticated;

comment on function public.admin_order_cohorts(text, timestamptz, timestamptz, text, integer) is
  'Admin-only buyer-cohort aggregates grouped by normalized buyer email: order count, paid count, refunded count, gross total (from fee-snapshot columns — derived), first/last purchase. Buyer PII returned admin-authorized; the UI labels the panel DERIVED.';

-- ----------------------------------------------------------------------------
-- 4. READ RPC: booking ledger (search / status / scope / date / slot flag)
-- ----------------------------------------------------------------------------
create or replace function public.admin_bookings(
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
  'Admin-only booking ledger. p_status in (all|pending|confirmed|completed|cancelled|failed); p_scope in (all|upcoming|past) by slot start time; p_slot_flag in (all|slot_unavailable|normal) where slot_unavailable means the booking failed while its payment was captured (reconciliation-class); p_search matches booking id, session title, buyer email/name or seller; p_creator matches seller identity. Buyer PII returned admin-authorized; the UI collapses it by default.';

-- ----------------------------------------------------------------------------
-- 5. READ RPC: booking detail (slot + meeting logistics + lifecycle flags)
-- ----------------------------------------------------------------------------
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
  'Admin-only booking detail: full snapshot economics, session reference (title NULL when deleted), slot, seller/buyer identity, payments, append-only ledger entries, pooled withdrawal hops, meeting link and lifecycle flags (paid / slot_unavailable / refund_required). Raises booking_not_found (22023).';

-- ----------------------------------------------------------------------------
-- 6. OP WRITE: confirm a pending booking (PIN + audit, idempotent)
--    Locks a reserved slot so it can never be double-booked. No ledger
--    movement: money only ever moves on captured payments (Phase 9 refund).
-- ----------------------------------------------------------------------------
create or replace function public.admin_confirm_booking(
  p_booking_id uuid,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'booking_not_found');
  end if;

  if v_booking.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'confirmed');
  end if;

  if v_booking.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_booking.status);
  end if;

  if v_booking.slot_id is not null then
    update public.session_slots set status = 'booked'
      where id = v_booking.slot_id and status = 'reserved';
  end if;

  update public.bookings set status = 'confirmed' where id = p_booking_id;

  perform public.admin_audit(
    'admin.booking.confirm', 'booking', p_booking_id,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_booking.status),
      'after', jsonb_build_object('status', 'confirmed')
    )
  );

  return jsonb_build_object('ok', true, 'status', 'confirmed');
end;
$$;

revoke all on function public.admin_confirm_booking(uuid, text) from public, anon;
grant execute on function public.admin_confirm_booking(uuid, text) to authenticated;

comment on function public.admin_confirm_booking(uuid, text) is
  'Admin OP write: pending -> confirmed (reserves the booked slot atomically). PIN token required; appends admin.booking.confirm audit in the same transaction. Idempotent replays return unchanged. No ledger movement — money moves only via captured payments.';

-- ----------------------------------------------------------------------------
-- 7. OP WRITE: cancel a booking with a required reason (PIN + audit).
--    Frees the slot. NEVER touches the ledger: a paid cancellation returns
--    refund_required + payment_id so the operator links out to the single
--    Payments refund entry point (Phase 9).
-- ----------------------------------------------------------------------------
create or replace function public.admin_cancel_booking(
  p_booking_id uuid,
  p_reason text,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_paid boolean := false;
  v_refund_required boolean := false;
  v_payment_id uuid;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if v_reason is null then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'booking_not_found');
  end if;

  if v_booking.status = 'cancelled' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'cancelled');
  end if;

  -- Terminal states cannot be cancelled. `failed` points at a reconciliation
  -- issue (e.g. slot_unavailable) that is resolved through the Payments module.
  if v_booking.status not in ('pending', 'confirmed') then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_booking.status);
  end if;

  select exists (
    select 1 from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = p_booking_id
      and pa.status in ('captured', 'refunded')
  ), exists (
    select 1 from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = p_booking_id
      and pa.status = 'captured'
  ), (
    select pa.id from public.payments pa
    where pa.reference_type = 'booking' and pa.reference_id = p_booking_id
      and pa.status = 'captured'
    order by pa.created_at desc
    limit 1
  )
  into v_paid, v_refund_required, v_payment_id;

  if v_booking.slot_id is not null then
    update public.session_slots set status = 'available'
      where id = v_booking.slot_id and status in ('reserved', 'booked');
  end if;

  update public.bookings
    set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now()
  where id = p_booking_id;

  perform public.admin_audit(
    'admin.booking.cancel', 'booking', p_booking_id,
    jsonb_build_object(
      'reason', v_reason,
      'before', jsonb_build_object('status', v_booking.status),
      'after', jsonb_build_object('status', 'cancelled'),
      'paid', v_paid,
      'refund_required', v_refund_required,
      'payment_id', v_payment_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'cancelled',
    'refund_required', v_refund_required,
    'payment_id', v_payment_id
  );
end;
$$;

revoke all on function public.admin_cancel_booking(uuid, text, text) from public, anon;
grant execute on function public.admin_cancel_booking(uuid, text, text) to authenticated;

comment on function public.admin_cancel_booking(uuid, text, text) is
  'Admin OP write: pending/confirmed -> cancelled with a mandatory reason; frees a reserved/booked slot; appends admin.booking.cancel audit. A PAID cancellation never auto-credits the ledger — it returns refund_required + payment_id so the operator uses the single Payments refund entry point (Phase 9).';

-- ----------------------------------------------------------------------------
-- 8. OP WRITE: complete a pending/confirmed booking (PIN + audit, idempotent).
--    Mirrors the existing complete_booking semantics (lifecycle only — no
--    ledger movement) with an optional admin note.
-- ----------------------------------------------------------------------------
create or replace function public.admin_complete_booking(
  p_booking_id uuid,
  p_pin_token text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'booking_not_found');
  end if;

  if v_booking.status = 'completed' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'completed');
  end if;

  if v_booking.status not in ('pending', 'confirmed') then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_booking.status);
  end if;

  update public.bookings
    set status = 'completed',
        completion_notes = coalesce(v_notes, completion_notes)
  where id = p_booking_id;

  perform public.admin_audit(
    'admin.booking.complete', 'booking', p_booking_id,
    jsonb_build_object(
      'notes', v_notes,
      'before', jsonb_build_object('status', v_booking.status),
      'after', jsonb_build_object('status', 'completed')
    )
  );

  return jsonb_build_object('ok', true, 'status', 'completed');
end;
$$;

revoke all on function public.admin_complete_booking(uuid, text, text) from public, anon;
grant execute on function public.admin_complete_booking(uuid, text, text) to authenticated;

comment on function public.admin_complete_booking(uuid, text, text) is
  'Admin OP write: pending/confirmed -> completed (session delivered), optional note recorded on the row + audit. PIN token required; idempotent replays return unchanged. Lifecycle only — no ledger movement.';

commit;