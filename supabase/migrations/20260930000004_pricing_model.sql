-- =============================================================================
-- PayPage — Dual pricing model: Fixed Price + Customer Decides Price
-- =============================================================================
-- Adds, for BOTH Digital Products and 1:1 Sessions:
--
--   pricing_type     text        'fixed' | 'customer_decides'
--   minimum_price    numeric     required for customer_decides
--   suggested_price  numeric     optional, must be >= minimum_price
--
-- `price` remains the canonical FIXED amount. It is meaningless (and forced to
-- 0) whenever pricing_type = 'customer_decides', so no surface can ever read a
-- stale fixed price off a customer-decided item.
--
-- Every orders/bookings row additionally snapshots the pricing configuration it
-- was created under, so later catalogue edits can never rewrite history:
--
--   pricing_type, priced_fixed_amount, priced_minimum_amount,
--   priced_suggested_amount, customer_selected_amount, is_free
--
-- Server authority is enforced in three independent layers:
--   1. CHECK constraints  -> no writer (even raw SQL) can store an invalid config.
--   2. apply_pricing_snapshot() BEFORE INSERT -> derives the snapshot from the
--      catalogue row, re-validates the amount, and rejects a mismatched gross.
--   3. protect_pricing_snapshot() BEFORE UPDATE -> the snapshot and gross_amount
--      are immutable once written.
--
-- Safe for live data: every existing row backfills to pricing_type = 'fixed'
-- with priced_fixed_amount = gross_amount. No historical amount is recalculated
-- and no customer-facing price changes.
-- =============================================================================

-- ----------------------------------------------------------------------------
-- 1. Catalogue pricing columns
-- ----------------------------------------------------------------------------
alter table public.products
  add column pricing_type    text        not null default 'fixed',
  add column minimum_price   numeric(12, 2),
  add column suggested_price numeric(12, 2);

alter table public.sessions
  add column pricing_type    text        not null default 'fixed',
  add column minimum_price   numeric(12, 2),
  add column suggested_price numeric(12, 2);

-- Existing rows inherit pricing_type='fixed' and NULL minimum/suggested from
-- the column defaults, which already satisfies every constraint below.
-- Only defensively clear any pre-existing values on fixed rows.
update public.products
   set minimum_price = null, suggested_price = null
 where pricing_type = 'fixed' and (minimum_price is not null or suggested_price is not null);

update public.sessions
   set minimum_price = null, suggested_price = null
 where pricing_type = 'fixed' and (minimum_price is not null or suggested_price is not null);

alter table public.products
  add constraint products_pricing_type_check
    check (pricing_type in ('fixed', 'customer_decides')),
  add constraint products_pricing_amounts_check
    check ((minimum_price is null or minimum_price >= 0)
       and (suggested_price is null or suggested_price >= 0)),
  -- fixed: the minimum/suggested columns are unused.
  -- customer_decides: a minimum is mandatory and a suggestion may not undercut it.
  add constraint products_pricing_mode_check
    check ((pricing_type = 'fixed'
              and minimum_price is null
              and suggested_price is null)
         or (pricing_type = 'customer_decides'
              and minimum_price is not null
              and (suggested_price is null or suggested_price >= minimum_price))),
  -- `price` is only ever a meaningful amount for fixed items.
  add constraint products_fixed_price_unused_check
    check (pricing_type <> 'customer_decides' or price = 0);

alter table public.sessions
  add constraint sessions_pricing_type_check
    check (pricing_type in ('fixed', 'customer_decides')),
  add constraint sessions_pricing_amounts_check
    check ((minimum_price is null or minimum_price >= 0)
       and (suggested_price is null or suggested_price >= 0)),
  add constraint sessions_pricing_mode_check
    check ((pricing_type = 'fixed'
              and minimum_price is null
              and suggested_price is null)
         or (pricing_type = 'customer_decides'
              and minimum_price is not null
              and (suggested_price is null or suggested_price >= minimum_price))),
  add constraint sessions_fixed_price_unused_check
    check (pricing_type <> 'customer_decides' or price = 0);

comment on column public.products.pricing_type is
  'fixed = charge products.price; customer_decides = customer picks any amount >= minimum_price.';
comment on column public.products.minimum_price is
  'Lowest amount a customer may pay. Required for customer_decides, NULL for fixed.';
comment on column public.products.suggested_price is
  'Optional creator recommendation shown to customers. Must be >= minimum_price.';
comment on column public.sessions.pricing_type is
  'fixed = charge sessions.price; customer_decides = customer picks any amount >= minimum_price.';
