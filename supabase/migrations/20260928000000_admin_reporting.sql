-- ============================================================================
-- PayPage — Phase 14: Revenue & Profit reporting (admin_reporting)
--
-- Closes the Phase 14 contract (docs/adminphase.md §17) and the risk items it
-- targets (docs/adminfeatures.md §10 / R2 / R3):
--
--  (1) `payments.razorpay_fee_amount` — the ACTUAL Razorpay gateway fee + tax
--      (INR) recorded from Razorpay payment data (webhook / verify / backfill).
--      NULL until a real fee is captured; reports fall back to the configured
--      default rate (settings.razorpay_fee_rate) for rows without one. No
--      estimates are ever persisted as actuals, so historical rows keep their
--      values while the mix is always visible in the report.
--  (2) `platform_settings.razorpay_fee_rate` — the default/fallback gateway fee
--      rate (default 2.4%), versioned like every other settings column and
--      validated by the same OPTIONAL lock. Used ONLY for the estimate side of
--      the profit report; recorded actuals always win.
--  (3) `record_payment_gateway_fee` — idempotent (set-if-null) writer for the
--      actual fee, service-role only. Sold via the capture webhook, the verify
--      path, and the backfill edge function.
--  (4) `admin_revenue_summary` — the Revenue screen contract: captured-side
--      buckets (gross / commission / transaction fee / net-to-creator) plus
--      creator, product and session top-N (LIMIT 100 server-side) and a
--      fee-version breakdown (fee_config_version = settings version at purchase).
--      Uses the SAME captured-side definition as admin_platform_stats take
--      (orders/bookings joined to a status='captured' payment, bounded by
--      payment.created_at) so the Revenue total ALWAYS equals the Overview take
--      for the same window.
--  (5) `admin_profit` — the Profit screen contract: platform collected
--      (commission + transaction fee) minus the gateway fee, using the stored
--      ACTUAL Razorpay fee where present and the configured default rate
--      otherwise. Deliberately DERIVED / estimate-labeled; never wired to
--      payout/reconciliation math.
--
-- Migration name matches the phase naming (collected as ..._admin_reporting.sql).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Actual gateway fee column on payments (set-if-null recorded actuals).
-- ----------------------------------------------------------------------------
alter table public.payments
  add column if not exists razorpay_fee_amount numeric(12,2);

comment on column public.payments.razorpay_fee_amount is
  'Actual Razorpay gateway fee + tax in INR recorded from Razorpay payment data (webhook / verify / backfill). NULL until captured; profit reports estimate the gateway cost at platform_settings.razorpay_fee_rate when this is NULL.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'payments_razorpay_fee_amount_check'
      and conrelid = 'public.payments'::regclass
  ) then
    alter table public.payments
      add constraint payments_razorpay_fee_amount_check
      check (razorpay_fee_amount is null or razorpay_fee_amount >= 0);
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. Default gateway fee rate on platform_settings (versioned, validated).
-- ----------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists razorpay_fee_rate numeric(5,2) not null default 2.4;

