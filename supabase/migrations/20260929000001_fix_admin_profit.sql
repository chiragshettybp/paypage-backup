-- ============================================================================
-- Fix admin_profit: the deployed version's outer source projected only
-- gross/commission/transaction_fee/actual_fee/paid_at, so the totals block
-- referenced columns (x.collected, x.gateway_fee_estimated, ...) that did not
-- exist on the query result (42883/42703 at runtime). Rewrite as a single
-- CTE that derives every profit column once and feeds totals, estimates and
-- buckets from it.
-- ============================================================================

create or replace function public.admin_profit(
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text default 'day'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_bucket_key text;
  v_settings public.platform_settings%rowtype;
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

  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'Invalid bucket.' using errcode = '22023';
  end if;
  v_bucket_key := p_bucket;

  select * into v_settings from public.platform_settings where id = 1;

  return (
    with x as (
      select o.gross_amount as gross,
             o.commission_amount as commission,
             o.transaction_fee_amount as transaction_fee,
             o.commission_amount + o.transaction_fee_amount as collected,
             p.razorpay_fee_amount as gateway_fee_actual,
             case when p.razorpay_fee_amount is null
                  then round(o.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                  else 0 end as gateway_fee_estimated,
             case when p.razorpay_fee_amount is null
                  then round(o.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                  else p.razorpay_fee_amount end as gateway_fee_total,
             (o.commission_amount + o.transaction_fee_amount)
               - case when p.razorpay_fee_amount is null
                      then round(o.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                      else p.razorpay_fee_amount end as profit,
             p.razorpay_fee_amount is not null as actual,
             p.created_at as paid_at
        from public.orders o
        join public.payments p
          on p.reference_type = 'order' and p.reference_id = o.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and o.commission_amount is not null
         and o.transaction_fee_amount is not null
      union all
      select b.gross_amount,
             b.commission_amount,
             b.transaction_fee_amount,
             b.commission_amount + b.transaction_fee_amount,
             p.razorpay_fee_amount,
             case when p.razorpay_fee_amount is null
                  then round(b.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                  else 0 end,
             case when p.razorpay_fee_amount is null
                  then round(b.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                  else p.razorpay_fee_amount end,
             (b.commission_amount + b.transaction_fee_amount)
               - case when p.razorpay_fee_amount is null
                      then round(b.gross_amount * v_settings.razorpay_fee_rate / 100, 2)
                      else p.razorpay_fee_amount end,
             p.razorpay_fee_amount is not null,
             p.created_at
        from public.bookings b
        join public.payments p
          on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured'
         and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null
         and b.transaction_fee_amount is not null
    )
    select jsonb_build_object(
      'generated_at', now(),
      'range', jsonb_build_object('from', p_from, 'to', p_to),
      'bucket', v_bucket_key,
      'estimates', jsonb_build_object(
        'razorpay_fee_rate', v_settings.razorpay_fee_rate,
        'actual_rows', count(*) filter (where x.actual),
        'estimated_rows', count(*) filter (where not x.actual)
      ),
      'totals', jsonb_build_object(
        'gross', round(coalesce(sum(x.gross), 0), 2),
        'commission', round(coalesce(sum(x.commission), 0), 2),
        'transaction_fee', round(coalesce(sum(x.transaction_fee), 0), 2),
        'collected', round(coalesce(sum(x.collected), 0), 2),
        'gateway_fee_actual', round(coalesce(sum(x.gateway_fee_actual), 0), 2),
        'gateway_fee_estimated', round(coalesce(sum(x.gateway_fee_estimated), 0), 2),
        'gateway_fee_total', round(coalesce(sum(x.gateway_fee_total), 0), 2),
        'profit', round(coalesce(sum(x.profit), 0), 2),
        'count', count(*)
      ),
      'buckets', coalesce((
        select jsonb_agg(b order by b.bucket_start)
        from (
          select
            to_char(date_trunc(v_bucket_key, x.paid_at), 'YYYY-MM-DD') as bucket_start,
            round(sum(x.gross), 2) as gross,
            round(sum(x.commission), 2) as commission,
            round(sum(x.transaction_fee), 2) as transaction_fee,
            round(sum(x.collected), 2) as collected,
            round(sum(x.gateway_fee_actual), 2) as gateway_fee_actual,
            round(sum(x.gateway_fee_estimated), 2) as gateway_fee_estimated,
            round(sum(x.gateway_fee_total), 2) as gateway_fee_total,
            round(sum(x.profit), 2) as profit,
            count(*) as count,
            count(*) filter (where x.actual) as actual_rows,
            count(*) filter (where not x.actual) as estimated_rows
          from x
          group by date_trunc(v_bucket_key, x.paid_at)
        ) b
      ), '[]'::jsonb)
    )
    from x
  );
end;
$$;

revoke all on function public.admin_profit(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.admin_profit(timestamptz, timestamptz, text) to authenticated;

comment on function public.admin_profit(timestamptz, timestamptz, text) is
  'Admin-only Profit report. Profit = platform collected (commission + transaction fee) minus the gateway fee, using the ACTUAL Razorpay fee (payments.razorpay_fee_amount) where recorded and the configured default rate (settings.razorpay_fee_rate) otherwise. DERIVED / estimate-labeled; never drives payouts. Max range 365 days; no buyer PII.';