-- ============================================================================
-- PayPage — Financial Engine + Earnings / Orders / Bookings (Phase 7)
--
-- Adds:
--   1. platform_fee_split()          — the single server-side Fee Engine.
--   2. creator_balance_summary()     — derived (available/pending/total) + ledger
--                                      invariant audit. Never a stored number.
--   3. creator_transactions()        — ledger history with per-sale snapshot
--                                      breakdown (gross/commission/fee/net).
--   4. creator_orders()              — enriched seller/buyer order rows
--                                      (item + counterparty @username).
--   5. creator_bookings()            — enriched seller/buyer booking rows
--                                      (session + slot + counterparty).
--   6. complete_booking()            — seller-only confirmed -> completed.
--
-- Everything here is read-only unless explicitly a lifecycle action. Financial
-- rows are never mutated: balances derive from the append-only ledger.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Fee Engine (final form)
--    The one shared server-side function used by the capture path. Reads
--    platform_settings and returns the exact split that gets snapshotted onto
--    the order/booking row (and therefore onto the NET ledger credit).
-- ----------------------------------------------------------------------------
create or replace function public.platform_fee_split(p_gross numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_settings public.platform_settings%rowtype;
  v_gross numeric(12,2) := round(coalesce(p_gross, 0), 2);
  v_commission numeric(12,2);
  v_txn numeric(12,2);
  v_net numeric(12,2);
begin
  select * into v_settings from public.platform_settings where id = 1;
  v_commission := round(v_gross * v_settings.commission_rate / 100, 2);
  v_txn := round(v_gross * v_settings.transaction_fee_rate / 100, 2);
  v_net := round(v_gross - v_commission - v_txn, 2);
  return jsonb_build_object(
    'gross', v_gross,
    'commission_rate', v_settings.commission_rate,
    'commission_amount', v_commission,
    'transaction_fee_rate', v_settings.transaction_fee_rate,
    'transaction_fee_amount', v_txn,
    'creator_net', v_net,
    'config_version', v_settings.version
  );
end;
$$;

revoke all on function public.platform_fee_split(numeric) from public, anon;
grant execute on function public.platform_fee_split(numeric) to authenticated, service_role;

comment on function public.platform_fee_split(numeric) is
  'The single source of commission/transaction-fee math. Gross in -> snapshot split out.';

-- ----------------------------------------------------------------------------
-- 1a. Rebuild confirm_payment_capture to use the shared Fee Engine.
--     Behaviour is otherwise identical to migration 0003.
-- ----------------------------------------------------------------------------
create or replace function public.confirm_payment_capture(
  p_payment_id uuid,
  p_razorpay_payment_id text,
  p_razorpay_order_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_booking public.bookings%rowtype;
  v_creator_id uuid;
  v_slot_id uuid;
  v_slot_updated integer;
  v_split jsonb;
  v_creator_net numeric(12,2);
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
  v_file_path text;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('ok', true, 'already_captured', true, 'status', 'refunded',
      'reference_type', v_payment.reference_type, 'reference_id', v_payment.reference_id);
  end if;

  if v_payment.status = 'captured' then
    return jsonb_build_object('ok', true, 'already_captured', true, 'status', 'captured',
      'reference_type', v_payment.reference_type, 'reference_id', v_payment.reference_id);
  end if;

  if v_payment.reference_type = 'order' then
    select * into v_order from public.orders where id = v_payment.reference_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'order_not_found');
    end if;
    v_creator_id := v_order.seller_creator_id;
  else
    select * into v_booking from public.bookings where id = v_payment.reference_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'booking_not_found');
    end if;
    v_creator_id := v_booking.seller_creator_id;
    v_slot_id := v_booking.slot_id;
  end if;

  -- Server-authoritative fee snapshot via the shared Fee Engine.
  v_split := public.platform_fee_split(v_payment.amount);
  v_creator_net := (v_split ->> 'creator_net')::numeric(12,2);

  if v_payment.reference_type = 'order' then
    update public.orders set
      status = 'paid',
      commission_rate = (v_split ->> 'commission_rate')::numeric(5,2),
      commission_amount = (v_split ->> 'commission_amount')::numeric(12,2),
      transaction_fee_rate = (v_split ->> 'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = (v_split ->> 'transaction_fee_amount')::numeric(12,2),
      creator_net_amount = v_creator_net,
      fee_config_version = (v_split ->> 'config_version')::integer
    where id = v_order.id;

    select p.file_path into v_file_path from public.products p where p.id = v_order.product_id;

    insert into public.product_access (order_id, product_id, creator_id, buyer_creator_id, buyer_email, file_path)
    values (v_order.id, v_order.product_id, v_order.seller_creator_id, v_order.buyer_creator_id, v_order.buyer_email, v_file_path)
    on conflict (order_id) do nothing;
  else
    -- Atomic slot lock: only one buyer can move available -> booked.
    update public.session_slots set status = 'booked'
      where id = v_slot_id and status = 'available';
    get diagnostics v_slot_updated = row_count;

    if v_slot_updated = 0 then
      -- Payment captured but the slot was taken: never credit, flag for refund.
      update public.bookings set status = 'failed' where id = v_booking.id;
      update public.payments set
        status = 'captured',
        razorpay_payment_id = p_razorpay_payment_id,
        razorpay_order_id = coalesce(p_razorpay_order_id, razorpay_order_id),
        verified_at = now()
      where id = p_payment_id;
      return jsonb_build_object('ok', true, 'slot_unavailable', true, 'status', 'captured',
        'reference_type', 'booking', 'reference_id', v_booking.id);
    end if;

    update public.bookings set
      status = 'confirmed',
      commission_rate = (v_split ->> 'commission_rate')::numeric(5,2),
      commission_amount = (v_split ->> 'commission_amount')::numeric(12,2),
      transaction_fee_rate = (v_split ->> 'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = (v_split ->> 'transaction_fee_amount')::numeric(12,2),
      creator_net_amount = v_creator_net,
      fee_config_version = (v_split ->> 'config_version')::integer
    where id = v_booking.id;
  end if;

  -- Append-only NET ledger credit. Serialise per creator to keep balances exact.
  perform pg_advisory_xact_lock(hashtextextended(v_creator_id::text, 0));

  select coalesce(sum(amount), 0) into v_balance_before
    from public.ledger_entries where creator_id = v_creator_id;
  v_balance_after := round(v_balance_before + v_creator_net, 2);

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (v_creator_id, 'sale', v_creator_net, v_payment.reference_type, v_payment.reference_id,
     v_balance_before, v_balance_after);

  update public.payments set
    status = 'captured',
    razorpay_payment_id = p_razorpay_payment_id,
    razorpay_order_id = coalesce(p_razorpay_order_id, razorpay_order_id),
    verified_at = now()
  where id = p_payment_id;

  return jsonb_build_object(
    'ok', true,
    'already_captured', false,
    'status', 'captured',
    'reference_type', v_payment.reference_type,
    'reference_id', v_payment.reference_id,
    'creator_net_amount', v_creator_net
  );
end;
$$;

revoke all on function public.confirm_payment_capture(uuid, text, text) from public, anon, authenticated;
grant execute on function public.confirm_payment_capture(uuid, text, text) to service_role;

-- ----------------------------------------------------------------------------
-- 2. Creator balance summary (derived — never stored)
--    available  = sum(ledger.amount)                         (already NET)
--    total_earned = sum(ledger.amount where type = 'sale')   (already NET)
--    pending    = projected NET of in-flight (pending) orders/bookings
--    invariant_ok = every entry satisfies balance_after = balance_before + amount
-- ----------------------------------------------------------------------------
create or replace function public.creator_balance_summary(p_creator uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_available numeric(12,2);
  v_total_earned numeric(12,2);
  v_pending_orders numeric(12,2);
  v_pending_bookings numeric(12,2);
  v_invariant_ok boolean;
  v_currency text;
begin
  if not (p_creator = auth.uid() or public.is_admin()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select coalesce(sum(l.amount), 0) into v_available
    from public.ledger_entries l where l.creator_id = p_creator;

  select coalesce(sum(l.amount), 0) into v_total_earned
    from public.ledger_entries l
    where l.creator_id = p_creator and l.type = 'sale';

  select coalesce(sum((public.platform_fee_split(o.gross_amount) ->> 'creator_net')::numeric), 0)
    into v_pending_orders
    from public.orders o
    where o.seller_creator_id = p_creator and o.status = 'pending';

  select coalesce(sum((public.platform_fee_split(b.gross_amount) ->> 'creator_net')::numeric), 0)
    into v_pending_bookings
    from public.bookings b
    where b.seller_creator_id = p_creator and b.status = 'pending';

  select not exists (
    select 1 from public.ledger_entries l
    where l.creator_id = p_creator
      and l.balance_after <> round(l.balance_before + l.amount, 2)
  ) into v_invariant_ok;

  select currency into v_currency from public.platform_settings where id = 1;

  return jsonb_build_object(
    'available', round(v_available, 2),
    'pending', round(v_pending_orders + v_pending_bookings, 2),
    'total_earned', round(v_total_earned, 2),
    'invariant_ok', coalesce(v_invariant_ok, true),
    'currency', coalesce(v_currency, 'INR')
  );
end;
$$;

revoke all on function public.creator_balance_summary(uuid) from public, anon;
grant execute on function public.creator_balance_summary(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Creator transaction history (ledger + per-sale snapshot breakdown)
-- ----------------------------------------------------------------------------
create or replace function public.creator_transactions(
  p_creator uuid,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  type text,
  amount numeric,
  reference_type text,
  reference_id uuid,
  balance_before numeric,
  balance_after numeric,
  created_at timestamptz,
  item_title text,
  gross_amount numeric,
  commission_rate numeric,
  commission_amount numeric,
  transaction_fee_rate numeric,
  transaction_fee_amount numeric,
  creator_net_amount numeric,
  withdrawal_status text,
  failure_reason text,
  razorpay_payout_id text,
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
  if not (p_creator = auth.uid() or public.is_admin()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    l.id,
    l.type,
    l.amount,
    l.reference_type,
    l.reference_id,
    l.balance_before,
    l.balance_after,
    l.created_at,
    coalesce(pr.title, se.title) as item_title,
    coalesce(o.gross_amount, b.gross_amount) as gross_amount,
    coalesce(o.commission_rate, b.commission_rate) as commission_rate,
    coalesce(o.commission_amount, b.commission_amount) as commission_amount,
    coalesce(o.transaction_fee_rate, b.transaction_fee_rate) as transaction_fee_rate,
    coalesce(o.transaction_fee_amount, b.transaction_fee_amount) as transaction_fee_amount,
    coalesce(o.creator_net_amount, b.creator_net_amount) as creator_net_amount,
    w.status as withdrawal_status,
    w.failure_reason,
    l.razorpay_payout_id,
    count(*) over () as total_count
  from public.ledger_entries l
  left join public.orders o
    on l.reference_type = 'order' and o.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.bookings b
    on l.reference_type = 'booking' and b.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.products pr on pr.id = o.product_id
  left join public.sessions se on se.id = b.session_id
  left join public.withdrawals w
    on l.reference_type = 'withdrawal' and w.id = l.reference_id
  where l.creator_id = p_creator
  order by l.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.creator_transactions(uuid, integer, integer) from public, anon;
grant execute on function public.creator_transactions(uuid, integer, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. Enriched orders (seller or buyer)
-- ----------------------------------------------------------------------------
create or replace function public.creator_orders(
  p_creator uuid,
  p_role text default 'seller',
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  product_id uuid,
  product_title text,
  product_thumbnail_url text,
  seller_creator_id uuid,
  seller_username text,
  buyer_creator_id uuid,
  buyer_username text,
  buyer_name text,
  buyer_email text,
  gross_amount numeric,
  commission_rate numeric,
  commission_amount numeric,
  transaction_fee_rate numeric,
  transaction_fee_amount numeric,
  creator_net_amount numeric,
  fee_config_version integer,
  status text,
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
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not (p_creator = auth.uid() or public.is_admin()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_role not in ('seller', 'buyer') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  return query
  select
    o.id,
    o.product_id,
    pr.title,
    pr.thumbnail_url,
    o.seller_creator_id,
    sp.username,
    o.buyer_creator_id,
    bp.username,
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
    o.created_at,
    o.updated_at,
    count(*) over () as total_count
  from public.orders o
  left join public.products pr on pr.id = o.product_id
  left join public.profiles sp on sp.id = o.seller_creator_id
  left join public.profiles bp on bp.id = o.buyer_creator_id
  where
    (case when p_role = 'seller' then o.seller_creator_id else o.buyer_creator_id end) = p_creator
    and (p_status is null or p_status = 'all' or o.status = p_status)
  order by o.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.creator_orders(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.creator_orders(uuid, text, text, integer, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Enriched bookings (seller or buyer, upcoming/past/all)
-- ----------------------------------------------------------------------------
create or replace function public.creator_bookings(
  p_creator uuid,
  p_role text default 'seller',
  p_status text default null,
  p_scope text default 'all',
  p_limit integer default 20,
  p_offset integer default 0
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
  buyer_creator_id uuid,
  buyer_username text,
  buyer_name text,
  buyer_email text,
  gross_amount numeric,
  commission_rate numeric,
  commission_amount numeric,
  transaction_fee_rate numeric,
  transaction_fee_amount numeric,
  creator_net_amount numeric,
  fee_config_version integer,
  status text,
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
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not (p_creator = auth.uid() or public.is_admin()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_role not in ('seller', 'buyer') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if p_scope not in ('all', 'upcoming', 'past') then
    raise exception 'invalid_scope' using errcode = '22023';
  end if;

  return query
  select
    b.id,
    b.session_id,
    b.slot_id,
    se.title,
    se.duration_minutes,
    sl.start_time,
    sl.end_time,
    b.seller_creator_id,
    sp.username,
    b.buyer_creator_id,
    bp.username,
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
    b.created_at,
    b.updated_at,
    count(*) over () as total_count
  from public.bookings b
  left join public.sessions se on se.id = b.session_id
  left join public.session_slots sl on sl.id = b.slot_id
  left join public.profiles sp on sp.id = b.seller_creator_id
  left join public.profiles bp on bp.id = b.buyer_creator_id
  where
    (case when p_role = 'seller' then b.seller_creator_id else b.buyer_creator_id end) = p_creator
    and (p_status is null or p_status = 'all' or b.status = p_status)
    and (
      p_scope = 'all'
      or (p_scope = 'upcoming' and sl.start_time is not null and sl.start_time >= now())
      or (p_scope = 'past' and (sl.start_time is null or sl.start_time < now()))
    )
  order by
    case when p_scope = 'upcoming' then sl.start_time end asc nulls last,
    case when p_scope <> 'upcoming' then coalesce(sl.start_time, b.created_at) end desc nulls last
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.creator_bookings(uuid, text, text, text, integer, integer) from public, anon;
grant execute on function public.creator_bookings(uuid, text, text, text, integer, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 6. complete_booking — seller marks a confirmed session as completed.
--    Lifecycle only: no ledger movement, status change is validated.
-- ----------------------------------------------------------------------------
create or replace function public.complete_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings%rowtype;
  v_start timestamptz;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'booking_not_found');
  end if;

  if v_booking.seller_creator_id <> auth.uid() and public.is_admin() is false then
    return jsonb_build_object('ok', false, 'error', 'not_authorized');
  end if;

  if v_booking.status = 'completed' then
    return jsonb_build_object('ok', true, 'already', true, 'status', 'completed');
  end if;

  if v_booking.status <> 'confirmed' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_booking.status);
  end if;

  select sl.start_time into v_start from public.session_slots sl where sl.id = v_booking.slot_id;
  if v_start is not null and v_start > now() then
    return jsonb_build_object('ok', false, 'error', 'too_early');
  end if;

  update public.bookings set status = 'completed' where id = p_booking_id;
  return jsonb_build_object('ok', true, 'status', 'completed');
end;
$$;

revoke all on function public.complete_booking(uuid) from public, anon;
grant execute on function public.complete_booking(uuid) to authenticated, service_role;

commit;