comment on column public.platform_settings.razorpay_fee_rate is
  'Default/fallback Razorpay gateway fee rate (%) for the profit report when a payment has no recorded actual fee. Versioned and validated like every settings column.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_razorpay_fee_rate_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_razorpay_fee_rate_check
      check (razorpay_fee_rate >= 0 and razorpay_fee_rate <= 100);
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 3. Version-bump trigger: ANY settings change (incl. razorpay_fee_rate)
--    advances the optimistic-lock token.
-- ----------------------------------------------------------------------------
create or replace function public.bump_platform_settings_version()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.commission_rate is distinct from old.commission_rate
     or new.transaction_fee_rate is distinct from old.transaction_fee_rate
     or new.minimum_withdrawal_amount is distinct from old.minimum_withdrawal_amount
     or new.admin_pin_expiry_minutes is distinct from old.admin_pin_expiry_minutes
     or new.audit_retention_days is distinct from old.audit_retention_days
     or new.operational_captured_age_hours is distinct from old.operational_captured_age_hours
     or new.operational_approved_age_days is distinct from old.operational_approved_age_days
     or new.profit_margin_rate is distinct from old.profit_margin_rate
     or new.razorpay_fee_rate is distinct from old.razorpay_fee_rate then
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
-- 4. Extend the ONLY sanctioned settings writer with razorpay_fee_rate.
--    PIN class maintained: SECURITY DEFINER + admin gate + token gate + audit.
-- ----------------------------------------------------------------------------
create or replace function public.update_platform_settings(
  p_commission_rate numeric,
  p_transaction_fee_rate numeric,
  p_minimum_withdrawal_amount numeric,
  p_admin_pin_expiry_minutes integer,
  p_audit_retention_days integer,
  p_operational_captured_age_hours integer,
  p_operational_approved_age_days integer,
  p_profit_margin_rate numeric,
  p_razorpay_fee_rate numeric,
  p_version integer,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row   public.platform_settings%rowtype;
  v_before jsonb;
  v_after  jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if p_commission_rate < 0 or p_commission_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'commission_out_of_range');
  end if;
  if p_transaction_fee_rate < 0 or p_transaction_fee_rate > 50 then
    return jsonb_build_object('ok', false, 'error', 'transaction_fee_out_of_range');
  end if;
  if (p_commission_rate + p_transaction_fee_rate) >= 100 then
    return jsonb_build_object('ok', false, 'error', 'fee_sum_invalid');
  end if;
  if p_minimum_withdrawal_amount < 0 then
    return jsonb_build_object('ok', false, 'error', 'minimum_withdrawal_out_of_range');
  end if;
  if p_admin_pin_expiry_minutes < 1 or p_admin_pin_expiry_minutes > 1440 then
    return jsonb_build_object('ok', false, 'error', 'pin_expiry_out_of_range');
  end if;
  if p_audit_retention_days is not null and p_audit_retention_days < 1 then
    return jsonb_build_object('ok', false, 'error', 'audit_retention_out_of_range');
  end if;
  if p_operational_captured_age_hours < 1 then
    return jsonb_build_object('ok', false, 'error', 'operational_captured_age_out_of_range');
  end if;
  if p_operational_approved_age_days < 1 then
    return jsonb_build_object('ok', false, 'error', 'operational_approved_age_out_of_range');
  end if;
  if p_profit_margin_rate < 0 or p_profit_margin_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'profit_margin_out_of_range');
  end if;
  if p_razorpay_fee_rate < 0 or p_razorpay_fee_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'razorpay_fee_out_of_range');
  end if;

  select * into v_row from public.platform_settings where id = 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'settings_not_found');
  end if;

  if v_row.version is distinct from p_version then
    return jsonb_build_object(
      'ok', false,
      'error', 'version_conflict',
      'settings', to_jsonb(v_row)
    );
  end if;

  v_before := jsonb_build_object(
    'commission_rate', v_row.commission_rate,
    'transaction_fee_rate', v_row.transaction_fee_rate,
    'minimum_withdrawal_amount', v_row.minimum_withdrawal_amount,
    'admin_pin_expiry_minutes', v_row.admin_pin_expiry_minutes,
    'audit_retention_days', v_row.audit_retention_days,
    'operational_captured_age_hours', v_row.operational_captured_age_hours,
    'operational_approved_age_days', v_row.operational_approved_age_days,
    'profit_margin_rate', v_row.profit_margin_rate,
    'razorpay_fee_rate', v_row.razorpay_fee_rate
  );

  update public.platform_settings set
    commission_rate              = p_commission_rate,
    transaction_fee_rate         = p_transaction_fee_rate,
    minimum_withdrawal_amount    = p_minimum_withdrawal_amount,
    admin_pin_expiry_minutes     = p_admin_pin_expiry_minutes,
    audit_retention_days         = p_audit_retention_days,
    operational_captured_age_hours = p_operational_captured_age_hours,
    operational_approved_age_days  = p_operational_approved_age_days,
    profit_margin_rate           = p_profit_margin_rate,
    razorpay_fee_rate            = p_razorpay_fee_rate,
    updated_by                   = auth.uid()
  where id = 1
  returning * into v_row;

  v_after := jsonb_build_object(
    'commission_rate', v_row.commission_rate,
    'transaction_fee_rate', v_row.transaction_fee_rate,
    'minimum_withdrawal_amount', v_row.minimum_withdrawal_amount,
    'admin_pin_expiry_minutes', v_row.admin_pin_expiry_minutes,
    'audit_retention_days', v_row.audit_retention_days,
    'operational_captured_age_hours', v_row.operational_captured_age_hours,
    'operational_approved_age_days', v_row.operational_approved_age_days,
    'profit_margin_rate', v_row.profit_margin_rate,
    'razorpay_fee_rate', v_row.razorpay_fee_rate
  );

  perform public.admin_audit(
    'admin.settings.update',
    'platform_settings',
    '00000000-0000-0000-0000-000000000001'::uuid,
    jsonb_build_object('before', v_before, 'after', v_after)
  );

  return jsonb_build_object('ok', true, 'settings', to_jsonb(v_row));
