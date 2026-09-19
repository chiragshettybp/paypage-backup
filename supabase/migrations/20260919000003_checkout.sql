-- ============================================================================
-- PayPage — Checkout / Payments (Phase 6)
--
-- Adds: payment idempotency keys + unique razorpay ids, product_access
-- (buyer delivery records), payment_events (webhook idempotency), a fee-config
-- version, and the atomic server-side RPCs that are the ONLY path to a creator
-- ledger credit (net amount), order/booking confirmation and slot locking.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- payments: idempotency + unique external ids
-- ----------------------------------------------------------------------------
alter table public.payments
  add column if not exists idempotency_key text;

comment on column public.payments.idempotency_key is
  'Client-provided key reused across retries so one checkout attempt never creates two Razorpay orders.';

alter table public.payments drop constraint if exists payments_idempotency_key_key;
alter table public.payments add constraint payments_idempotency_key_key unique (idempotency_key);

alter table public.payments drop constraint if exists payments_razorpay_order_id_key;
alter table public.payments add constraint payments_razorpay_order_id_key unique (razorpay_order_id);

-- The integrity guard: a replayed webhook/verify can never create a second
-- capture for the same Razorpay payment.
alter table public.payments drop constraint if exists payments_razorpay_payment_id_key;
alter table public.payments add constraint payments_razorpay_payment_id_key unique (razorpay_payment_id);

-- ----------------------------------------------------------------------------
-- platform_settings: monotonic fee-config version (snapshotted on transactions)
-- ----------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists version integer not null default 1;

create or replace function public.bump_platform_settings_version()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.commission_rate is distinct from old.commission_rate
     or new.transaction_fee_rate is distinct from old.transaction_fee_rate then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists platform_settings_bump_version on public.platform_settings;
create trigger platform_settings_bump_version
  before update on public.platform_settings
  for each row execute function public.bump_platform_settings_version();

-- ----------------------------------------------------------------------------
-- product_access: buyer delivery record created on a verified capture
-- ----------------------------------------------------------------------------
create table if not exists public.product_access (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  product_id       uuid references public.products (id) on delete set null,
  creator_id       uuid not null references public.profiles (id) on delete cascade,
  buyer_creator_id uuid references public.profiles (id) on delete set null,
  buyer_email      text not null,
  file_path        text,
  created_at       timestamptz not null default now(),
  constraint product_access_order_id_key unique (order_id)
);

create index if not exists product_access_buyer_idx on public.product_access (buyer_creator_id);
create index if not exists product_access_creator_idx on public.product_access (creator_id);

alter table public.product_access enable row level security;

create policy "product_access_party_read"
  on public.product_access for select to authenticated
  using (buyer_creator_id = auth.uid() or creator_id = auth.uid() or public.is_admin());

create policy "product_access_admin_all"
  on public.product_access for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant select on public.product_access to authenticated;
grant all on public.product_access to service_role;

-- ----------------------------------------------------------------------------
-- payment_events: webhook idempotency ledger (service-role only)
-- ----------------------------------------------------------------------------
create table if not exists public.payment_events (
  id          text primary key,
  event_type  text not null,
  payment_id  uuid references public.payments (id) on delete set null,
  created_at  timestamptz not null default now()
);

alter table public.payment_events enable row level security;
grant all on public.payment_events to service_role;

