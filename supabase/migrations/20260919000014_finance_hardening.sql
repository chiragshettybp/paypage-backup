-- ============================================================================
-- PayPage — Finance hardening: withdrawal idempotency, ledger guards,
-- RPC-only withdrawals (escrow out of scope)
--
--   1. create_withdrawal_reservation: handle concurrent same-key inserts
--      (unique_violation => return already_exists instead of 500).
--   2. ledger_entries: sign CHECK per type + balance-invariant CHECK per row.
--      Balances remain derived (SUM), but every stored row must satisfy
--      balance_after = round(balance_before + amount, 2).
--   3. withdrawals: RPC-only writes. Revoke direct authenticated INSERT grant
--      and drop the permissive creator-insert RLS policy so a row can never
--      be created without its atomic ledger debit. Reads + admin policies
--      unchanged. Edge Functions (service_role) and SECURITY DEFINER RPCs
--      are unaffected.
--   4. Financial history protection: deleting a creator with ledger /
--      withdrawal history is blocked (RESTRICT instead of CASCADE).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Withdrawal reservation: concurrent same-key => idempotent, not 500
-- ----------------------------------------------------------------------------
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
  -- Authorization: only the creator or admin can call this
  if not (p_creator_id = auth.uid() or public.is_admin()) then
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
grant execute on function public.create_withdrawal_reservation(uuid, numeric, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Ledger guards: sign per type + per-row balance invariant
-- ----------------------------------------------------------------------------
alter table public.ledger_entries
  drop constraint if exists ledger_entries_amount_sign_check;

alter table public.ledger_entries
  add constraint ledger_entries_amount_sign_check check (
    (type = 'sale' and amount > 0)
    or (type = 'withdrawal' and amount < 0)
    or (type = 'withdrawal_reversal' and amount > 0)
    or (type = 'adjustment')
  );

alter table public.ledger_entries
  drop constraint if exists ledger_entries_balance_invariant_check;

alter table public.ledger_entries
  add constraint ledger_entries_balance_invariant_check check (
    balance_after = round(balance_before + amount, 2)
  );

-- ----------------------------------------------------------------------------
-- 3. Withdrawals: RPC-only writes (every row carries its ledger debit)
-- ----------------------------------------------------------------------------
drop policy if exists "withdrawals_creator_create" on public.withdrawals;

revoke insert on public.withdrawals from authenticated;

-- ----------------------------------------------------------------------------
-- 4. Protect financial history from cascade deletes
-- ----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where confrelid = 'public.profiles'::regclass
      and contype = 'f'
      and conrelid in ('public.ledger_entries'::regclass, 'public.withdrawals'::regclass)
  loop
    execute format(
      'alter table %s drop constraint %I',
      r.tbl, r.conname
    );
  end loop;
end;
$$;

alter table public.ledger_entries
  add constraint ledger_entries_creator_id_fkey
  foreign key (creator_id) references public.profiles (id) on delete restrict;

alter table public.withdrawals
  add constraint withdrawals_creator_id_fkey
  foreign key (creator_id) references public.profiles (id) on delete restrict;

commit;