end;
$$;

revoke all on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, integer, text) from public, anon;
grant execute on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, integer, text) to authenticated;

comment on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, integer, text) is
  'Admin-only settings write. Admin + PIN gate, domain bounds (R2 net-positive fee sum), version optimistic lock returning the live row on conflict, stamps updated_by = auth.uid(), and appends a before/after admin_audit_log row.';

-- ----------------------------------------------------------------------------
-- 5. record_payment_gateway_fee — idempotent (set-if-null) writer for the
--    actual Razorpay fee. Service-role only; the estimate is NEVER stored.
-- ----------------------------------------------------------------------------
create or replace function public.record_payment_gateway_fee(
  p_payment_id uuid,
  p_fee_inr numeric default 0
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

  if p_fee_inr is null or p_fee_inr < 0 then
    return jsonb_build_object('ok', false, 'error', 'fee_out_of_range');
  end if;

  -- Set-if-null: the FIRST real fee wins. Replays/backfills never overwrite a
  -- recorded actual, preserving the historical transaction value.
  if v_payment.razorpay_fee_amount is null then
    update public.payments
      set razorpay_fee_amount = round(p_fee_inr, 2)
      where id = p_payment_id;
    return jsonb_build_object('ok', true, 'recorded', true);
  end if;

  return jsonb_build_object('ok', true, 'recorded', false, 'razorpay_fee_amount', v_payment.razorpay_fee_amount);
end;
$$;

revoke all on function public.record_payment_gateway_fee(uuid, numeric) from public, anon, authenticated;
grant execute on function public.record_payment_gateway_fee(uuid, numeric) to service_role;

comment on function public.record_payment_gateway_fee(uuid, numeric) is
  'Idempotent (set-if-null) writer for the actual Razorpay gateway fee + tax in INR. Service-role only — called by the capture webhook, the verify path, and the backfill edge function. Never stores estimates.';

-- ----------------------------------------------------------------------------
-- 6. admin_revenue_summary — the Revenue screen contract (§17).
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
                 and (p_product is null or o.product_id = p_product)
              union all
              select b.seller_creator_id, b.gross_amount,
                     b.commission_amount, b.transaction_fee_amount, b.creator_net_amount
                from public.bookings b
                join public.payments p
                  on p.reference_type = 'booking' and p.reference_id = b.id
               where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
                 and b.commission_amount is not null and b.transaction_fee_amount is not null
                 and (p_session is null or b.session_id = p_session)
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
      union all
      select b.gross_amount, b.commission_amount, b.transaction_fee_amount, b.creator_net_amount,
             p.created_at, b.seller_creator_id, null, b.session_id
        from public.bookings b
        join public.payments p on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null and b.transaction_fee_amount is not null
         and (p_creator is null or b.seller_creator_id = p_creator)
         and (p_session is null or b.session_id = p_session)
    ) x
  );