-- ----------------------------------------------------------------------------
-- RPC: confirm_payment_capture
--   The single atomic path that turns a verified Razorpay capture into:
--     order paid / booking confirmed + slot locked + access record + NET ledger.
--   Idempotent: re-running on an already-captured payment is a no-op.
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
  v_settings public.platform_settings%rowtype;
  v_order public.orders%rowtype;
  v_booking public.bookings%rowtype;
  v_creator_id uuid;
  v_slot_id uuid;
  v_slot_updated integer;
  v_commission_amount numeric(12,2);
  v_txn_amount numeric(12,2);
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

  select * into v_settings from public.platform_settings where id = 1;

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

  -- Server-authoritative fee snapshot (numeric, never floats).
  v_commission_amount := round(v_payment.amount * v_settings.commission_rate / 100, 2);
  v_txn_amount := round(v_payment.amount * v_settings.transaction_fee_rate / 100, 2);
  v_creator_net := round(v_payment.amount - v_commission_amount - v_txn_amount, 2);

  if v_payment.reference_type = 'order' then
    update public.orders set
      status = 'paid',
      commission_rate = v_settings.commission_rate,
      commission_amount = v_commission_amount,
      transaction_fee_rate = v_settings.transaction_fee_rate,
      transaction_fee_amount = v_txn_amount,
      creator_net_amount = v_creator_net,
      fee_config_version = v_settings.version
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
      commission_rate = v_settings.commission_rate,
      commission_amount = v_commission_amount,
      transaction_fee_rate = v_settings.transaction_fee_rate,
      transaction_fee_amount = v_txn_amount,
      creator_net_amount = v_creator_net,
      fee_config_version = v_settings.version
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

grant execute on function public.confirm_payment_capture(uuid, text, text) to service_role;

-- ----------------------------------------------------------------------------
-- RPC: fail_payment
-- ----------------------------------------------------------------------------
create or replace function public.fail_payment(
  p_payment_id uuid,
  p_razorpay_payment_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status in ('captured', 'refunded') then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', v_payment.status);
  end if;

  update public.payments set
    status = 'failed',
    razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
    verified_at = now()
  where id = p_payment_id;

  if v_payment.reference_type = 'order' then
    update public.orders set status = 'failed'
      where id = v_payment.reference_id and status = 'pending';
  else
    update public.bookings set status = 'failed'
      where id = v_payment.reference_id and status = 'pending';
  end if;

  return jsonb_build_object('ok', true, 'status', 'failed');
end;
$$;

grant execute on function public.fail_payment(uuid, text) to service_role;

-- ----------------------------------------------------------------------------
-- RPC: refund_payment
--   Reverses a captured sale with an append-only `adjustment` entry and frees
--   a booked slot. Idempotent.
-- ----------------------------------------------------------------------------
create or replace function public.refund_payment(
  p_razorpay_payment_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_creator_id uuid;
  v_slot_id uuid;
  v_reversal numeric(12,2);
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
begin
  select * into v_payment from public.payments
    where razorpay_payment_id = p_razorpay_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('ok', true, 'already_refunded', true, 'status', 'refunded');
  end if;

  if v_payment.reference_type = 'order' then
    select seller_creator_id into v_creator_id from public.orders where id = v_payment.reference_id;
    update public.orders set status = 'refunded' where id = v_payment.reference_id;
  else
    select seller_creator_id, slot_id into v_creator_id, v_slot_id
      from public.bookings where id = v_payment.reference_id for update;
    update public.bookings set status = 'cancelled' where id = v_payment.reference_id;
    if v_slot_id is not null then
      update public.session_slots set status = 'available'
        where id = v_slot_id and status = 'booked';
    end if;
  end if;

  if v_payment.status = 'captured' and v_creator_id is not null then
    select coalesce(sum(amount), 0) into v_reversal
      from public.ledger_entries
      where creator_id = v_creator_id
        and type = 'sale'
        and reference_type = v_payment.reference_type
        and reference_id = v_payment.reference_id;

    if v_reversal <> 0 then
      perform pg_advisory_xact_lock(hashtextextended(v_creator_id::text, 0));
      select coalesce(sum(amount), 0) into v_balance_before
        from public.ledger_entries where creator_id = v_creator_id;
      v_balance_after := round(v_balance_before - v_reversal, 2);
      insert into public.ledger_entries
        (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
      values
        (v_creator_id, 'adjustment', -v_reversal, v_payment.reference_type, v_payment.reference_id,
         v_balance_before, v_balance_after);
    end if;
  end if;

  update public.payments set status = 'refunded', verified_at = now()
    where id = v_payment.id;

  return jsonb_build_object('ok', true, 'status', 'refunded');
end;
$$;

grant execute on function public.refund_payment(text) to service_role;

commit;
