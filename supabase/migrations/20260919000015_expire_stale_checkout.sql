-- ============================================================================
-- PayPage — Expire stale checkouts (abandoned "Awaiting payment" rows)
--
-- Any payment still in-flight (created/pending/authorized) 30 minutes after
-- intent creation is dead: the Razorpay popup was abandoned. Mark it failed
-- together with its pending order/booking so dashboards, earnings,
-- balances and lists stop showing phantom "awaiting" rows.
--
-- Money safety:
--   - No ledger entries exist for pending rows (credits are written only at
--     capture), so expiry is status-only and fully reversible by a later
--     genuine capture: confirm_payment_capture still honours funds Razorpay
--     actually captured.
--   - Rows already captured/refunded/paid/confirmed are never touched.
--   - `for update ... skip locked` so the sweeper never blocks live traffic.
--
-- Scheduled every 5 minutes via pg_cron + one immediate cleanup run.
-- ============================================================================

begin;

create extension if not exists pg_cron;

create or replace function public.expire_stale_checkout()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - interval '30 minutes';
  v_payments integer := 0;
  v_orders integer := 0;
  v_bookings integer := 0;
begin
  -- 1. Stale in-flight payments -> failed.
  with stale as (
    select id
    from public.payments
    where status in ('created', 'pending', 'authorized')
      and created_at < v_cutoff
    for update skip locked
  )
  update public.payments p
  set status = 'failed'
  from stale s
  where p.id = s.id;
  get diagnostics v_payments = row_count;

  -- 2. Their pending orders -> failed (skip any captured/refunded payment).
  with stale as (
    select o.id
    from public.orders o
    where o.status = 'pending'
      and o.created_at < v_cutoff
      and not exists (
        select 1
        from public.payments p
        where p.reference_type = 'order'
          and p.reference_id = o.id
          and p.status in ('captured', 'refunded')
      )
    for update of o skip locked
  )
  update public.orders o
  set status = 'failed'
  from stale s
  where o.id = s.id;
  get diagnostics v_orders = row_count;

  -- 3. Their pending bookings -> failed (slots were never locked, nothing to free).
  with stale as (
    select b.id
    from public.bookings b
    where b.status = 'pending'
      and b.created_at < v_cutoff
      and not exists (
        select 1
        from public.payments p
        where p.reference_type = 'booking'
          and p.reference_id = b.id
          and p.status in ('captured', 'refunded')
      )
    for update of b skip locked
  )
  update public.bookings b
  set status = 'failed'
  from stale s
  where b.id = s.id;
  get diagnostics v_bookings = row_count;

  return jsonb_build_object(
    'ok', true,
    'expired_payments', v_payments,
    'expired_orders', v_orders,
    'expired_bookings', v_bookings
  );
end;
$$;

revoke all on function public.expire_stale_checkout() from public, anon, authenticated;
grant execute on function public.expire_stale_checkout() to service_role;

comment on function public.expire_stale_checkout() is
  'Sweeper for abandoned checkouts: fails payments/orders/bookings still in-flight 30 minutes after creation. Status-only; captured funds are still honoured by confirm_payment_capture.';

-- Schedule every 5 minutes + one immediate cleanup run.
select cron.schedule('expire-stale-checkout', '*/5 * * * *', $$select public.expire_stale_checkout()$$);
select public.expire_stale_checkout();

commit;