comment on column public.sessions.minimum_price is
  'Lowest amount a customer may pay. Required for customer_decides, NULL for fixed.';
comment on column public.sessions.suggested_price is
  'Optional creator recommendation shown to customers. Must be >= minimum_price.';

-- Admin price filters search the effective amount (fixed price, else minimum).
create index products_effective_price_idx
  on public.products (coalesce(minimum_price, price));
create index products_pricing_type_idx
  on public.products (pricing_type);
create index sessions_pricing_type_idx
  on public.sessions (pricing_type);

-- ----------------------------------------------------------------------------
-- 2. Transaction pricing snapshots
-- ----------------------------------------------------------------------------
alter table public.orders
  add column pricing_type            text        not null default 'fixed',
  add column priced_fixed_amount     numeric(12, 2),
  add column priced_minimum_amount   numeric(12, 2),
  add column priced_suggested_amount numeric(12, 2),
  add column customer_selected_amount numeric(12, 2),
  add column is_free                 boolean     not null default false;

alter table public.bookings
  add column pricing_type            text        not null default 'fixed',
  add column priced_fixed_amount     numeric(12, 2),
  add column priced_minimum_amount   numeric(12, 2),
  add column priced_suggested_amount numeric(12, 2),
  add column customer_selected_amount numeric(12, 2),
  add column is_free                 boolean     not null default false;

-- Backfill: every historical transaction was a fixed-price sale, and the gross
-- charged was exactly the configured price at that moment.
update public.orders set
  priced_fixed_amount      = gross_amount,
  is_free                  = (gross_amount = 0)
where priced_fixed_amount is null;

update public.bookings set
  priced_fixed_amount      = gross_amount,
  is_free                  = (gross_amount = 0)
where priced_fixed_amount is null;

alter table public.orders
  add constraint orders_pricing_type_check
    check (pricing_type in ('fixed', 'customer_decides')),
  -- The snapshot must agree with the gross, so no query can read a
  -- configuration that contradicts what was actually charged.
  add constraint orders_pricing_snapshot_check
    check ((pricing_type = 'fixed'
              and priced_fixed_amount is not null
              and gross_amount = priced_fixed_amount
              and priced_minimum_amount is null
              and priced_suggested_amount is null
              and customer_selected_amount is null)
         or (pricing_type = 'customer_decides'
              and priced_fixed_amount is null
              and priced_minimum_amount is not null
              and customer_selected_amount is not null
              and customer_selected_amount >= priced_minimum_amount
              and gross_amount = customer_selected_amount)),
  add constraint orders_is_free_check
    check (is_free = (gross_amount = 0));

alter table public.bookings
  add constraint bookings_pricing_type_check
    check (pricing_type in ('fixed', 'customer_decides')),
  add constraint bookings_pricing_snapshot_check
    check ((pricing_type = 'fixed'
              and priced_fixed_amount is not null
              and gross_amount = priced_fixed_amount
              and priced_minimum_amount is null
              and priced_suggested_amount is null
              and customer_selected_amount is null)
         or (pricing_type = 'customer_decides'
              and priced_fixed_amount is null
              and priced_minimum_amount is not null
              and customer_selected_amount is not null
              and customer_selected_amount >= priced_minimum_amount
              and gross_amount = customer_selected_amount)),
  add constraint bookings_is_free_check
    check (is_free = (gross_amount = 0));

comment on column public.orders.pricing_type is
  'Pricing mode in force when this order was created. Never recomputed.';
comment on column public.orders.priced_fixed_amount is
  'Configured fixed price at purchase time. NULL for customer_decides.';
comment on column public.orders.priced_minimum_amount is
  'Configured minimum price at purchase time. NULL for fixed.';
comment on column public.orders.priced_suggested_amount is
  'Configured suggested price at purchase time, when the creator set one.';
comment on column public.orders.customer_selected_amount is
  'What the customer actually chose. NULL for fixed.';
comment on column public.orders.is_free is
  'True when this order was completed without any payment.';
comment on table public.orders is
  'Fee rates/amounts and the pricing configuration are snapshotted at purchase time so later setting changes never rewrite history.';

comment on column public.bookings.pricing_type is
  'Pricing mode in force when this booking was created. Never recomputed.';
comment on column public.bookings.priced_fixed_amount is
  'Configured fixed price at purchase time. NULL for customer_decides.';
comment on column public.bookings.priced_minimum_amount is
  'Configured minimum price at purchase time. NULL for fixed.';
