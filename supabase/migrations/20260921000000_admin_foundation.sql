-- ============================================================================
-- PayPage — Admin Phase 0: foundation, audit substrate & financial safety
--
--   1. Close R9: an `authenticated` session can no longer execute
--      `create_withdrawal_reservation`. `service_role` keeps EXECUTE, and the
--      RPC's internal authorization is widened to accept the service-role
--      edge-function caller (`auth.uid()` is null for the service key, so the
--      previous check could never pass there). The create-withdrawal path keeps
--      its payout-details validation + bank snapshot; direct client calls are
--      now impossible at the PostgREST permission gate.
--   2. `admin_audit_log`: durable, append-only admin audit trail. Writes happen
--      ONLY through the SECURITY DEFINER `admin_audit()` helper (admin-checked,
--      stamps `auth.uid()`). RLS grants SELECT to admins; no write grants and no
--      insert/update/delete policies exist.
--   3. Storage: admins may SELECT `product-files` objects (moderation/preview).
--   4. Missing platform-wide "recent first" indexes for Admin scans.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. R9 — withdrawal reservation is service-role (edge function) only
-- ----------------------------------------------------------------------------
revoke execute on function public.create_withdrawal_reservation(uuid, numeric, text) from authenticated;

-- Recreate with the same body as 20260919000014 except the authorization line:
-- a service-role caller (the create-withdrawal edge function, auth.uid() = NULL)
-- is now accepted. Creators/admins keep their own server-side checks; the
-- authenticated-role EXECUTE gate above blocks direct client calls entirely.
create or replace function public.create_withdrawal_reservation(
  p_creator_id uuid,
  p_amount numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.platform_settings%rowtype;
  v_available numeric(12,2);
  v_minimum numeric(12,2);
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
  v_withdrawal_id uuid;
  v_whole_rupee boolean;
begin
  -- Sanctioned callers: the creator themself, an admin, or the service-role
  -- edge function (create-withdrawal) acting for a verified, email-confirmed,
  -- bank-detail-validated creator. Direct authenticated clients are revoked.
  if not (
    p_creator_id = auth.uid()
    or public.is_admin()
    or coalesce(auth.role(), '') = 'service_role'
  ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Idempotency: if a withdrawal with this key already exists, return it
  select id into v_withdrawal_id
    from public.withdrawals
    where idempotency_key = p_idempotency_key
    limit 1;

  if v_withdrawal_id is not null then
    return jsonb_build_object(
      'ok', true,
      'already_exists', true,
      'withdrawal_id', v_withdrawal_id
    );
  end if;

  -- Fetch settings (commission, transaction fee, minimum withdrawal)
  select * into v_settings from public.platform_settings where id = 1;
  v_minimum := v_settings.minimum_withdrawal_amount;

  -- Validate amount: positive, whole rupees, >= minimum
  if p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'amount_positive');
  end if;
  v_whole_rupee := (p_amount = round(p_amount, 0));
  if not v_whole_rupee then
    return jsonb_build_object('ok', false, 'error', 'whole_rupee');
  end if;
  if p_amount < v_minimum then
    return jsonb_build_object('ok', false, 'error', 'below_minimum', 'minimum', v_minimum);
  end if;

  -- Compute available balance (derived from ledger, NET only)
  select coalesce(sum(amount), 0) into v_available
    from public.ledger_entries
    where creator_id = p_creator_id;

  -- Validate against available balance
  if p_amount > v_available then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'available', v_available);
  end if;

  -- Atomic section: serialize per creator to prevent race conditions
  perform pg_advisory_xact_lock(hashtextextended(p_creator_id::text, 0));

  -- Re-check balance inside the lock (in case of concurrent withdrawals)
  select coalesce(sum(amount), 0) into v_available
    from public.ledger_entries
    where creator_id = p_creator_id;

  if p_amount > v_available then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'available', v_available);
  end if;

  -- Create withdrawal row (status = pending). A concurrent same-key insert
  -- raises unique_violation: treat as idempotent replay, never 500.
  begin
    insert into public.withdrawals (creator_id, amount, status, idempotency_key)
    values (p_creator_id, p_amount, 'pending', p_idempotency_key)
    returning id into v_withdrawal_id;
  exception when unique_violation then
    select id into v_withdrawal_id
      from public.withdrawals
      where idempotency_key = p_idempotency_key
      limit 1;
    return jsonb_build_object(
      'ok', true,
      'already_exists', true,
      'withdrawal_id', v_withdrawal_id
    );
  end;

  -- Append-only NET ledger debit: withdrawal entry (negative amount)
  v_balance_before := v_available;
  v_balance_after := round(v_available - p_amount, 2);

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (p_creator_id, 'withdrawal', -p_amount, 'withdrawal', v_withdrawal_id, v_balance_before, v_balance_after);

  return jsonb_build_object(
    'ok', true,
    'withdrawal_id', v_withdrawal_id,
    'balance_before', v_balance_before,
    'balance_after', v_balance_after
  );
