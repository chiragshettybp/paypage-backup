-- ============================================================================
-- PayPage — Admin Phase 3: data foundation & platform aggregates
--
--  1. admin_withdrawal_stats()  — exact per-status {count, amount} for
--     pending|approved|rejected|completed. Replaces the client-side capped sum
--     (500 rows/status) in useAdminWithdrawalStats. SECURITY DEFINER +
--     is_admin() + authenticated-only grant (as existing admin RPCs).
--  2. admin_platform_stats(p_from, p_to) — one jsonb object for the Overview
--     (architecture §18.9). Server computes; the browser never aggregates.
--  3. Defensive created_at indexes for the new window aggregates.
--
-- EXACT ORDERING (the authoritative definitions, used consistently downstream):
--  - Creators total/active/suspended     : profiles WHERE role='creator'
--                                          bounded by profiles.created_at.
--  - Products draft/published/archived   : products bounded by products.created_at.
--  - Sessions active/inactive/archived   : sessions bounded by sessions.created_at.
--  - Orders paid_count + gross           : orders status='paid'
--                                          bounded by orders.created_at.
--  - Bookings confirmed_count + gross    : bookings status='confirmed'
--                                          bounded by bookings.created_at.
--  - GTV (gross_volume)                  : orders(paid).gross_amount +
--                                          bookings(confirmed).gross_amount
--                                          (authoritative, §18.9).
--  - Platform take                       : sum(commission_amount +
--                                          transaction_fee_amount) over order/
--                                          booking snapshot columns joined to a
--                                          CAPTURED payment (join payments,
--                                          status='captured') — the authoritative
--                                          take (§18.9/§18.10), bounded by
--                                          payment.created_at.
--  - Balances total                      : sum(ledger_entries.amount) — ledger-
--                                          derived net window movement, bounded
--                                          by ledger created_at (§18.9).
--  - Pending withdrawals                 : withdrawals status='pending'
--                                          bounded by withdrawals.created_at.
--  - Open reconciliation findings        : null-safe placeholder = 0 until
--                                          Phase 12 reconciliation lands.
--  - Aged payments count                 : payments status='captured' whose
--                                          capture time (verified_at fallback
--                                          updated_at/created_at) is inside the
--                                          range AND older than 24 h AND whose
--                                          reference is NOT completed (order not
--                                          'paid' / booking not 'confirmed').
--
-- ALL aggregates are limit-free window sums bounded by the time range.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. admin_withdrawal_stats() — exact per-status counts/amounts
-- ----------------------------------------------------------------------------
create or replace function public.admin_withdrawal_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pending_count bigint;
  v_pending_amount numeric(12,2);
  v_approved_count bigint;
  v_approved_amount numeric(12,2);
  v_rejected_count bigint;
  v_rejected_amount numeric(12,2);
  v_completed_count bigint;
  v_completed_amount numeric(12,2);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select count(*), coalesce(sum(amount), 0)
    into v_pending_count, v_pending_amount
    from public.withdrawals where status = 'pending';

  select count(*), coalesce(sum(amount), 0)
    into v_approved_count, v_approved_amount
    from public.withdrawals where status = 'approved';

  select count(*), coalesce(sum(amount), 0)
    into v_rejected_count, v_rejected_amount
    from public.withdrawals where status = 'rejected';

  select count(*), coalesce(sum(amount), 0)
    into v_completed_count, v_completed_amount
    from public.withdrawals where status = 'completed';

  return jsonb_build_object(
    'pending',   jsonb_build_object('count', v_pending_count,   'amount', round(v_pending_amount,   2)),
    'approved',  jsonb_build_object('count', v_approved_count,  'amount', round(v_approved_amount,  2)),
    'rejected',  jsonb_build_object('count', v_rejected_count,  'amount', round(v_rejected_amount,  2)),
    'completed', jsonb_build_object('count', v_completed_count, 'amount', round(v_completed_amount, 2))
  );
end;
$$;

revoke all on function public.admin_withdrawal_stats() from public, anon;
grant execute on function public.admin_withdrawal_stats() to authenticated;

comment on function public.admin_withdrawal_stats() is
  'Admin-only exact per-status {count, amount} for pending|approved|rejected|completed withdrawals. Replaces the previous client-side capped sum (500 rows/status): this RPC is the only stats source.';

