-- ============================================================================
-- PayPage — Manual admin withdrawal approvals (payout automation removal)
--
-- Razorpay is used ONLY for buyer checkout. There is no payout API, payout
-- webhook, or automatic withdrawal processing. Withdrawals follow a manual
-- lifecycle driven by an admin:
--   pending -> approved -> completed   (reference ID required to complete)
--   pending -> rejected                (+ append-only withdrawal_reversal)
--
-- This migration:
--   1. Rewrites the withdrawals.status check to the manual lifecycle.
--   2. Migrates legacy rows (processing -> approved, failed -> rejected).
--      Append-only reversal entries already written stay valid history.
--   3. Adds reference_id / reviewed_by / reviewed_at + bank-detail snapshot.
--   4. Drops payout-only columns and RPCs (razorpay_payout_id,
--      payout_status_details, handle_payout_event, check_payout_status).
--   5. Adds admin RPCs: review_withdrawal, complete_withdrawal,
--      admin_withdrawals. All server-side, atomic, auditable, idempotent.
--   6. Updates creator_transactions to the new model.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Legacy status migration (before the new check constraint lands)
-- ----------------------------------------------------------------------------
update public.withdrawals set status = 'approved', updated_at = now()
  where status = 'processing';

update public.withdrawals set status = 'rejected', updated_at = now()
  where status = 'failed';

alter table public.withdrawals
  drop constraint if exists withdrawals_status_check;

alter table public.withdrawals
  add constraint withdrawals_status_check
  check (status in ('pending', 'approved', 'rejected', 'completed'));

comment on column public.withdrawals.status is
  'Manual lifecycle: pending -> approved -> completed (reference ID required), or pending -> rejected (+ withdrawal_reversal ledger entry).';