comment on column public.bookings.priced_suggested_amount is
  'Configured suggested price at purchase time, when the creator set one.';
comment on column public.bookings.customer_selected_amount is
  'What the customer actually chose. NULL for fixed.';
comment on column public.bookings.is_free is
  'True when this booking was completed without any payment.';
comment on table public.bookings is
  'Fee rates/amounts and the pricing configuration are snapshotted at purchase time. Slot status is the concurrency guard.';

create index orders_pricing_type_idx on public.orders (pricing_type);
create index orders_is_free_idx      on public.orders (is_free);
create index bookings_pricing_type_idx on public.bookings (pricing_type);
create index bookings_is_free_idx      on public.bookings (is_free);

-- ----------------------------------------------------------------------------
-- 3. The single pricing resolver (server-authoritative validation)
-- ----------------------------------------------------------------------------
-- Replaces all ad-hoc pricing maths anywhere in the stack. Numeric in, numeric
-- out — never float. Returns a jsonb envelope so edge functions and SQL callers
-- share one error vocabulary.
-- ----------------------------------------------------------------------------
create or replace function public.resolve_pricing_charge(
  p_pricing_type    text,
  p_price           numeric,
  p_minimum_price   numeric,
  p_suggested_price numeric,
  p_selected_amount numeric    default null,
  p_max_amount      numeric    default null
)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_type text := coalesce(p_pricing_type, 'fixed');
  v_amount numeric(12, 2);
begin
  if v_type not in ('fixed', 'customer_decides') then
    return jsonb_build_object('ok', false, 'error', 'invalid_pricing_type');
  end if;

  if v_type = 'fixed' then
    -- Any client-supplied selection is deliberately ignored for fixed pricing.
    if p_price is null or p_price < 0 then
      return jsonb_build_object('ok', false, 'error', 'negative_price');
    end if;
    v_amount := round(p_price::numeric, 2);
  else
    if p_minimum_price is null then
      return jsonb_build_object('ok', false, 'error', 'minimum_price_required');
    end if;
    if p_minimum_price < 0 then
      return jsonb_build_object('ok', false, 'error', 'negative_minimum_price');
    end if;
    if p_suggested_price is not null and p_suggested_price < 0 then
      return jsonb_build_object('ok', false, 'error', 'negative_suggested_price');
    end if;
    if p_suggested_price is not null and p_suggested_price < p_minimum_price then
      return jsonb_build_object('ok', false, 'error', 'suggested_below_minimum');
    end if;
    if p_selected_amount is null then
      return jsonb_build_object('ok', false, 'error', 'amount_required');
    end if;
    if p_selected_amount < 0 then
      return jsonb_build_object('ok', false, 'error', 'negative_amount');
    end if;
    if p_selected_amount < p_minimum_price then
      return jsonb_build_object(
        'ok', false,
        'error', 'amount_below_minimum',
        'minimum_amount', round(p_minimum_price::numeric, 2)
      );
    end if;
    v_amount := round(p_selected_amount::numeric, 2);
  end if;

  if p_max_amount is not null and v_amount > round(p_max_amount::numeric, 2) then
    return jsonb_build_object(
      'ok', false,
      'error', 'amount_exceeds_maximum',
      'max_amount', round(p_max_amount::numeric, 2)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'pricing_type', v_type,
    'amount', v_amount,
    'is_free', v_amount = 0,
    'minimum_amount', case
      when v_type = 'fixed' then v_amount
      else round(p_minimum_price::numeric, 2)
    end
  );
end;
$$;

comment on function public.resolve_pricing_charge(text, numeric, numeric, numeric, numeric, numeric) is
  'The single source of pricing validation and charge calculation. Returns {ok, amount, is_free} or {ok:false, error}.';

