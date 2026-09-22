-- ============================================================================
-- PayPage — Admin Phase 9: Payments module & refund path
--
-- The money-operations desk: platform-wide payment visibility + capture,
-- fail and refund operations (architecture §18.5). Closes the missing admin
-- refund path (risk R5) with ONE audited, PIN-gated entry point that reuses
-- the proven service-role engines unchanged.
--
-- Reads (READ-class):
--   admin_payments(...)      — searchable/filterable payment ledger with
--                               derived refund_flag / slot_unavailable / aged
--   admin_payment(p_id)      — payment detail: full row + deduplicated event
--                               feed + linked order/booking summary + ledger
--                               entries + creator/buyer identity + flags
--
-- Lifecycle writes (OP/FIN-class: is_admin + PIN + audit):
--   admin_capture_payment    — authorized -> captured  (reuses
--                              confirm_payment_capture; engine does all money
--                              + ledger + slot + access work)
--   admin_fail_payment       — created/pending/authorized -> failed (reuses
--                              fail_payment)
--   admin_refund_payment     — captured -> refunded: THE single refund path.
--                              Internally calls refund_payment (idempotent;
--                              order -> refunded / booking -> cancelled;
--                              appends an `adjustment` ledger reversal).
--
-- Decisions recorded here:
--  * No new edge functions. The wrappers are thin, guarded adapters over the
--    existing service-role engines (webhook + verify flows untouched).
--  * refund_payment is keyed by razorpay_payment_id, so the uuid-based admin
--    wrapper loads the payment first, refuses to run before it carries a
--    gateway payment id, and hands the stored gateway id to the engine.
--  * The event feed is matched from payment_events by (a) the payment_id FK
--    and (b) the gateway entity id embedded in the claim's event_id (the
--    webhook claims "{type}:{entityId}:{ts}" when no x-razorpay-event-id
--    header exists). order.paid / payment.authorized / captured / failed all
--    embed the razorpay order/payment id; refund.* claims embed the refund id
--    so they surface on the linked payment as the terminal `refunded` state
--    via verified_at on the state timeline rather than a matched row.
--  * No buyer PII on the list RPC (razorpay ids are operator-facing, allowed).
--  * admin_fail_payment accepts an optional reason; admin_refund_payment
--    requires one (>= 10 chars), stored on the audit record.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ RPC: payment ledger (search / status / type / date / page)
-- ----------------------------------------------------------------------------
create or replace function public.admin_payments(
  p_search text default null,
  p_status text default 'all',
  p_type text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  id uuid,
  reference_type text,
  reference_id uuid,
  item_title text,
  seller_creator_id uuid,
  seller_username text,
  seller_name text,
  amount numeric(12,2),
  currency text,
  status text,
  razorpay_order_id text,
  razorpay_payment_id text,
  verified_at timestamptz,
  refund_flag boolean,
  slot_unavailable boolean,
  aged boolean,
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
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'created', 'pending', 'authorized', 'captured', 'failed', 'refunded') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;
  if p_type is not null and p_type not in ('all', 'order', 'booking') then
    raise exception 'Invalid type filter.' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;

  return query
  select
    pa.id,
    pa.reference_type,
    pa.reference_id,
    coalesce(
      case
        when pa.reference_type = 'order' then (select pr.title from public.products pr where pr.id = (
          select o.product_id from public.orders o where o.id = pa.reference_id))
        else (select se.title from public.sessions se where se.id = (
          select b.session_id from public.bookings b where b.id = pa.reference_id))
      end,
      '(deleted item)'
    ) as item_title,
    pa.seller_creator_id,
    sp.username as seller_username,
    sp.name as seller_name,
    pa.amount,
    pa.currency,
    pa.status,
    pa.razorpay_order_id,
    pa.razorpay_payment_id,
    pa.verified_at,
    (
      pa.status = 'captured'
      and (
        exists (
          select 1 from public.orders o
          where pa.reference_type = 'order' and o.id = pa.reference_id and o.status = 'failed'
        )
        or exists (
          select 1 from public.bookings b
          where pa.reference_type = 'booking' and b.id = pa.reference_id
            and b.status in ('failed', 'cancelled')
        )
      )
    ) as refund_flag,
    (
      pa.reference_type = 'booking'
      and pa.status = 'captured'
      and exists (
        select 1 from public.bookings b
        where pa.reference_type = 'booking' and b.id = pa.reference_id and b.status = 'failed'
      )
    ) as slot_unavailable,
    pa.status not in ('captured', 'refunded', 'failed')
      and pa.created_at < now() - interval '2 days'
    as aged,
    pa.created_at,
    pa.updated_at,
    count(*) over () as total_count
  from public.payments pa
  left join public.profiles sp on sp.id = pa.seller_creator_id
  where (
    v_search = ''
    or pa.id::text ilike '%' || v_search || '%'
    or pa.razorpay_order_id ilike '%' || v_search || '%'
    or pa.razorpay_payment_id ilike '%' || v_search || '%'
    or pa.reference_id::text ilike '%' || v_search || '%'
    or sp.username ilike '%' || v_search || '%'
    or sp.name ilike '%' || v_search || '%'
  )
    and (p_status = 'all' or p_status is null or pa.status = p_status)
    and (p_type = 'all' or p_type is null or pa.reference_type = p_type)
    and (p_from is null or pa.created_at >= p_from)
    and (p_to is null or pa.created_at <= p_to)
  order by pa.created_at desc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_payments(text, text, text, timestamptz, timestamptz, integer, integer) from public, anon;