-- ----------------------------------------------------------------------------
-- 2. Manual-review + audit columns (incl. bank snapshot at request time)
-- ----------------------------------------------------------------------------
alter table public.withdrawals
  add column if not exists reference_id text,
  add column if not exists reviewed_by uuid references public.profiles (id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists account_holder_name text,
  add column if not exists account_number text,
  add column if not exists ifsc_code text;

comment on column public.withdrawals.reference_id is
  'Manual transaction / UTR reference entered by the admin when marking completed. Required.';
comment on column public.withdrawals.reviewed_by is
  'Admin who approved / rejected / completed the withdrawal.';
comment on column public.withdrawals.account_holder_name is
  'Bank account holder snapshot taken at request time (audit trail).';
comment on column public.withdrawals.account_number is
  'Bank account number snapshot taken at request time (audit trail).';
comment on column public.withdrawals.ifsc_code is
  'IFSC snapshot taken at request time (audit trail).';

-- ----------------------------------------------------------------------------
-- 3. Drop payout-automation columns (no longer referenced anywhere)
-- ----------------------------------------------------------------------------
alter table public.withdrawals
  drop column if exists razorpay_payout_id,
  drop column if exists payout_status_details;

alter table public.ledger_entries
  drop column if exists razorpay_payout_id;

-- ----------------------------------------------------------------------------
-- 4. Drop payout-automation RPCs
-- ----------------------------------------------------------------------------
drop function if exists public.handle_payout_event(text, text, text, jsonb);
drop function if exists public.check_payout_status(text);

-- ----------------------------------------------------------------------------
-- 5. RPC: review_withdrawal — admin approve / reject (atomic + auditable)
--
--   approve: pending -> approved (reservation debit already holds the funds)
--   reject:  pending -> rejected + append-only withdrawal_reversal restoring
--            the exact reserved amount to the available balance.
--   Idempotent: re-reviewing a non-pending row returns its current state.
-- ----------------------------------------------------------------------------
create or replace function public.review_withdrawal(
  p_withdrawal_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_withdrawal public.withdrawals%rowtype;
  v_reason text;
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_action not in ('approve', 'reject') then
    return jsonb_build_object('ok', false, 'error', 'invalid_action');
  end if;

  select * into v_withdrawal from public.withdrawals where id = p_withdrawal_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  if v_withdrawal.status <> 'pending' then
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', v_withdrawal.status,
      'withdrawal_id', v_withdrawal.id);
  end if;

  if p_action = 'approve' then
    update public.withdrawals
      set status = 'approved',
          reviewed_by = auth.uid(),
          reviewed_at = now(),
          updated_at = now()
      where id = v_withdrawal.id;
    return jsonb_build_object('ok', true, 'status', 'approved', 'withdrawal_id', v_withdrawal.id);
  end if;

  -- reject: a reason is mandatory so the creator understands the decision.
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is null then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  -- Serialise per creator so concurrent reviews keep balances exact.
  perform pg_advisory_xact_lock(hashtextextended(v_withdrawal.creator_id::text, 0));

  select coalesce(sum(amount), 0) into v_balance_before
    from public.ledger_entries where creator_id = v_withdrawal.creator_id;
  v_balance_after := round(v_balance_before + v_withdrawal.amount, 2);

  update public.withdrawals
    set status = 'rejected',
        failure_reason = v_reason,
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        updated_at = now()
    where id = v_withdrawal.id;

  insert into public.ledger_entries
    (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values
    (v_withdrawal.creator_id, 'withdrawal_reversal', v_withdrawal.amount,
     'withdrawal', v_withdrawal.id, v_balance_before, v_balance_after);

  return jsonb_build_object('ok', true, 'status', 'rejected', 'withdrawal_id', v_withdrawal.id,
    'reversed', true, 'balance_after', v_balance_after);
end;
$$;

revoke all on function public.review_withdrawal(uuid, text, text) from public, anon;
grant execute on function public.review_withdrawal(uuid, text, text) to authenticated;

comment on function public.review_withdrawal(uuid, text, text) is
  'Admin-only manual review. Approve reserves nothing new (funds already debited at request); reject restores the exact amount via an append-only withdrawal_reversal entry.';

-- ----------------------------------------------------------------------------
-- 6. RPC: complete_withdrawal — admin marks approved withdrawal completed.
--    A manual transaction/reference ID is mandatory. Idempotent; a conflicting
--    reference on an already-completed row is reported, never overwritten.
-- ----------------------------------------------------------------------------
create or replace function public.complete_withdrawal(
  p_withdrawal_id uuid,
  p_reference_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_withdrawal public.withdrawals%rowtype;
  v_reference text;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  v_reference := btrim(coalesce(p_reference_id, ''));
  if char_length(v_reference) < 4 or char_length(v_reference) > 64 then
    return jsonb_build_object('ok', false, 'error', 'invalid_reference');
  end if;

  select * into v_withdrawal from public.withdrawals where id = p_withdrawal_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  if v_withdrawal.status = 'completed' then
    if v_withdrawal.reference_id is distinct from v_reference then
      return jsonb_build_object('ok', false, 'error', 'reference_mismatch',
        'withdrawal_id', v_withdrawal.id, 'status', 'completed');
    end if;
    return jsonb_build_object('ok', true, 'unchanged', true, 'status', 'completed',
      'withdrawal_id', v_withdrawal.id);
  end if;

  if v_withdrawal.status <> 'approved' then
    return jsonb_build_object('ok', false, 'error', 'invalid_state', 'status', v_withdrawal.status);
  end if;

  update public.withdrawals
    set status = 'completed',
        reference_id = v_reference,
        completed_at = now(),
        reviewed_by = auth.uid(),
        reviewed_at = now(),
        updated_at = now()
    where id = v_withdrawal.id;

  return jsonb_build_object('ok', true, 'status', 'completed', 'withdrawal_id', v_withdrawal.id,
    'reference_id', v_reference);
end;
$$;

revoke all on function public.complete_withdrawal(uuid, text) from public, anon;
grant execute on function public.complete_withdrawal(uuid, text) to authenticated;

comment on function public.complete_withdrawal(uuid, text) is
  'Admin-only manual completion. Only approved withdrawals; reference ID mandatory; conflicting replays reported, never overwritten.';

-- ----------------------------------------------------------------------------
-- 7. RPC: admin_withdrawals — joined management rows for Withdrawal Management
-- ----------------------------------------------------------------------------
create or replace function public.admin_withdrawals(
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  creator_id uuid,
  creator_username text,
  creator_email text,
  amount numeric,
  status text,
  reference_id text,
  failure_reason text,
  account_holder_name text,
  account_number text,
  ifsc_code text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  completed_at timestamptz,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    w.id,
    w.creator_id,
    p.username,
    p.email,
    w.amount,
    w.status,
    w.reference_id,
    w.failure_reason,
    w.account_holder_name,
    w.account_number,
    w.ifsc_code,
    w.reviewed_by,
    w.reviewed_at,
    w.created_at,
    w.updated_at,
    w.completed_at,
    count(*) over () as total_count
  from public.withdrawals w
  left join public.profiles p on p.id = w.creator_id
  where (p_status is null or p_status = 'all' or w.status = p_status)
  order by w.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_withdrawals(text, integer, integer) from public, anon;
grant execute on function public.admin_withdrawals(text, integer, integer) to authenticated;

comment on function public.admin_withdrawals(text, integer, integer) is
  'Admin-only joined withdrawal rows (creator identity + bank snapshot + review audit) for Withdrawal Management.';

-- ----------------------------------------------------------------------------
-- 8. creator_transactions: drop the payout-only column, expose reference_id
--    (return shape changes, so DROP + CREATE — REPLACE cannot alter OUT params)
-- ----------------------------------------------------------------------------
drop function if exists public.creator_transactions(uuid, integer, integer);

create function public.creator_transactions(
  p_creator uuid,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  type text,
  amount numeric,
  reference_type text,
  reference_id uuid,
  balance_before numeric,
  balance_after numeric,
  created_at timestamptz,
  item_title text,
  gross_amount numeric,
  commission_rate numeric,
  commission_amount numeric,
  transaction_fee_rate numeric,
  transaction_fee_amount numeric,
  creator_net_amount numeric,
  withdrawal_status text,
  failure_reason text,
  reference_id_manual text,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not (p_creator = auth.uid() or public.is_admin()) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select
    l.id,
    l.type,
    l.amount,
    l.reference_type,
    l.reference_id,
    l.balance_before,
    l.balance_after,
    l.created_at,
    coalesce(pr.title, se.title) as item_title,
    coalesce(o.gross_amount, b.gross_amount) as gross_amount,
    coalesce(o.commission_rate, b.commission_rate) as commission_rate,
    coalesce(o.commission_amount, b.commission_amount) as commission_amount,
    coalesce(o.transaction_fee_rate, b.transaction_fee_rate) as transaction_fee_rate,
    coalesce(o.transaction_fee_amount, b.transaction_fee_amount) as transaction_fee_amount,
    coalesce(o.creator_net_amount, b.creator_net_amount) as creator_net_amount,
    w.status as withdrawal_status,
    w.failure_reason,
    w.reference_id as reference_id_manual,
    count(*) over () as total_count
  from public.ledger_entries l
  left join public.orders o
    on l.reference_type = 'order' and o.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.bookings b
    on l.reference_type = 'booking' and b.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.products pr on pr.id = o.product_id
  left join public.sessions se on se.id = b.session_id
  left join public.withdrawals w
    on l.reference_type = 'withdrawal' and w.id = l.reference_id
  where l.creator_id = p_creator
  order by l.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.creator_transactions(uuid, integer, integer) from public, anon;
grant execute on function public.creator_transactions(uuid, integer, integer) to authenticated;

commit;