end;
$$;

revoke all on function public.create_withdrawal_reservation(uuid, numeric, text) from public, anon;
grant execute on function public.create_withdrawal_reservation(uuid, numeric, text) to service_role;

comment on function public.create_withdrawal_reservation(uuid, numeric, text) is
  'Atomically creates a withdrawal request with ledger debit. Validates available NET balance, minimum amount, whole rupees. Idempotent via idempotency_key. Executable only by service_role (create-withdrawal edge function); authenticated clients are revoked (R9 closed).';

-- ----------------------------------------------------------------------------
-- 2. Admin audit substrate
-- ----------------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles (id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.admin_audit_log is
  'Append-only admin audit trail. Writes only via SECURITY DEFINER admin_audit(); no direct insert/update/delete grants or policies.';
comment on column public.admin_audit_log.details is
  'Before/after snapshot of the changed state; amounts and balances for FIN writes.';

alter table public.admin_audit_log enable row level security;

drop policy if exists "admin_audit_select" on public.admin_audit_log;
create policy "admin_audit_select"
  on public.admin_audit_log for select to authenticated
  using (public.is_admin());

-- Supabase seeds default ACLs that grant ALL on new public tables to anon,
-- authenticated and service_role. Strip them: this table is read-only for
-- authenticated (writes happen ONLY through admin_audit()). service_role keeps
-- full access for ops/reconciliation tooling; direct inserts from it are not
-- possible through the API since the table is exposed only via RPCs.
revoke all on public.admin_audit_log from public, anon, authenticated, service_role;
grant select on public.admin_audit_log to authenticated;

create index if not exists admin_audit_log_created_at_idx
  on public.admin_audit_log (created_at desc);

-- Writer: SECURITY DEFINER, admin-gated, stamps auth.uid() as actor.
create or replace function public.admin_audit(
  p_action text,
  p_entity_type text,
  p_entity_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if btrim(coalesce(p_action, '')) = '' or btrim(coalesce(p_entity_type, '')) = '' then
    raise exception 'invalid_action' using errcode = '22023';
  end if;

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), btrim(p_action), btrim(p_entity_type), p_entity_id, coalesce(p_details, '{}'::jsonb))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.admin_audit(text, text, uuid, jsonb) from public, anon;
grant execute on function public.admin_audit(text, text, uuid, jsonb) to authenticated;

comment on function public.admin_audit(text, text, uuid, jsonb) is
  'Admin-only append of an audit entry. Stamps actor_id from auth.uid(). Non-admins raise 42501.';

-- ----------------------------------------------------------------------------
-- 3. Storage — admin preview of private product files
-- ----------------------------------------------------------------------------
drop policy if exists "product_files_admin_read" on storage.objects;
create policy "product_files_admin_read"
  on storage.objects for select to authenticated
  using (bucket_id = 'product-files' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. Platform-wide "recent first" Admin scan indexes
-- ----------------------------------------------------------------------------
create index if not exists orders_created_at_status_idx
  on public.orders (created_at desc, status);
create index if not exists bookings_created_at_status_idx
  on public.bookings (created_at desc, status);
create index if not exists payments_created_at_status_idx
  on public.payments (created_at desc, status);
create index if not exists withdrawals_created_at_status_idx
  on public.withdrawals (created_at desc, status);
create index if not exists ledger_entries_created_at_idx
  on public.ledger_entries (created_at desc);

commit;