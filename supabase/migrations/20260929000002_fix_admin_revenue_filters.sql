-- ----------------------------------------------------------------------------
-- Fix admin_revenue_summary filter semantics.
--
-- The migration contract (and the regression suite) states that optional
-- creator/product/session filters narrow EVERY section. The as-deployed body
-- kept the unfiltered opposite side in the two-sided aggregates: with a
-- product filter the booking rows were still counted (bookings have no
-- product), and with a session filter the order rows were still counted.
--
-- Corrections applied to the four two-sided subqueries (totals source,
-- buckets source, by_creator source, fee_versions source):
--   * order      rows: require p_session IS NULL   (orders have no session)
--   * booking    rows: require p_product IS NULL   (bookings have no product)
--   * by_creator additionally honors p_creator (was missing entirely).
--
-- by_product / by_session are single-sided and already narrow on their own
-- dimension; per the documented contract they stay whole for the opposite
-- filter, so they are unchanged.
-- ----------------------------------------------------------------------------
create or replace function public.admin_revenue_summary(
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text default 'day',
  p_creator uuid default null,
  p_product uuid default null,
  p_session uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_bucket_key text;
  v_range_check interval := '365 days';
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
  if (p_to - p_from) > v_range_check then
    raise exception 'Date range cannot exceed 365 days.' using errcode = '22023';
  end if;

  if p_bucket not in ('day', 'week', 'month') then
    raise exception 'Invalid bucket.' using errcode = '22023';
  end if;
  v_bucket_key := p_bucket;

  return (
    select jsonb_build_object(
      'generated_at', now(),
      'range', jsonb_build_object('from', p_from, 'to', p_to),
      'bucket', v_bucket_key,
      'totals', jsonb_build_object(
        'gross', round(coalesce(sum(x.gross), 0), 2),
        'commission', round(coalesce(sum(x.commission), 0), 2),
        'transaction_fee', round(coalesce(sum(x.transaction_fee), 0), 2),
        'platform_take', round(coalesce(sum(x.commission + x.transaction_fee), 0), 2),
        'creator_net', round(coalesce(sum(x.creator_net), 0), 2),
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
            round(sum(x.commission + x.transaction_fee), 2) as platform_take,
            round(sum(x.creator_net), 2) as creator_net,
            count(*) as count
          from (
            select o.gross_amount as gross,
                   o.commission_amount as commission,
                   o.transaction_fee_amount as transaction_fee,
                   o.creator_net_amount as creator_net,
                   p.created_at::timestamptz as paid_at
              from public.orders o
              join public.payments p
                on p.reference_type = 'order' and p.reference_id = o.id
             where p.status = 'captured'
               and p.created_at >= p_from and p.created_at <= p_to
               and o.commission_amount is not null
               and o.transaction_fee_amount is not null
               and (p_creator is null or o.seller_creator_id = p_creator)
               and (p_product is null or o.product_id = p_product)
               and (p_session is null)
            union all
            select b.gross_amount,
                   b.commission_amount,
                   b.transaction_fee_amount,
                   b.creator_net_amount,
                   p.created_at::timestamptz
              from public.bookings b
              join public.payments p
                on p.reference_type = 'booking' and p.reference_id = b.id
             where p.status = 'captured'
               and p.created_at >= p_from and p.created_at <= p_to
               and b.commission_amount is not null
               and b.transaction_fee_amount is not null
               and (p_creator is null or b.seller_creator_id = p_creator)
               and (p_session is null or b.session_id = p_session)
               and (p_product is null)
          ) x
          group by date_trunc(v_bucket_key, x.paid_at)
        ) b
      ), '[]'::jsonb),
      'by_creator', coalesce((
        select jsonb_agg(r order by r.gross desc)
        from (
          select cr.username as creator_username,
                 cr.name as creator_name,
                 round(coalesce(sum(x.gross), 0), 2) as gross,
                 round(coalesce(sum(x.commission + x.transaction_fee), 0), 2) as platform_take,
                 round(coalesce(sum(x.creator_net), 0), 2) as creator_net,
                 count(*) as count
            from (
              select o.seller_creator_id as seller_id, o.gross_amount as gross,
                     o.commission_amount as commission, o.transaction_fee_amount as transaction_fee,
                     o.creator_net_amount as creator_net
                from public.orders o
                join public.payments p
                  on p.reference_type = 'order' and p.reference_id = o.id
               where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
                 and o.commission_amount is not null and o.transaction_fee_amount is not null
                 and (p_creator is null or o.seller_creator_id = p_creator)
                 and (p_product is null or o.product_id = p_product)
                 and (p_session is null)
              union all
              select b.seller_creator_id, b.gross_amount,
                     b.commission_amount, b.transaction_fee_amount, b.creator_net_amount
                from public.bookings b
                join public.payments p
                  on p.reference_type = 'booking' and p.reference_id = b.id
               where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
                 and b.commission_amount is not null and b.transaction_fee_amount is not null
                 and (p_creator is null or b.seller_creator_id = p_creator)
                 and (p_session is null or b.session_id = p_session)
                 and (p_product is null)
            ) x
            join public.profiles cr on cr.id = x.seller_id
           group by cr.username, cr.name
           order by sum(x.gross) desc
           limit 100
        ) r
      ), '[]'::jsonb),
      'by_product', coalesce((
        select jsonb_agg(r order by r.gross desc)
        from (
          select pr.title as product_title,
                 round(sum(o.gross_amount), 2) as gross,
                 round(sum(o.commission_amount + o.transaction_fee_amount), 2) as platform_take,
                 count(*) as count
            from public.orders o
            join public.payments p
              on p.reference_type = 'order' and p.reference_id = o.id
            join public.products pr on pr.id = o.product_id
           where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
             and o.commission_amount is not null and o.transaction_fee_amount is not null
             and (p_creator is null or o.seller_creator_id = p_creator)
             and (p_product is null or o.product_id = p_product)
           group by pr.title
           order by sum(o.gross_amount) desc
           limit 100
        ) r
      ), '[]'::jsonb),
      'by_session', coalesce((
        select jsonb_agg(r order by r.gross desc)
        from (
          select se.title as session_title,
                 round(sum(b.gross_amount), 2) as gross,
                 round(sum(b.commission_amount + b.transaction_fee_amount), 2) as platform_take,
                 count(*) as count
            from public.bookings b
            join public.payments p
              on p.reference_type = 'booking' and p.reference_id = b.id
            join public.sessions se on se.id = b.session_id
           where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
             and b.commission_amount is not null and b.transaction_fee_amount is not null
             and (p_creator is null or b.seller_creator_id = p_creator)
             and (p_session is null or b.session_id = p_session)
           group by se.title
           order by sum(b.gross_amount) desc
           limit 100
        ) r
      ), '[]'::jsonb),
      'fee_versions', coalesce((
        select jsonb_agg(v order by v.config_version)
        from (
          select x.config_version,
                 round(sum(x.gross), 2) as gross,
                 round(sum(x.commission), 2) as commission,
                 round(sum(x.transaction_fee), 2) as transaction_fee,
                 round(sum(x.commission + x.transaction_fee), 2) as platform_take,
                 count(*) as count
            from (
              select o.fee_config_version as config_version, o.gross_amount as gross,
                     o.commission_amount as commission, o.transaction_fee_amount as transaction_fee
                from public.orders o
                join public.payments p
                  on p.reference_type = 'order' and p.reference_id = o.id
               where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
                 and o.commission_amount is not null and o.transaction_fee_amount is not null
                 and (p_creator is null or o.seller_creator_id = p_creator)
                 and (p_product is null or o.product_id = p_product)
                 and (p_session is null)
              union all
              select b.fee_config_version, b.gross_amount,
                     b.commission_amount, b.transaction_fee_amount
                from public.bookings b
                join public.payments p
                  on p.reference_type = 'booking' and p.reference_id = b.id
               where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
                 and b.commission_amount is not null and b.transaction_fee_amount is not null
                 and (p_creator is null or b.seller_creator_id = p_creator)
                 and (p_session is null or b.session_id = p_session)
                 and (p_product is null)
            ) x
          group by x.config_version
        ) v
      ), '[]'::jsonb)
    )
    from (
      select o.gross_amount as gross, o.commission_amount as commission,
             o.transaction_fee_amount as transaction_fee, o.creator_net_amount as creator_net,
             p.created_at as paid_at, o.seller_creator_id as seller_id, o.product_id as product_id,
             null as session_id
        from public.orders o
        join public.payments p on p.reference_type = 'order' and p.reference_id = o.id
       where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
         and o.commission_amount is not null and o.transaction_fee_amount is not null
         and (p_creator is null or o.seller_creator_id = p_creator)
         and (p_product is null or o.product_id = p_product)
         and (p_session is null)
      union all
      select b.gross_amount, b.commission_amount, b.transaction_fee_amount, b.creator_net_amount,
             p.created_at, b.seller_creator_id, null, b.session_id
        from public.bookings b
        join public.payments p on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null and b.transaction_fee_amount is not null
         and (p_creator is null or b.seller_creator_id = p_creator)
         and (p_session is null or b.session_id = p_session)
         and (p_product is null)
    ) x
  );
end;
$$;

revoke all on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) to authenticated;

comment on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) is
  'Admin-only Revenue report (captured side). Buckets gross/commission/transaction-fee/net-to-creator by day|week|month, plus creator/product/session top-N (LIMIT 100) and a fee-version breakdown. Uses the SAME captured-side definition as admin_platform_stats platform take, so the Revenue total equals the Overview take for the same window. Optional creator/product/session filters narrow every section: a session filter excludes order rows (orders have no session) and a product filter excludes booking rows (bookings have no product); by_product/by_session stay whole for the opposite-side filter. Max range 365 days; no buyer PII.';