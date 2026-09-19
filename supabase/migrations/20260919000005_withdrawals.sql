-- ============================================================================
-- PayPage — Withdrawals (Phase 8)
--
-- Adds: idempotency_key to withdrawals, minimum withdrawal amount to
-- platform_settings, razorpay_payout_id to ledger_entries for traceability,
-- RPCs for atomic withdrawal creation with ledger debit and payout event
-- handling with reversal on failure.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Add idempotency_key to withdrawals for duplicate-request protection
-- ----------------------------------------------------------------------------
alter table public.withdrawals
  add column if not exists idempotency_key text;

create unique index if not exists withdrawals_idempotency_key_idx
  on public.withdrawals (idempotency_key)
  where idempotency_key is not null;

comment on column public.withdrawals.idempotency_key is
  'Client-provided key to make withdrawal requests idempotent (prevent double-submit).';

-- ----------------------------------------------------------------------------
-- 2. Add minimum withdrawal amount to platform_settings
-- ----------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists minimum_withdrawal_amount numeric(12, 2) not null default 100;

comment on column public.platform_settings.minimum_withdrawal_amount is
  'Minimum withdrawal amount in INR (whole rupees). Default 100.';

-- ----------------------------------------------------------------------------
-- 3. Add razorpay_payout_id to ledger_entries for withdrawal traceability
-- ----------------------------------------------------------------------------
alter table public.ledger_entries
  add column if not exists razorpay_payout_id text;

comment on column public.ledger_entries.razorpay_payout_id is
  'Razorpay payout ID for withdrawal / withdrawal_reversal entries (audit trail).';

-- ----------------------------------------------------------------------------
-- 4. Add payout_status_details to withdrawals for storing Razorpay status_details
-- ----------------------------------------------------------------------------
alter table public.withdrawals
  add column if not exists payout_status_details jsonb;

comment on column public.withdrawals.payout_status_details is
  'Razorpay payout status_details object (contains reason for queued/failed/reversed states).';

-- ----------------------------------------------------------------------------
-- 5. RPC: create_withdrawal_reservation
--     Atomically validates available balance, creates withdrawal row (pending),
--     and writes a 'withdrawal' ledger entry debiting the amount.
--     Returns withdrawal_id on success, or error if insufficient balance.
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

  -- Verify email is confirmed (required for withdrawals per auth requirements)
  -- This is checked via the profile's email_confirmed_at via Supabase auth
  -- The edge function will verify this before calling this RPC

  -- Atomic section: serialize per creator to prevent race conditions
  perform pg_advisory_xact_lock(hashtextextended(p_creator_id::text, 0));

  -- Re-check balance inside the lock (in case of concurrent withdrawals)
  select coalesce(sum(amount), 0) into v_available
    from public.ledger_entries
    where creator_id = p_creator_id;

  if p_amount > v_available then
    return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'available', v_available);
  end if;

  -- Create withdrawal row (status = pending)
  insert into public.withdrawals (creator_id, amount, status, idempotency_key)
  values (p_creator_id, p_amount, 'pending', p_idempotency_key)
  returning id into v_withdrawal_id;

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

comment on function public.create_withdrawal_reservation(uuid, numeric, text) is
  'Atomically creates a withdrawal request with ledger debit. Validates available NET balance, minimum amount, whole rupees. Idempotent via idempotency_key.';