grant execute on function public.admin_payments(text, text, text, timestamptz, timestamptz, integer, integer) to authenticated;

comment on function public.admin_payments(text, text, text, timestamptz, timestamptz, integer, integer) is
  'Admin-only payment ledger. p_status in (all|created|pending|authorized|captured|failed|refunded); p_type in (all|order|booking); p_search matches payment id, razorpay order/payment id, reference id or seller identity; p_from/p_to bound created_at. Derived flags: refund_flag = captured while the linked order failed or booking failed/cancelled; slot_unavailable = captured booking whose slot was already taken (booking failed); aged = non-terminal payment older than 2 days. No buyer PII is exposed on the ledger.';

-- ----------------------------------------------------------------------------
-- 2. READ RPC: payment detail (full row + events + reference + ledger)
-- ----------------------------------------------------------------------------
create or replace function public.admin_payment(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_seller_id uuid;
  v_seller_name text;
  v_seller_username text;
  v_seller_email text;
  v_reference jsonb;
  v_events jsonb;
  v_ledger jsonb;
  v_withdrawals jsonb;
  v_sale_at timestamptz;
  v_sale_net numeric(12,2);
  v_sale_exists boolean := false;
  v_slot_unavailable boolean := false;
  v_refund_flag boolean := false;
  v_aged boolean := false;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_payment from public.payments where id = p_id;
  if not found then
    raise exception 'payment_not_found' using errcode = '22023';
  end if;

  select
    sp.name, sp.username, sp.email
  into v_seller_name, v_seller_username, v_seller_email
  from public.profiles sp where sp.id = v_payment.seller_creator_id;

  -- Linked order/booking summary: identity + snapshot economics + status.
  if v_payment.reference_type = 'order' then
    select jsonb_build_object(
      'reference_type', 'order',
      'reference_id', o.id,
      'item_title', pr.title,
      'status', o.status,
      'buyer_name', o.buyer_name,
      'buyer_email', o.buyer_email,
      'gross_amount', round(o.gross_amount, 2),
      'commission_amount', coalesce(round(o.commission_amount, 2), 0),
      'transaction_fee_amount', coalesce(round(o.transaction_fee_amount, 2), 0),
      'creator_net_amount', coalesce(round(o.creator_net_amount, 2), 0),
      'created_at', o.created_at
    ) into v_reference
    from public.orders o
    left join public.products pr on pr.id = o.product_id
    where o.id = v_payment.reference_id;
  else
    select jsonb_build_object(
      'reference_type', 'booking',
      'reference_id', b.id,
      'item_title', se.title,
      'status', b.status,
      'buyer_name', b.buyer_name,
      'buyer_email', b.buyer_email,
      'gross_amount', round(b.gross_amount, 2),
      'commission_amount', coalesce(round(b.commission_amount, 2), 0),
      'transaction_fee_amount', coalesce(round(b.transaction_fee_amount, 2), 0),
      'creator_net_amount', coalesce(round(b.creator_net_amount, 2), 0),
      'scheduled_at', sl.start_time,
      'created_at', b.created_at
    ) into v_reference
    from public.bookings b
    left join public.sessions se on se.id = b.session_id
    left join public.session_slots sl on sl.id = b.slot_id
    where b.id = v_payment.reference_id;
  end if;
  v_reference := coalesce(v_reference, 'null'::jsonb);

  -- Deduplicated webhook event feed. Claims embed the gateway entity id in
  -- the event_id fallback; match order.paid via the order id and the rest via
  -- the payment id (see header comment for the refund edge case).
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'event_type', e.event_type,
    'created_at', e.created_at
  ) order by e.created_at asc), '[]'::jsonb) into v_events
  from public.payment_events e
  where e.payment_id = v_payment.id
     or (
       v_payment.razorpay_order_id is not null
       and e.id ilike '%' || v_payment.razorpay_order_id || '%'
     )
     or (
       v_payment.razorpay_payment_id is not null
       and e.id ilike '%' || v_payment.razorpay_payment_id || '%'
     );

  -- Append-only ledger rows for this reference (the sale and any reversals).
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'type', l.type,
    'amount', l.amount,
    'balance_before', l.balance_before,
    'balance_after', l.balance_after,
    'created_at', l.created_at
  ) order by l.created_at asc), '[]'::jsonb) into v_ledger
  from public.ledger_entries l
  where l.reference_type = v_payment.reference_type
    and l.reference_id = v_payment.reference_id;

  -- The exact net credited for this sale (what a refund reverses).
  select exists (
    select 1 from public.ledger_entries l
    where l.reference_type = v_payment.reference_type
      and l.reference_id = v_payment.reference_id
      and l.type = 'sale'
  ), coalesce(sum(l.amount), 0)
  into v_sale_exists, v_sale_net
  from public.ledger_entries l
  where l.reference_type = v_payment.reference_type
    and l.reference_id = v_payment.reference_id
    and l.type = 'sale';

  select min(created_at) into v_sale_at
    from public.ledger_entries
    where reference_type = v_payment.reference_type
      and reference_id = v_payment.reference_id
      and type = 'sale';
  v_sale_at := coalesce(v_sale_at, v_payment.created_at);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id,
    'amount', w.amount,
    'status', w.status,
    'reference_id', w.reference_id,
    'created_at', w.created_at,
    'completed_at', w.completed_at
  ) order by w.created_at asc), '[]'::jsonb) into v_withdrawals
  from public.withdrawals w
  where w.creator_id = v_payment.seller_creator_id
    and w.created_at >= v_sale_at;

  -- Flags: refund pending (captured while its sale was never legitimately
  -- kept: order failed / booking failed-or-cancelled / no sale credit yet),
  -- the slot-unavailable capture, and aged non-terminal payments.
  if v_payment.reference_type = 'order' then
    select exists (
      select 1 from public.orders o
      where o.id = v_payment.reference_id and o.status = 'failed'
    ) into v_refund_flag;
  else
    select exists (
      select 1 from public.bookings b
      where b.id = v_payment.reference_id and b.status = 'failed'
    ) into v_slot_unavailable;
    select exists (
      select 1 from public.bookings b
      where b.id = v_payment.reference_id
        and b.status in ('failed', 'cancelled')
    ) into v_refund_flag;
  end if;

  v_refund_flag := v_refund_flag
    or (v_payment.status = 'captured' and not v_sale_exists);
  v_aged := v_payment.status not in ('captured', 'refunded', 'failed')
    and v_payment.created_at < now() - interval '2 days';

  return jsonb_build_object(
    'payment', jsonb_build_object(
      'id', v_payment.id,
      'reference_type', v_payment.reference_type,
      'reference_id', v_payment.reference_id,
      'seller_creator_id', v_payment.seller_creator_id,
      'razorpay_order_id', v_payment.razorpay_order_id,
      'razorpay_payment_id', v_payment.razorpay_payment_id,
      'amount', round(v_payment.amount, 2),
      'currency', v_payment.currency,
      'status', v_payment.status,
      'verified_at', v_payment.verified_at,
      'created_at', v_payment.created_at,
      'updated_at', v_payment.updated_at
    ),
    'reference', v_reference,
    'seller', jsonb_build_object(
      'id', v_payment.seller_creator_id,
      'name', v_seller_name,
      'username', v_seller_username,
      'email', v_seller_email
    ),
    'events', v_events,
    'ledger_entries', v_ledger,
    'withdrawals', v_withdrawals,
    'flags', jsonb_build_object(
      'sale_credited', v_sale_exists,
      'sale_net_amount', coalesce(round(v_sale_net, 2), 0),
      'refund_flag', v_refund_flag,
      'slot_unavailable', v_slot_unavailable,
      'aged', v_aged
    )
  );