end;
$$;

revoke all on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) to authenticated;

comment on function public.admin_revenue_summary(timestamptz, timestamptz, text, uuid, uuid, uuid) is
  'Admin-only Revenue report (captured side). Buckets gross/commission/transaction-fee/net-to-creator by day|week|month, plus creator/product/session top-N (LIMIT 100) and a fee-version breakdown. Uses the SAME captured-side definition as admin_platform_stats platform take, so the Revenue total equals the Overview take for the same window. Optional creator/product/session filters narrow every section. Max range 365 days; no buyer PII.';

-- ----------------------------------------------------------------------------
-- 7. admin_profit — net profit after the ACTUAL Razorpay gateway fee.
--    DERIVED / estimate-labeled by construction; never wired to payouts.
-- ----------------------------------------------------------------------------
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
    select jsonb_build_object(
      'generated_at', now(),
      'range', jsonb_build_object('from', p_from, 'to', p_to),
      'bucket', v_bucket_key,
      'estimates', jsonb_build_object(
        'razorpay_fee_rate', v_settings.razorpay_fee_rate,
        'actual_rows', count(*) filter (where x.actual_fee is not null),
        'estimated_rows', count(*) filter (where x.actual_fee is null)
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
            count(*) filter (where x.actual_fee is not null) as actual_rows,
            count(*) filter (where x.actual_fee is null) as estimated_rows
          from (
            select o.gross_amount as gross,
                   o.commission_amount as commission,
                   o.transaction_fee_amount as transaction_fee,
                   o.commission_amount + o.transaction_fee_amount as collected,
                   p.razorpay_fee_amount as actual_fee,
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
                   p.created_at
              from public.bookings b
              join public.payments p
                on p.reference_type = 'booking' and p.reference_id = b.id
             where p.status = 'captured'
               and p.created_at >= p_from and p.created_at <= p_to
               and b.commission_amount is not null
               and b.transaction_fee_amount is not null
          ) x
          group by date_trunc(v_bucket_key, x.paid_at)
        ) b
      ), '[]'::jsonb)
    )
    from (
      select o.gross_amount as gross, o.commission_amount as commission,
             o.transaction_fee_amount as transaction_fee,
             p.razorpay_fee_amount as actual_fee,
             p.created_at as paid_at
        from public.orders o
        join public.payments p on p.reference_type = 'order' and p.reference_id = o.id
       where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
         and o.commission_amount is not null and o.transaction_fee_amount is not null
      union all
      select b.gross_amount, b.commission_amount, b.transaction_fee_amount,
             p.razorpay_fee_amount, p.created_at
        from public.bookings b
        join public.payments p on p.reference_type = 'booking' and p.reference_id = b.id
       where p.status = 'captured' and p.created_at >= p_from and p.created_at <= p_to
         and b.commission_amount is not null and b.transaction_fee_amount is not null
    ) x
  );
end;
$$;

revoke all on function public.admin_profit(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.admin_profit(timestamptz, timestamptz, text) to authenticated;

comment on function public.admin_profit(timestamptz, timestamptz, text) is
  'Admin-only Profit report. Profit = platform collected (commission + transaction fee) minus the gateway fee, using the ACTUAL Razorpay fee (payments.razorpay_fee_amount) where recorded and the configured default rate (settings.razorpay_fee_rate) otherwise. DERIVED / estimate-labeled; never drives payouts. Max range 365 days; no buyer PII.';

-- ----------------------------------------------------------------------------
-- 8. Defensive indexes for the reporting window scans.
-- ----------------------------------------------------------------------------
create index if not exists payments_created_at_idx
  on public.payments (created_at);
create index if not exists payments_status_idx
  on public.payments (status);

commit;