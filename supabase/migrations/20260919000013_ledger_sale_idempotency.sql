-- ============================================================================
-- PayPage — Ledger sale idempotency (fix duplicate NET credits)
--
-- Root cause: confirm_payment_capture could run concurrently (verify-payment
-- from CheckoutPage + verify retry from PaymentSuccessPage + razorpay-webhook
-- payment.captured) for the same payment. The status check alone cannot stop
-- two in-flight transactions, and ledger_entries had no uniqueness guard, so
-- one paid order could produce two 'sale' rows (double earnings/balance).
--
-- This migration:
--   1. De-duplicates existing 'sale' rows (keep earliest per reference).
--   2. Adds a partial unique index: one 'sale' credit per order/booking.
--   3. Rebuilds confirm_payment_capture to treat a unique violation as
--      already_captured (idempotent) instead of double-crediting.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. De-duplicate existing sale rows (keep earliest per reference)
-- ----------------------------------------------------------------------------
delete from public.ledger_entries a
using public.ledger_entries b
where a.type = 'sale'
  and b.type = 'sale'
  and a.reference_type is not distinct from b.reference_type
  and a.reference_id is not distinct from b.reference_id
  and a.id <> b.id
  and a.created_at > b.created_at;

-- ----------------------------------------------------------------------------
-- 2. One sale credit per order/booking, forever
-- ----------------------------------------------------------------------------
create unique index if not exists ledger_sale_reference_unique
  on public.ledger_entries (reference_type, reference_id)
  where type = 'sale';

-- ----------------------------------------------------------------------------
-- 3. Harden confirm_payment_capture (unique violation => already captured)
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

  begin
    insert into public.ledger_entries
      (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
    values
      (v_creator_id, 'sale', v_creator_net, v_payment.reference_type, v_payment.reference_id,
       v_balance_before, v_balance_after);
  exception when unique_violation then
    -- A concurrent confirm already credited this order/booking. Treat as
    -- idempotent success so retries/webhook replays can never double-credit.
    update public.payments set
      status = 'captured',
      razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
      razorpay_order_id = coalesce(p_razorpay_order_id, razorpay_order_id),
      verified_at = coalesce(verified_at, now())
    where id = p_payment_id and status <> 'captured';
    return jsonb_build_object('ok', true, 'already_captured', true, 'status', 'captured',
      'reference_type', v_payment.reference_type, 'reference_id', v_payment.reference_id);
  end;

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

commit;
