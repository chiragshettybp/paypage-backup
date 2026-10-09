-- =============================================================================
-- PHASE 9 - WITHDRAWAL ELIGIBILITY & CREATOR MONEY SURFACES
-- =============================================================================
-- RESULT
--   Locked clipping money becomes a hard floor on what a creator can withdraw,
--   and the surfaces that quote a withdrawal figure say so honestly:
--
--   create_withdrawal_reservation - both balance checks now compare against
--       spendable = greatest(ledger - locked, 0) instead of the raw ledger
--       sum, and every insufficient_balance response carries the two numbers
--       the client needs to explain itself: {available, locked_clips}.
--       Signature, return shape (additive keys only), idempotency, minimum,
--       whole-rupee validation and every grant are unchanged - only the
--       comparison operand and the failure payload moved.
--
--   creator_locked_clips_balance() - a new zero-argument, auth.uid()-scoped
--       read helper: {ok, creator_id, locked_clips, locked_earnings}. Thin by
--       design: it wraps the one expression the gate already uses so the UI
--       never computes a money subtraction client-side.
--
-- THE EXPRESSION, THREE CALL SITES (feature 12.4 / phase 11 section 12):
--
--     spendable = current_ledger_balance(c) - locked clip_rewards, floored 0
--
--   1. creator_spendable_balance()        (Phase 8, unchanged here)
--   2. create_withdrawal_reservation pre-lock check
--   3. create_withdrawal_reservation in-lock re-check
--
--   creator_locked_clips_balance().locked_clips is the same subtraction's
--   second term, so the parity tests can assert all four figures agree.
--
-- WHY THE SUM IS INLINE (deviation from the doc's "call creator_spendable_balance"):
--   This RPC runs as service_role (the create-withdrawal edge function):
--   auth.uid() is NULL for the service key, so every creator-scoped helper
--   would raise not_authorized. The phase doc's suggested
--   current_ledger_balance() / creator_spendable_balance() call is therefore
--   unreachable at exactly the one call site it targets. Both sums are
--   computed inline with the identical expressions those helpers run
--   (clip_rewards partial index clip_rewards_creator_locked_idx for the lock
--   term), and the SQL parity group asserts byte-equality with
--   creator_spendable_balance().available for every seeded state.
--
-- WHY THE SUMS ARE COMPUTED TWICE (deviation from "computed once at the top"):
--   The pre-lock computation is an early exit only - it can never authorize a
--   write. The authoritative check runs inside pg_advisory_xact_lock and
--   recomputes BOTH terms, because a concurrent approval inserts a locked
--   reward plus its ledger credit between the two checks: reading only the
--   ledger (the pre-Phase-9 code) or only the pre-lock figures would let the
--   balance_before/balance_after chain observe a stale ledger. The original
--   function already re-read the balance inside the lock for exactly this
--   reason; Phase 9 keeps that structure and widens it to the lock term.
--
-- WHAT DOES NOT CHANGE:
--   No schema change, no new withdrawal type/table/rail/fee/minimum, no new
--   rejection reason (insufficient_balance keeps its code, it just reports
--   honestly now), no grant is added or removed, no ledger row is written by
--   a blocked withdrawal, and creator_balance_summary / admin surfaces are
--   untouched. Money that is locked can never fund a reservation, not even
--   partially: the comparison is a hard > against the floored spendable.
--
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. create_withdrawal_reservation - the lock becomes a floor.
--
--    Recreated from 20260921000000_admin_foundation.sql with three changes:
--      a. v_ledger + v_locked locals replace the single v_available ledger sum;
--         both insufficient_balance branches answer
--         {available: spendable, locked_clips: locked}.
--      b. balance_before/balance_after keep their LEDGER semantics (this phase
--         adds no ledger entries, so the append-only chain is byte-identical
--         to pre-Phase 9 for any creator with no locked rewards).
--      c. Comment updated. CREATE OR REPLACE preserves the ACL set by
--         20260921000000 (service_role only), re-asserted below for clarity.
-- ---------------------------------------------------------------------------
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
  v_ledger numeric(12,2);
  v_locked numeric(12,2);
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

  -- Phase 9: the locked clipping floor. Inline because auth.uid() is null for
  -- the service-role caller (see header); both expressions are byte-identical
  -- to creator_clipped_locked_total() and current_ledger_balance().
  select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_locked
    from public.clip_rewards r
   where r.creator_id = p_creator_id
     and r.status = 'locked';

  -- Ledger balance (derived from ledger, NET only) - unchanged from pre-Phase 9.
  select coalesce(sum(amount), 0)::numeric(12,2)
    into v_ledger
    from public.ledger_entries
   where creator_id = p_creator_id;

  -- Spendable: lock is a FLOOR on availability, never a penalty, and never a
  -- negative figure the client has to special-case (clamp at 0.00).
  v_available := greatest(round(v_ledger - v_locked, 2), 0);

  -- Validate against spendable balance
  if p_amount > v_available then
    return jsonb_build_object(
      'ok', false,
      'error', 'insufficient_balance',
      'available', v_available,
      'locked_clips', round(v_locked, 2)
    );
  end if;

  -- Atomic section: serialize per creator to prevent race conditions
  perform pg_advisory_xact_lock(hashtextextended(p_creator_id::text, 0));

  -- Re-check inside the lock, recomputing BOTH terms: a concurrent approval
  -- adds a locked reward and its ledger credit together, and a concurrent
  -- stop/close removes locked money without touching the ledger, so either
  -- figure read before the lock may already be stale. The lock term is read
  -- first, exactly as above, so the two checks are structurally identical.
  select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_locked
    from public.clip_rewards r
   where r.creator_id = p_creator_id
     and r.status = 'locked';

  select coalesce(sum(amount), 0)::numeric(12,2)
    into v_ledger
    from public.ledger_entries
   where creator_id = p_creator_id;

  v_available := greatest(round(v_ledger - v_locked, 2), 0);

  if p_amount > v_available then
    return jsonb_build_object(
      'ok', false,
      'error', 'insufficient_balance',
      'available', v_available,
      'locked_clips', round(v_locked, 2)
    );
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

  -- Append-only NET ledger debit: withdrawal entry (negative amount). The
  -- chain stays LEDGER-based: this phase writes no ledger row of its own, so
  -- balance_before/after are exactly what pre-Phase 9 code would have written
  -- for the same transaction (rounding is exact - both terms are 2dp and
  -- p_amount is whole rupees, validated above).
  v_balance_before := round(v_ledger, 2);
  v_balance_after := round(v_ledger - p_amount, 2);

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
revoke execute on function public.create_withdrawal_reservation(uuid, numeric, text) from authenticated;
grant execute on function public.create_withdrawal_reservation(uuid, numeric, text) to service_role;

comment on function public.create_withdrawal_reservation(uuid, numeric, text) is
  'Atomically creates a withdrawal request with ledger debit. Validates spendable balance (greatest(ledger - locked clip_rewards, 0)), minimum amount, whole rupees. Idempotent via idempotency_key. Both insufficient_balance branches return {available, locked_clips} so the client can explain a lock without recomputing anything. balance_before/after stay ledger-based. Executable only by service_role (create-withdrawal edge function); authenticated clients are revoked (R9 closed).';

-- ---------------------------------------------------------------------------
-- 2. creator_locked_clips_balance - the UI-facing wrapper around the floor's
--    second term. Zero arguments on purpose: the phase's authorization group
--    asserts there is no caller-supplied identity to spoof (feature 14,
--    phase 11 section 16), and it is read-only, so it cannot move money.
--    Guards mirror the Phase 8 helper set: auth.uid() must exist, and the
--    caller must be an active creator (or an admin) - a suspended creator is
--    refused (deviation 9 of Phase 8).
--
--    locked_earnings is the COUNT of locked rewards (phase 11 section 7
--    literally: "locked_earnings: count of those rewards"), while locked_clips
--    is their money sum - the pair the earnings block and the withdrawal form
--    render.
-- ---------------------------------------------------------------------------
create or replace function public.creator_locked_clips_balance()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_locked numeric(12,2) := 0;
  v_earnings bigint := 0;
begin
  if auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.is_admin() is not true and not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'creator' and is_suspended = false
  ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select coalesce(sum(r.reward_amount), 0)::numeric(12,2), count(*)::bigint
    into v_locked, v_earnings
    from public.clip_rewards r
   where r.creator_id = auth.uid()
     and r.status = 'locked';

  return jsonb_build_object(
    'ok', true,
    'creator_id', auth.uid(),
    'locked_clips', round(v_locked, 2),
    'locked_earnings', v_earnings
  );
end;
$$;

comment on function public.creator_locked_clips_balance() is
  'Creator-scoped locked clipping money: {ok, creator_id, locked_clips (sum of locked clip_rewards.reward_amount), locked_earnings (count of those rewards)} for auth.uid() only. Zero-argument by design - there is no identity parameter to spoof. SECURITY DEFINER, stable, read-only; active creator or admin, suspended creators refused (Phase 8 guard set). The UI reads this (or creator_clipped_summary''s locked_total, which is the same sum) instead of computing a money subtraction client-side.';

revoke all on function public.creator_locked_clips_balance() from public, anon;
grant execute on function public.creator_locked_clips_balance() to authenticated;

commit;