-- ----------------------------------------------------------------------------
-- 6. RPC: handle_payout_event
--     Processes Razorpay payout webhook events per official documentation:
--     https://razorpay.com/docs/webhooks/payouts
--     
--     Supported events:
--     - payout.pending      -> withdrawal status: pending (awaiting approval)
--     - payout.rejected     -> withdrawal status: failed (rejected by team)
--     - payout.queued       -> withdrawal status: pending (insufficient funds/bank down)
--     - payout.initiated    -> withdrawal status: processing (payout created)
--     - payout.processed    -> withdrawal status: completed (bank processed)
--     - payout.updated      -> withdrawal status: processing (UTR received, etc.)
--     - payout.reversed     -> withdrawal status: failed + reversal ledger entry
--     - payout.failed       -> withdrawal status: failed + reversal ledger entry
--     - payout.downtime.started  -> informational (bank down)
--     - payout.downtime.resolved -> informational (bank recovered)
--
--     Idempotent via razorpay_payout_id. On failure/reversed, writes
--     withdrawal_reversal ledger entry restoring NET balance.
-- ----------------------------------------------------------------------------
create or replace function public.handle_payout_event(
  p_razorpay_payout_id text,
  p_status text,              -- Razorpay payout status (pending, rejected, queued, initiated, processed, updated, reversed, failed)
  p_failure_reason text default null,
  p_status_details jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_withdrawal public.withdrawals%rowtype;
  v_balance_before numeric(12,2);
  v_balance_after numeric(12,2);
  v_ledger_amount numeric(12,2);
  v_new_status text;
begin
  -- Find withdrawal by razorpay_payout_id
  select * into v_withdrawal
    from public.withdrawals
    where razorpay_payout_id = p_razorpay_payout_id
    for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  -- Store status_details for audit
  if p_status_details is not null then
    update public.withdrawals
      set payout_status_details = p_status_details, updated_at = now()
      where id = v_withdrawal.id;
  end if;

  -- Idempotency: if already in a terminal state, return current state
  if v_withdrawal.status in ('completed', 'failed') then
    return jsonb_build_object(
      'ok', true,
      'already_processed', true,
      'status', v_withdrawal.status,
      'withdrawal_id', v_withdrawal.id
    );
  end if;

  -- Map Razorpay payout status to our withdrawal status
  v_new_status := case p_status
    when 'pending'      then 'pending'       -- awaiting approval
    when 'rejected'     then 'failed'        -- rejected by team
    when 'queued'       then 'pending'       -- insufficient funds / bank down
    when 'initiated'    then 'processing'    -- payout created, processing
    when 'processed'    then 'completed'     -- bank processed successfully
    when 'updated'      then 'processing'    -- status update (UTR, etc.)
    when 'reversed'     then 'failed'        -- failed, amount returned
    when 'failed'       then 'failed'        -- failed (bank/NPCI down)
    else 'pending'
  end;

  -- Handle terminal failure states that require reversal
  if p_status in ('reversed', 'failed', 'rejected') then
    -- On failure/reversal: mark withdrawal failed, write reversal ledger entry
    -- to restore the NET amount to available balance
    
    -- Get current balance for ledger entry
    select coalesce(sum(amount), 0) into v_balance_before
      from public.ledger_entries
      where creator_id = v_withdrawal.creator_id;
    
    v_ledger_amount := v_withdrawal.amount; -- positive amount to restore
    v_balance_after := round(v_balance_before + v_ledger_amount, 2);

    -- Update withdrawal status
    update public.withdrawals
      set status = 'failed', 
          failure_reason = p_failure_reason, 
          updated_at = now()
      where id = v_withdrawal.id;

    -- Append withdrawal_reversal ledger entry (positive amount restores balance)
    insert into public.ledger_entries
      (creator_id, type, amount, reference_type, reference_id, balance_before, balance_after, razorpay_payout_id)
    values
      (v_withdrawal.creator_id, 'withdrawal_reversal', v_ledger_amount, 'withdrawal', v_withdrawal.id, v_balance_before, v_balance_after, p_razorpay_payout_id);

    return jsonb_build_object(
      'ok', true,
      'status', 'failed',
      'withdrawal_id', v_withdrawal.id,
      'reversed', true,
      'balance_restored', v_balance_after
    );
  end if;

  -- Handle non-terminal states
  if v_new_status = 'completed' then
    update public.withdrawals
      set status = 'completed', completed_at = now(), updated_at = now()
      where id = v_withdrawal.id;
  else
    update public.withdrawals
      set status = v_new_status, updated_at = now()
      where id = v_withdrawal.id;
  end if;

  return jsonb_build_object(
    'ok', true, 
    'status', v_new_status, 
    'withdrawal_id', v_withdrawal.id,
    'razorpay_status', p_status
  );
end;
$$;

revoke all on function public.handle_payout_event(text, text, text, jsonb) from public, anon;
grant execute on function public.handle_payout_event(text, text, text, jsonb) to authenticated, service_role;

comment on function public.handle_payout_event(text, text, text, jsonb) is
  'Handles Razorpay payout webhook events per https://razorpay.com/docs/webhooks/payouts. Idempotent via razorpay_payout_id. On failure/reversed/rejected, writes withdrawal_reversal ledger entry restoring NET balance.';

-- ----------------------------------------------------------------------------
-- 7. RPC: check_payout_status (polling fallback)
--     Allows frontend to poll payout status if webhook is delayed/missed.
-- ----------------------------------------------------------------------------
create or replace function public.check_payout_status(
  p_razorpay_payout_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_withdrawal public.withdrawals%rowtype;
begin
  select * into v_withdrawal
    from public.withdrawals
    where razorpay_payout_id = p_razorpay_payout_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'withdrawal_not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'withdrawal_id', v_withdrawal.id,
    'status', v_withdrawal.status,
    'amount', v_withdrawal.amount,
    'failure_reason', v_withdrawal.failure_reason,
    'payout_status_details', v_withdrawal.payout_status_details,
    'created_at', v_withdrawal.created_at,
    'completed_at', v_withdrawal.completed_at
  );
end;
$$;

revoke all on function public.check_payout_status(text) from public, anon;
grant execute on function public.check_payout_status(text) to authenticated, service_role;

comment on function public.check_payout_status(text) is
  'Polling fallback to check withdrawal/payout status by Razorpay payout ID.';

-- ----------------------------------------------------------------------------
-- 8. Grant execute permissions
-- ----------------------------------------------------------------------------
grant execute on function public.create_withdrawal_reservation(uuid, numeric, text) to service_role;
grant execute on function public.handle_payout_event(text, text, text, jsonb) to service_role;
grant execute on function public.check_payout_status(text) to service_role;

commit;