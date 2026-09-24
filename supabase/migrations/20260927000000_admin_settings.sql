-- ============================================================================
-- PayPage — Phase 13: Settings & platform configuration (C-FEE)
--
-- Closes the Phase 13 contract (docs/adminphase.md §16) and the risk items it
-- targets (docs/adminfeatures.md §9.4 / R2 / R4 / R8):
--
--  (1) Extends `platform_settings` with the operational/retention columns the
--      Settings page manages (audit retention, aged-payment / stale-approval
--      thresholds, profit margin). The existing aggregate RPCs still hardcode
--      their own windows — these columns are delay-only config today.
--  (2) Extends the version-bump trigger to fire on ANY settings column change,
--      so `version` is a true optimistic-lock token for every save (not just
--      the two fee rates).
--  (3) The `update_platform_settings` RPC becomes the ONLY sanctioned writer of
--      the settings row: SECURITY DEFINER + admin/PIN gate + strong bounds
--      (including the R2 "never net-negative" fee-sum check) + `p_version`
--      optimistic lock that returns the live row on conflict + `updated_by =
--      auth.uid()` (the missing-stamp gap fix) + before/after audit row.
--  (4) Direct table writes are revoked from authenticated — the row is edited
--      only through the RPC, matching `release/grant posture` expectations.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. New settings columns (config-only, delay-only).
--    audit_retention_days NULL means "keep everything forever".
-- ----------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists audit_retention_days integer;

alter table public.platform_settings
  add column if not exists operational_captured_age_hours integer not null default 24;

alter table public.platform_settings
  add column if not exists operational_approved_age_days integer not null default 7;

alter table public.platform_settings
  add column if not exists profit_margin_rate numeric(5,2) not null default 25;

comment on column public.platform_settings.audit_retention_days is
  'Audit-log retention in days; NULL means keep all audit rows forever. Configured, not yet enforced.';
comment on column public.platform_settings.operational_captured_age_hours is
  'Aged authorised/captured-payment threshold (hours) surfaced by the reconciliation health pane. Configured, not yet consumed.';
comment on column public.platform_settings.operational_approved_age_days is
  'Approved-but-unpaid withdrawal staleness threshold (days) surfaced by the reconciliation health pane. Configured, not yet consumed.';
comment on column public.platform_settings.profit_margin_rate is
  'Target platform profit margin (%). Configured; Revenue/Profit surfaces arrive in Phase 14.';

-- Idempotent check constraints (mirrors the admin_pin_expiry pattern).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_audit_retention_days_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_audit_retention_days_check
      check (audit_retention_days is null or audit_retention_days >= 1);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_operational_captured_age_hours_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_operational_captured_age_hours_check
      check (operational_captured_age_hours >= 1);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_operational_approved_age_days_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_operational_approved_age_days_check
      check (operational_approved_age_days >= 1);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'platform_settings_profit_margin_rate_check'
      and conrelid = 'public.platform_settings'::regclass
  ) then
    alter table public.platform_settings
      add constraint platform_settings_profit_margin_rate_check
      check (profit_margin_rate >= 0 and profit_margin_rate <= 100);
  end if;
end
$$;

-- ----------------------------------------------------------------------------
-- 2. Optimistic-lock token: bump `version` on ANY settings column change.
--    create or replace function is a no-op when the body is unchanged, so this
--    safely upgrades the Phase-3 trigger in place.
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
     or new.profit_margin_rate is distinct from old.profit_margin_rate then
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
-- 3. The single sanctioned writer for the settings row (C-FEE / CONFIG write).
--
--    PIN class: SECURITY DEFINER + admin gate + token gate + audit. Strong
--    domain bounds, the R2 "commission + transaction fee must stay below 100"
--    net-positive check, a hardened optimistic lock (SELECT ... FOR UPDATE so
--    two concurrent saves cannot both win), `updated_by = auth.uid()`, and a
--    before/after admin_audit_log row on every change.
--
--    The row's logical id is the integer 1, but `admin_audit_log.entity_id` is
--    a uuid — use a fixed, documented well-known uuid for the singleton so the
--    Phase 15 audit viewer can render "platform_settings" entries.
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

  -- Strong bounds (mirrors the architecture §18.11 domain rules).
  if p_commission_rate < 0 or p_commission_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'commission_out_of_range');
  end if;
  if p_transaction_fee_rate < 0 or p_transaction_fee_rate > 50 then
    return jsonb_build_object('ok', false, 'error', 'transaction_fee_out_of_range');
  end if;
  -- R2: a split must never leave the creator net-negative.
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

  -- Optimistic lock: pin the row so the check + write are one atomic unit.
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
    'profit_margin_rate', v_row.profit_margin_rate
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
    'profit_margin_rate', v_row.profit_margin_rate
  );

  perform public.admin_audit(
    'admin.settings.update',
    'platform_settings',
    '00000000-0000-0000-0000-000000000001'::uuid, -- well-known uuid for the singleton settings row (id = 1)
    jsonb_build_object('before', v_before, 'after', v_after)
  );

  return jsonb_build_object('ok', true, 'settings', to_jsonb(v_row));
end;
$$;

revoke all on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, integer, text) from public, anon;
grant execute on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, integer, text) to authenticated;

comment on function public.update_platform_settings(numeric, numeric, numeric, integer, integer, integer, integer, numeric, integer, text) is
  'Admin-only settings write. Admin + PIN gate, domain bounds (R2 net-positive fee sum), version optimistic lock returning the live row on conflict, stamps updated_by = auth.uid(), and appends a before/after admin_audit_log row.';

-- ----------------------------------------------------------------------------
-- 4. Enforce RPC-only writes: drop the direct-write grant/policy for
--    authenticated. Reads (platform_settings_read / select grants) are kept —
--    the storefront and pricing surfaces depend on them.
-- ----------------------------------------------------------------------------
revoke insert, update, delete on public.platform_settings from authenticated;

drop policy if exists "platform_settings_admin_write" on public.platform_settings;

-- service_role keeps full access for ops tooling (grant all from Phase 1).

commit;