-- ----------------------------------------------------------------------------
-- 2. admin_platform_stats(p_from, p_to) — one jsonb object for the Overview
-- ----------------------------------------------------------------------------
create or replace function public.admin_platform_stats(
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_creators_total bigint;
  v_creators_active bigint;
  v_creators_suspended bigint;
  v_products_draft bigint;
  v_products_published bigint;
  v_products_archived bigint;
  v_sessions_active bigint;
  v_sessions_inactive bigint;
  v_sessions_archived bigint;
  v_orders_paid_count bigint;
  v_orders_gross numeric(12,2);
  v_bookings_confirmed_count bigint;
  v_bookings_gross numeric(12,2);
  v_platform_take numeric(12,2);
  v_balances_total numeric(12,2);
  v_pending_count bigint;
  v_pending_amount numeric(12,2);
  v_aged_payments bigint;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_from is null or p_to is null then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  if p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
  end if;
  if (p_to - p_from) > interval '365 days' then
    raise exception 'Date range cannot exceed 365 days.' using errcode = '22023';
  end if;

  -- Creators (role='creator' only; admins are operators, not sellers)
  select count(*),
         count(*) filter (where is_suspended = false),
         count(*) filter (where is_suspended = true)
    into v_creators_total, v_creators_active, v_creators_suspended
    from public.profiles
    where role = 'creator'
      and created_at >= p_from and created_at <= p_to;

  -- Content catalogue by status
  select count(*) filter (where status = 'draft'),
         count(*) filter (where status = 'published'),
         count(*) filter (where status = 'archived')
    into v_products_draft, v_products_published, v_products_archived
    from public.products
    where created_at >= p_from and created_at <= p_to;

  select count(*) filter (where status = 'active'),
         count(*) filter (where status = 'inactive'),
         count(*) filter (where status = 'archived')
    into v_sessions_active, v_sessions_inactive, v_sessions_archived
    from public.sessions
    where created_at >= p_from and created_at <= p_to;

  -- Paid orders / confirmed bookings (counts + gross)
  select count(*), coalesce(sum(gross_amount), 0)
    into v_orders_paid_count, v_orders_gross
    from public.orders
    where status = 'paid'
      and created_at >= p_from and created_at <= p_to;

  select count(*), coalesce(sum(gross_amount), 0)
    into v_bookings_confirmed_count, v_bookings_gross
    from public.bookings
    where status = 'confirmed'
      and created_at >= p_from and created_at <= p_to;

  -- Platform take: snapshot commission + transaction fee of orders/bookings
  -- linked to a CAPTURED payment (authoritative, §18.9/§18.10). Bounded by the
  -- payment's created_at (the day money actually moved).
  select coalesce(sum(x.take), 0) into v_platform_take
    from (
      select o.commission_amount + o.transaction_fee_amount as take
        from public.orders o
        join public.payments p
          on p.reference_type = 'order' and p.reference_id = o.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and o.commission_amount is not null
         and o.transaction_fee_amount is not null
      union all
      select b.commission_amount + b.transaction_fee_amount
        from public.bookings b
        join public.payments p
          on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null
         and b.transaction_fee_amount is not null
    ) x;

  -- Balances total: net ledger movement inside the window (ledger-derived).
  select coalesce(sum(amount), 0) into v_balances_total
    from public.ledger_entries
    where created_at >= p_from and created_at <= p_to;

  -- Pending withdrawals in the window
  select count(*), coalesce(sum(amount), 0)
    into v_pending_count, v_pending_amount
    from public.withdrawals
    where status = 'pending'
      and created_at >= p_from and created_at <= p_to;

  -- Aged payments: captured within the range, older than 24 h, reference not
  -- completed (order not paid / booking not confirmed).
  select count(*) into v_aged_payments
    from public.payments p
    left join public.orders o on p.reference_type = 'order' and o.id = p.reference_id
    left join public.bookings b on p.reference_type = 'booking' and b.id = p.reference_id
    where p.status = 'captured'
      and coalesce(p.verified_at, p.updated_at, p.created_at) >= p_from
      and coalesce(p.verified_at, p.updated_at, p.created_at) <= p_to
      and coalesce(p.verified_at, p.updated_at, p.created_at) < now() - interval '24 hours'
      and coalesce(o.status, b.status) is distinct from 'paid'
      and coalesce(o.status, b.status) is distinct from 'confirmed';

  return jsonb_build_object(
    'generated_at', now(),
    'range', jsonb_build_object(
      'from', p_from,
      'to', p_to
    ),
    'creators', jsonb_build_object(
      'total', v_creators_total,
      'active', v_creators_active,
      'suspended', v_creators_suspended
    ),
    'products', jsonb_build_object(
      'draft', v_products_draft,
      'published', v_products_published,
      'archived', v_products_archived
    ),
    'sessions', jsonb_build_object(
      'active', v_sessions_active,
      'inactive', v_sessions_inactive,
      'archived', v_sessions_archived
    ),
    'orders', jsonb_build_object(
      'paid_count', v_orders_paid_count,
      'gross_amount', round(v_orders_gross, 2)
    ),
    'bookings', jsonb_build_object(
      'confirmed_count', v_bookings_confirmed_count,
      'gross_amount', round(v_bookings_gross, 2)
    ),
    'gross_volume', round((v_orders_gross + v_bookings_gross), 2),
    'platform_take', round(v_platform_take, 2),
    'balances_total', round(v_balances_total, 2),
    'pending_withdrawals', jsonb_build_object(
      'count', v_pending_count,
      'amount', round(v_pending_amount, 2)
    ),
    'open_reconciliation_findings', 0,
    'aged_payments', v_aged_payments
  );
end;
$$;

revoke all on function public.admin_platform_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_platform_stats(timestamptz, timestamptz) to authenticated;

comment on function public.admin_platform_stats(timestamptz, timestamptz) is
  'Admin-only time-bounded platform aggregates for the Overview. All values are limit-free window sums bounded by created_at/capture timestamps inside [p_from, p_to]; platform take is the authoritative commission+fee snapshot over captured payments. Range capped at 365 days.';

-- ----------------------------------------------------------------------------
-- 3. Defensive created_at indexes for the new window aggregates
-- ----------------------------------------------------------------------------
create index if not exists profiles_created_at_idx
  on public.profiles (created_at);
create index if not exists products_created_at_idx
  on public.products (created_at);
create index if not exists sessions_created_at_idx
  on public.sessions (created_at);

commit;