revoke all on function public.resolve_pricing_charge(text, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.resolve_pricing_charge(text, numeric, numeric, numeric, numeric, numeric)
  to service_role;

-- ----------------------------------------------------------------------------
-- 4. Snapshot derivation + immutability
-- ----------------------------------------------------------------------------
-- BEFORE INSERT: reads the live catalogue pricing, re-validates the incoming
-- gross through resolve_pricing_charge, and refuses any gross that does not
-- equal the authoritative charge. One comparison covers both pricing modes:
-- for fixed the resolver returns the configured price, for customer_decides it
-- returns the (already minimum-checked) selection.
-- ----------------------------------------------------------------------------
create or replace function public.apply_pricing_snapshot()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pricing_type text;
  v_price numeric(12, 2);
  v_minimum numeric(12, 2);
  v_suggested numeric(12, 2);
  v_resolved jsonb;
  v_charge numeric(12, 2);
begin
  if tg_table_name = 'orders' then
    select p.pricing_type, p.price, p.minimum_price, p.suggested_price
      into v_pricing_type, v_price, v_minimum, v_suggested
      from public.products p
     where p.id = new.product_id;
  else
    select s.pricing_type, s.price, s.minimum_price, s.suggested_price
      into v_pricing_type, v_price, v_minimum, v_suggested
      from public.sessions s
     where s.id = new.session_id;
  end if;

  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'pricing_item_not_found',
      detail = format('%s references a catalogue item that no longer exists', tg_table_name);
  end if;

  v_resolved := public.resolve_pricing_charge(
    v_pricing_type, v_price, v_minimum, v_suggested, new.gross_amount
  );

  if not coalesce((v_resolved ->> 'ok')::boolean, false) then
    raise exception using
      errcode = 'P0001',
      message = 'pricing_violation_' || (v_resolved ->> 'error'),
      detail = format(
        '%s rejected gross=%s (pricing_type=%s, minimum=%s)',
        tg_table_name, new.gross_amount, v_pricing_type, v_minimum
      );
  end if;

  v_charge := round((v_resolved ->> 'amount')::numeric, 2);

  if round(new.gross_amount, 2) <> v_charge then
    raise exception using
      errcode = 'P0001',
      message = 'pricing_violation_amount_mismatch',
      detail = format(
        '%s charged %s but the server-authoritative amount is %s',
        tg_table_name, new.gross_amount, v_charge
      );
  end if;

  new.pricing_type             := v_pricing_type;
  new.priced_fixed_amount      := case when v_pricing_type = 'fixed' then v_price end;
  new.priced_minimum_amount    := case when v_pricing_type = 'customer_decides' then v_minimum end;
  new.priced_suggested_amount  := case when v_pricing_type = 'customer_decides' then v_suggested end;
  new.customer_selected_amount := case
    when v_pricing_type = 'customer_decides' then round(new.gross_amount, 2)
  end;
  new.is_free := round(new.gross_amount, 2) = 0;

  return new;
end;
$$;

comment on function public.apply_pricing_snapshot() is
  'BEFORE INSERT on orders/bookings: derives the pricing snapshot from the catalogue and re-validates the charged amount server-side.';

create trigger orders_apply_pricing_snapshot
  before insert on public.orders
  for each row execute function public.apply_pricing_snapshot();

create trigger bookings_apply_pricing_snapshot
  before insert on public.bookings
  for each row execute function public.apply_pricing_snapshot();

create or replace function public.protect_pricing_snapshot()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.gross_amount                is distinct from old.gross_amount
     or new.pricing_type             is distinct from old.pricing_type
     or new.priced_fixed_amount      is distinct from old.priced_fixed_amount
     or new.priced_minimum_amount    is distinct from old.priced_minimum_amount
     or new.priced_suggested_amount  is distinct from old.priced_suggested_amount
     or new.customer_selected_amount is distinct from old.customer_selected_amount
     or new.is_free                  is distinct from old.is_free then
    raise exception using
      errcode = 'P0001',
      message = 'pricing_snapshot_immutable',
      detail = format(
        '%s: gross_amount and the pricing snapshot can never be modified after creation',
        tg_table_name
      );
  end if;
  return new;
end;
$$;

comment on function public.protect_pricing_snapshot() is
  'BEFORE UPDATE on orders/bookings: rejects any attempt to rewrite the charged amount or its pricing snapshot.';

create trigger orders_protect_pricing_snapshot
  before update on public.orders
  for each row execute function public.protect_pricing_snapshot();

create trigger bookings_protect_pricing_snapshot
  before update on public.bookings
  for each row execute function public.protect_pricing_snapshot();

-- ----------------------------------------------------------------------------
-- 5. Free purchase completion (the ₹0 path)
-- ----------------------------------------------------------------------------
-- Mirrors confirm_payment_capture exactly — same order/booking transition, same
-- atomic slot lock, same product-access grant, same fee snapshot shape — with
-- three differences, all of them deliberate:
--   * Razorpay is never involved (razorpay_order_id must be NULL).
--   * No gateway failure path exists, so a lost slot fails the booking outright
--     instead of parking a captured payment for refund.
--   * NO ledger entry is written. A ₹0 sale would be a meaningless ₹0 credit;
--     every balance query already treats an absent entry as a ₹0 contribution.
-- ----------------------------------------------------------------------------
create or replace function public.confirm_free_purchase(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_booking public.bookings%rowtype;
  v_slot_id uuid;
  v_slot_updated integer;
  v_split jsonb;
  v_file_path text;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  -- Only a payment that never went to a gateway and charged nothing qualifies.
  if v_payment.amount > 0 or v_payment.razorpay_order_id is not null then
    return jsonb_build_object('ok', false, 'error', 'not_a_free_transaction');
  end if;

  if v_payment.status = 'captured' then
    return jsonb_build_object(
      'ok', true, 'already_captured', true, 'is_free', true, 'status', 'captured',
      'reference_type', v_payment.reference_type, 'reference_id', v_payment.reference_id
    );
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('ok', false, 'error', 'payment_refunded');
  end if;

  if v_payment.reference_type = 'order' then
    select * into v_order from public.orders where id = v_payment.reference_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'order_not_found');
    end if;
    if not v_order.is_free then
      return jsonb_build_object('ok', false, 'error', 'not_a_free_transaction');
    end if;
  else
    select * into v_booking from public.bookings where id = v_payment.reference_id for update;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'booking_not_found');
    end if;
    if not v_booking.is_free then
      return jsonb_build_object('ok', false, 'error', 'not_a_free_transaction');
    end if;
    v_slot_id := v_booking.slot_id;
  end if;

  -- Same shared Fee Engine as the paid path, so a free transaction snapshots
  -- the current configuration version with all-zero amounts.
  v_split := public.platform_fee_split(0);

  if v_payment.reference_type = 'order' then
    update public.orders set
      status = 'paid',
      commission_rate = (v_split ->> 'commission_rate')::numeric(5,2),
      commission_amount = 0,
      transaction_fee_rate = (v_split ->> 'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = 0,
      creator_net_amount = 0,
      fee_config_version = (v_split ->> 'config_version')::integer
    where id = v_order.id;

    select p.file_path into v_file_path from public.products p where p.id = v_order.product_id;

    insert into public.product_access
      (order_id, product_id, creator_id, buyer_creator_id, buyer_email, file_path)
    values
      (v_order.id, v_order.product_id, v_order.seller_creator_id, v_order.buyer_creator_id,
       v_order.buyer_email, v_file_path)
    on conflict (order_id) do nothing;
  else
    -- Identical atomic slot lock to the paid path: only one buyer can move
    -- available -> booked, so a free session cannot be double-booked.
    update public.session_slots set status = 'booked'
      where id = v_slot_id and status = 'available';
    get diagnostics v_slot_updated = row_count;

    if v_slot_updated = 0 then
      -- Nothing was charged, so nothing can be refunded: fail cleanly instead.
      update public.bookings set status = 'failed' where id = v_booking.id;
      update public.payments set status = 'failed', verified_at = now() where id = p_payment_id;
      return jsonb_build_object(
        'ok', false, 'error', 'slot_unavailable', 'is_free', true, 'status', 'failed',
        'reference_type', 'booking', 'reference_id', v_booking.id
      );
    end if;

    update public.bookings set
      status = 'confirmed',
      commission_rate = (v_split ->> 'commission_rate')::numeric(5,2),
      commission_amount = 0,
      transaction_fee_rate = (v_split ->> 'transaction_fee_rate')::numeric(5,2),
      transaction_fee_amount = 0,
      creator_net_amount = 0,
      fee_config_version = (v_split ->> 'config_version')::integer
    where id = v_booking.id;
  end if;

  update public.payments set
    status = 'captured',
    verified_at = now()
  where id = p_payment_id;

  -- No ledger entry: a ₹0 'sale' credit carries no meaning and would need to be
  -- filtered out of every balance, earnings and profit query.
  return jsonb_build_object(
    'ok', true,
    'already_captured', false,
    'is_free', true,
    'status', 'captured',
    'reference_type', v_payment.reference_type,
    'reference_id', v_payment.reference_id,
    'creator_net_amount', 0
  );
end;
$$;

comment on function public.confirm_free_purchase(uuid) is
  'Completes a ₹0 order/booking without any gateway: paid/confirmed status, slot lock, product access, zero fee snapshot, and deliberately no ledger entry.';

revoke all on function public.confirm_free_purchase(uuid) from public, anon, authenticated;
grant execute on function public.confirm_free_purchase(uuid) to service_role;

revoke all on function public.apply_pricing_snapshot() from public, anon, authenticated;
revoke all on function public.protect_pricing_snapshot() from public, anon, authenticated;