end;
$$;

revoke all on function public.admin_payment(uuid) from public, anon;
grant execute on function public.admin_payment(uuid) to authenticated;

comment on function public.admin_payment(uuid) is
  'Admin-only payment detail: full payment row, the linked order/booking summary with snapshot economics (item_title NULL -> (deleted item)), seller identity, the deduplicated webhook event feed (matched via the payment FK or the gateway id embedded in the claim), the append-only ledger rows for the reference, pooled withdrawal hops at/after the sale credit, and derived flags (sale_credited / sale_net_amount / refund_flag / slot_unavailable / aged). Raises payment_not_found (22023).';

-- ----------------------------------------------------------------------------
-- 3. OP WRITE: capture an authorized payment (PIN + audit, idempotent)
--    Thin wrapper over the proven confirm_payment_capture engine: the single
--    atomic path that sets order paid / booking confirmed + locks the slot +
--    creates access + credits the NET ledger. The engine never double-credits.
-- ----------------------------------------------------------------------------
create or replace function public.admin_capture_payment(
  p_payment_id uuid,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_result jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status = 'captured' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'captured');
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_payment.status);
  end if;

  if v_payment.status <> 'authorized' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_payment.status);
  end if;

  if v_payment.razorpay_payment_id is null then
    return jsonb_build_object('ok', false, 'error', 'payment_not_capturable');
  end if;

  v_result := public.confirm_payment_capture(
    v_payment.id,
    v_payment.razorpay_payment_id,
    v_payment.razorpay_order_id
  );

  if (v_result ->> 'ok')::boolean is not true then
    return v_result;
  end if;

  perform public.admin_audit(
    'admin.payment.capture', 'payment', p_payment_id,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_payment.status),
      'after', jsonb_build_object(
        'status', (v_result ->> 'status'),
        'creator_net_amount', (v_result ->> 'creator_net_amount'),
        'slot_unavailable', (v_result ->> 'slot_unavailable')
      )
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', (v_result ->> 'status'),
    'already_captured', (v_result ->> 'already_captured'),
    'slot_unavailable', (v_result ->> 'slot_unavailable'),
    'creator_net_amount', (v_result ->> 'creator_net_amount')
  );
end;
$$;

revoke all on function public.admin_capture_payment(uuid, text) from public, anon;
grant execute on function public.admin_capture_payment(uuid, text) to authenticated;

comment on function public.admin_capture_payment(uuid, text) is
  'Admin OP write: authorized -> captured via the confirm_payment_capture engine (order paid / booking confirmed + slot lock + product access + NET ledger credit). PIN token required; appends admin.payment.capture audit in the same transaction. Idempotent replays return unchanged; slot_unavailable is surfaced when the engine captured money for a slot that was already taken.';

-- ----------------------------------------------------------------------------
-- 4. OP WRITE: fail an in-flight payment (PIN + audit, idempotent)
--    Thin wrapper over fail_payment. Extra fields quoted so the jsonb value
--    can be null without invalidating the audit payload.
-- ----------------------------------------------------------------------------
create or replace function public.admin_fail_payment(
  p_payment_id uuid,
  p_reason text default null,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_result jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status in ('captured', 'refunded') then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', v_payment.status);
  end if;

  if v_payment.status = 'failed' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'failed');
  end if;

  v_result := public.fail_payment(v_payment.id, null);

  perform public.admin_audit(
    'admin.payment.fail', 'payment', p_payment_id,
    jsonb_build_object(
      'reason', v_reason,
      'before', jsonb_build_object('status', v_payment.status),
      'after', jsonb_build_object('status', (v_result ->> 'status'))
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', (v_result ->> 'status'),
    'unchanged', (v_result ->> 'unchanged')
  );
end;
$$;

revoke all on function public.admin_fail_payment(uuid, text, text) from public, anon;
grant execute on function public.admin_fail_payment(uuid, text, text) to authenticated;

comment on function public.admin_fail_payment(uuid, text, text) is
  'Admin OP write: created/pending/authorized -> failed via the fail_payment engine (never regresses captured/refunded). PIN token required; optional reason recorded on the audit row. Idempotent replays return unchanged.';

-- ----------------------------------------------------------------------------
-- 5. FIN WRITE: refund a captured payment (PIN + audit, idempotent)
--    THE single admin refund path (risk R5). Internally invokes the existing
--    refund_payment engine: order -> refunded, booking -> cancelled + slot
--    freed, and an append-only `adjustment` reversal of the exact NET sale
--    credit. Re-runs return unchanged; no double ledger entry is possible.
-- ----------------------------------------------------------------------------
create or replace function public.admin_refund_payment(
  p_payment_id uuid,
  p_reason text,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_reversal numeric(12,2);
  v_result jsonb;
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

  if char_length(v_reason) < 10 then
    return jsonb_build_object('ok', false, 'error', 'reason_too_short');
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'payment_not_found');
  end if;

  if v_payment.status = 'refunded' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'refunded');
  end if;

  if v_payment.status <> 'captured' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_payment.status);
  end if;

  if v_payment.razorpay_payment_id is null then
    return jsonb_build_object('ok', false, 'error', 'payment_not_refundable');
  end if;

  -- Preview the exact reversal: the NET sale credit the engine will reverse.
  select coalesce(sum(l.amount), 0)
  into v_reversal
  from public.ledger_entries l
  where l.reference_type = v_payment.reference_type
    and l.reference_id = v_payment.reference_id
    and l.type = 'sale';

  v_result := public.refund_payment(v_payment.razorpay_payment_id);

  if (v_result ->> 'ok')::boolean is not true then
    return v_result;
  end if;

  perform public.admin_audit(
    'admin.payment.refund', 'payment', p_payment_id,
    jsonb_build_object(
      'reason', v_reason,
      'before', jsonb_build_object(
        'payment_status', v_payment.status,
        'reference_type', v_payment.reference_type,
        'reference_id', v_payment.reference_id
      ),
      'after', jsonb_build_object(
        'payment_status', (v_result ->> 'status'),
        'reference_status',
          case when v_payment.reference_type = 'order' then 'refunded' else 'cancelled' end,
        'ledger_reversal', coalesce(round(-abs(v_reversal), 2), 0)
      )
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', (v_result ->> 'status'),
    'unchanged', (v_result ->> 'already_refunded'),
    'reversal_amount', coalesce(round(-abs(v_reversal), 2), 0),
    'reference_type', v_payment.reference_type,
    'reference_id', v_payment.reference_id
  );
end;
$$;

revoke all on function public.admin_refund_payment(uuid, text, text) from public, anon;
grant execute on function public.admin_refund_payment(uuid, text, text) to authenticated;

comment on function public.admin_refund_payment(uuid, text, text) is
  'Admin FIN write — the single refund path. captured -> refunded via the refund_payment engine: marks the order refunded (or the booking cancelled and frees the slot) and appends one `adjustment` ledger entry reversing the exact NET sale credit. Requires a reason >= 10 chars (recorded on the audit row) and a valid PIN token. Idempotent: re-runs on an already-refunded payment return unchanged with no extra ledger movement.';

commit;