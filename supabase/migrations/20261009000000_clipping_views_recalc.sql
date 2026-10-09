-- =============================================================================
-- VIEWS RECALC - ADMIN VALID-VIEW EDITS RECALCULATE LOCKED REWARDS
-- =============================================================================
-- RESULT
--   admin_clip_set_views gains a recalculation branch: when the clip is
--   APPROVED, already carries a clip_rewards row, and the figure actually
--   changed, the server re-prices the reward with the exact formula approve
--   uses, posts the difference as one append-only ledger row, and refreshes
--   the campaign's derived budget/counters. Pending clips behave exactly as
--   before (no reward exists yet, so there is nothing to re-price).
--
--   Valid views stay admin-controlled and replace-wholesale; the reward amount
--   is never accepted from the client. Creators still have no write path to
--   valid_views, reward_amount, lock state, ledger or budget.
--
-- DEVIATIONS / DELIBERATE CHOICES
--   1. clip_rewards rows become re-priceable ONLY under a transaction-local
--      paypage.clip_recalc flag announced by this RPC (the same pattern as
--      paypage.clip_money and paypage.clip_unlock). Direct DML still raises
--      clip_rewards_snapshot_immutable, deletes still raise, and the lock
--      columns still require the unlock flag. The regression suite's T2
--      immutability proofs keep passing unchanged.
--   2. Ledger deltas are type 'adjustment', never a second 'clip_reward' row:
--      the partial unique index ledger_clip_reward_reference_unique forbids a
--      second clip_reward row per reward, and the sign CHECK forbids negative
--      clip_reward amounts (a views decrease must post a negative delta).
--      reference_type stays 'clip_reward' with reference_id = the reward id,
--      so the admin/creator ledger feeds keep the campaign context through
--      their existing clip_rewards join.
--   3. A closed campaign still refuses with campaign_closed (unchanged): close
--      is the terminal, audited settlement of a campaign's figures.
--   4. An UNLOCKED reward (creator stopped) still recalculates: the delta
--      lands in the ledger, which is exactly spendable money, so later view
--      growth after a stop grows the available balance through the normal
--      ledger sum rather than a special case.
--   5. Budget is enforced on the positive delta only, recomputed under the
--      campaign lock like approve does. A refusal writes nothing at all: the
--      clips update, the trail row, the audit row, the reward and the ledger
--      delta are one transaction.
--
-- ORDER OF OPERATIONS
--   is_admin -> PIN -> lock the campaign -> closed gate -> lock the clip ->
--   status gate -> views/note/checklist validation -> (approved + changed =>
--   lock the reward -> recompute amount -> budget gate on the delta ->
--   creator advisory lock -> ledger chain read) -> write clips + reward +
--   ledger delta + trail + audit -> result. One transaction throughout.
--
-- MONEY
--   This is the second money path after approve, and it follows approve's
--   rules: server-computed amounts only, campaign lock first, creator
--   advisory lock for the ledger chain, balance_after = balance_before +
--   delta, budget_committed re-derived by trigger (now on INSERT OR UPDATE),
--   idempotent on unchanged figures (no money rows when changed:false).
-- =============================================================================

-- ----------------------------------------------------------------------------
-- 1. GUARD: snapshot columns become re-priceable under paypage.clip_recalc
-- ----------------------------------------------------------------------------

create or replace function public.clip_rewards_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'clip_rewards_immutable' using errcode = '42501';
  end if;

  -- Everything that describes the money decision is frozen, except through
  -- the views-recalc RPC, which announces itself with a transaction-local
  -- flag exactly like the unlock RPCs do. A reward may be unlocked, never
  -- re-attributed or re-pointed.
  if new.reward_amount is distinct from old.reward_amount
     or new.valid_views is distinct from old.valid_views
     or new.payout_per_1k_views is distinct from old.payout_per_1k_views
     or new.capped is distinct from old.capped then
    if coalesce(current_setting('paypage.clip_recalc', true), '0') <> '1' then
      raise exception 'clip_rewards_snapshot_immutable' using errcode = '42501';
    end if;
  end if;

  if new.creator_id is distinct from old.creator_id
     or new.campaign_id is distinct from old.campaign_id
     or new.participation_id is distinct from old.participation_id
     or new.clip_id is distinct from old.clip_id
     or new.ledger_entry_id is distinct from old.ledger_entry_id
     or new.campaign_title is distinct from old.campaign_title
     or new.platform is distinct from old.platform
     or new.created_by is distinct from old.created_by
     or new.credited_at is distinct from old.credited_at then
    raise exception 'clip_rewards_snapshot_immutable' using errcode = '42501';
  end if;

  -- The lock itself moves only through the unlock RPCs, which announce
  -- themselves with a transaction-local flag.
  if new.status is distinct from old.status
     or new.unlock_reason is distinct from old.unlock_reason
     or new.unlocked_at is distinct from old.unlocked_at then
    if coalesce(current_setting('paypage.clip_unlock', true), '0') <> '1' then
      raise exception 'clip_rewards_unlock_requires_rpc' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.clip_rewards_guard() is
  'clip_rewards is append-mostly: no deletes ever; the money snapshot (reward_amount, valid_views, payout_per_1k_views, capped) moves only through admin_clip_set_views'' recalculation branch, which announces paypage.clip_recalc for its own UPDATE; attribution columns never move; the lock moves only under paypage.clip_unlock.';

-- ----------------------------------------------------------------------------
-- 2. TRIGGER: maintain derived counters on INSERT and on recalc UPDATE
-- ----------------------------------------------------------------------------
-- AFTER INSERT OR UPDATE on clip_rewards, so the counters and the budget are
-- recomputed from the reward ledger itself after a recalculation too. The
-- recompute is idempotent (sums, not increments), so the extra fire on an
-- unlock flip changes nothing: same sums, same rate lock.

drop trigger if exists clip_campaigns_apply_reward on public.clip_rewards;
create trigger clip_campaigns_apply_reward
  after insert or update on public.clip_rewards
  for each row execute function public.clip_campaigns_apply_reward();

-- ----------------------------------------------------------------------------
-- 3. admin_clip_set_views - with the approved-clip recalculation branch
-- ----------------------------------------------------------------------------

create or replace function public.admin_clip_set_views(
  p_clip_id uuid,
  p_valid_views numeric,
  p_source_note text,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_campaign public.clip_campaigns%rowtype;
  v_campaign_id uuid;
  v_clip  public.clips%rowtype;
  v_reward public.clip_rewards%rowtype;
  v_note  text := btrim(coalesce(p_source_note, ''));
  v_before bigint;
  v_after  bigint;
  -- Recalculation state. Stays null unless the approved branch runs.
  v_recalc boolean := false;
  v_old_amount numeric(12,2);
  v_gross numeric(12,2);
  v_capped_amount numeric(12,2);
  v_new_amount numeric(12,2);
  v_capped boolean := false;
  v_delta numeric(12,2) := 0;
  v_committed_excl numeric(12,2) := 0;
  v_remaining numeric(12,2);
  v_ledger_before numeric(12,2);
  v_delta_ledger_id uuid;
  v_recalc_flag text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Read the clip's campaign id without a lock (a missing clip costs
  -- nothing), take THE campaign lock, then the clip - the order approve
  -- uses, so a set-views and an approve of the same clip serialise on the
  -- campaign row instead of racing on the clip.
  select campaign_id
    into v_campaign_id
    from public.clips
   where id = p_clip_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  select * into v_campaign
    from public.clip_campaigns
   where id = v_campaign_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- A closed campaign is read-only everywhere: the figures an approved clip
  -- paid on are history once the campaign is closed, even though the clip
  -- row itself stays 'approved'.
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', false, 'error', 'campaign_closed',
      'campaign_id', v_campaign.id, 'status', 'closed'
    );
  end if;

  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- A rejected clip's history is frozen at the judgement, and a lapsed one
  -- is closed. Only pending and approved are editable.
  if v_clip.status not in ('pending', 'approved') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  -- Null is refused rather than treated as "clear it": a wrong number is
  -- replaced by the right one, never by nothing.
  if p_valid_views is null then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Enter the view count shown on the platform insights screen.'
    );
  end if;

  if p_valid_views < 0 or p_valid_views > 100000000 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Views must be a whole number between 0 and 100,000,000.'
    );
  end if;

  -- Checked after the range so a scientific-notation paste is reported as a
  -- range problem first and a stray decimal as a precision problem.
  if p_valid_views <> trunc(p_valid_views) then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'valid_views',
      'message', 'Views must be a whole number. Enter the figure exactly as the insights screen shows it.'
    );
  end if;

  if char_length(v_note) < 3 or char_length(v_note) > 500 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'source_note',
      'message', 'Write where you saw this number - at least 3 characters, at most 500.'
    );
  end if;

  -- The whole evidence model: a passing checklist is what makes a number
  -- "verified" rather than typed. Zero on a non-passing clip is still
  -- allowed, because "I watched it and it has no views" is a real
  -- observation.
  if v_clip.checklist_outcome is distinct from 'passed' and p_valid_views > 0 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'checklist',
      'message', 'Complete the checklist and pass it before recording verified views.'
    );
  end if;

  v_before := v_clip.valid_views;
  v_after  := p_valid_views::bigint;

  -- -----------------------------------------------------------------
  -- Recalculation branch: an approved clip whose figure actually
  -- changed re-prices its locked reward. Everything is computed BEFORE
  -- anything is written, so a budget refusal leaves no partial state:
  -- no clips update, no trail row, no audit row, no reward change.
  -- -----------------------------------------------------------------
  if v_clip.status = 'approved' and v_before is distinct from v_after then
    select * into v_reward
    from public.clip_rewards
    where clip_id = p_clip_id
    for update;

    if not found then
      -- An approved clip always carries its reward (approve writes both in
      -- one transaction). If it does not, the ledger is inconsistent and the
      -- safe answer is to write nothing, not to invent money.
      return jsonb_build_object('ok', false, 'error', 'reward_not_found',
        'clip_id', p_clip_id);
    end if;

    v_old_amount := v_reward.reward_amount;

    -- Same formula approve uses: numeric, half-up, cap, then the
    -- below-threshold rule. The client supplies none of this.
    v_gross := round(v_after::numeric / 1000.0 * v_campaign.payout_per_1k_views, 2);
    v_capped_amount := least(v_gross, coalesce(v_campaign.max_reward_per_submission, v_gross));
    v_capped := v_capped_amount < v_gross;
    v_new_amount := case
      when v_capped_amount > 0 and v_capped_amount < coalesce(v_campaign.min_reward_threshold, 0)
        then 0
      else v_capped_amount
    end;

    v_delta := round(v_new_amount - v_old_amount, 2);

    if v_delta <> 0 then
      -- Budget, recomputed from clip_rewards while holding the campaign
      -- lock, excluding the reward being re-priced. A positive delta that
      -- does not fit refuses the whole edit: no partial credit.
      select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
        into v_committed_excl
        from public.clip_rewards r
        where r.campaign_id = v_campaign.id
          and r.id <> v_reward.id;
      v_remaining := round(v_campaign.budget_total - v_committed_excl, 2);

      if v_new_amount > v_remaining then
        return jsonb_build_object(
          'ok', false,
          'error', 'budget_exceeded',
          'amount', v_new_amount,
          'previous_amount', v_old_amount,
          'valid_views', v_after,
          'payout_per_1k_views', v_campaign.payout_per_1k_views,
          'budget_total', v_campaign.budget_total,
          'budget_committed', round(v_committed_excl + v_old_amount, 2),
          'budget_remaining', round(v_remaining - v_old_amount, 2));
      end if;

      -- The per-creator serialiser every other ledger writer uses, so this
      -- creator's recalculation cannot interleave with a sale, a withdrawal
      -- reservation or an approval. Campaign is already locked; the order is
      -- campaign -> clip -> reward -> creator everywhere.
      perform pg_advisory_xact_lock(hashtextextended(v_clip.creator_id::text, 0));

      -- Balance chain read under that lock, so balance_after =
      -- balance_before + delta holds against everything else in flight.
      select coalesce(sum(l.amount), 0)::numeric(12,2)
        into v_ledger_before
        from public.ledger_entries l
        where l.creator_id = v_clip.creator_id;

      v_delta_ledger_id := gen_random_uuid();

      insert into public.ledger_entries (
        id, creator_id, type, amount, reference_type, reference_id,
        balance_before, balance_after
      ) values (
        v_delta_ledger_id, v_clip.creator_id, 'adjustment', v_delta,
        'clip_reward', v_reward.id,
        v_ledger_before, round(v_ledger_before + v_delta, 2)
      );
    end if;

    -- The reward row follows the new figure even when the amount did not
    -- move (cap plateau or below-threshold zero): views_total and the stored
    -- snapshot must never drift from what the clip holds.
    v_recalc_flag := coalesce(current_setting('paypage.clip_recalc', true), '0');
    perform set_config('paypage.clip_recalc', '1', true);
    begin
      update public.clip_rewards
      set valid_views = v_after,
          reward_amount = v_new_amount,
          capped = v_capped
      where id = v_reward.id;
    exception when others then
      perform set_config('paypage.clip_recalc', v_recalc_flag, true);
      raise;
    end;
    perform set_config('paypage.clip_recalc', v_recalc_flag, true);

    v_recalc := true;
  end if;

  update public.clips
  set valid_views = v_after
  where id = p_clip_id;

  -- The trail row: before -> after plus the note, same as every other edit.
  -- On a recalculation the amount movement is recorded in the audit row and
  -- the ledger delta; this row stays the views evidence.
  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action,
    valid_views_before, valid_views_after, note
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'set_views',
    v_before, v_after, v_note
  );

  -- Same transaction as the update, so an audit row can never be missing
  -- for a change that landed.
  perform public.admin_audit(
    'admin.clip.set_views',
    'clips',
    p_clip_id,
    jsonb_build_object(
      'clip_id', p_clip_id,
      'campaign_id', v_clip.campaign_id,
      'before', v_before,
      'after', v_after,
      'source_note', v_note,
      'reviewer_id', v_clip.reviewer_id,
      'checklist_outcome', v_clip.checklist_outcome,
      'reward_recalculated', v_recalc,
      'previous_reward_amount', case when v_recalc then v_old_amount else null end,
      'reward_amount', case when v_recalc then v_new_amount else null end,
      'reward_delta', case when v_recalc then v_delta else null end,
      'ledger_delta_id', v_delta_ledger_id,
      'reward_status', (select status from public.clip_rewards where clip_id = p_clip_id),
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'budget_total', v_campaign.budget_total,
      'budget_committed', (select budget_committed from public.clip_campaigns where id = v_campaign.id),
      'budget_remaining', (select round(budget_total - budget_committed, 2) from public.clip_campaigns where id = v_campaign.id)
    )
  );

  -- changed:false still carries an audit row and a trail row: re-entering
  -- the same figure deliberately is an act worth recording, and the flag
  -- exists only so the UI can skip a toast that would say something
  -- happened. A changed:false edit never recalculates (same views price
  -- the same amount), so no money rows exist for it by construction.
  return jsonb_build_object(
    'ok', true,
    'valid_views', v_after,
    'previous_valid_views', v_before,
    'changed', v_before is distinct from v_after,
    'reward_recalculated', v_recalc,
    'previous_reward_amount', case when v_recalc then v_old_amount else null end,
    'reward_amount', case when v_recalc then v_new_amount else null end,
    'reward_delta', case when v_recalc then v_delta else null end,
    'ledger_delta_id', v_delta_ledger_id,
    'locked', case when v_recalc
      then (select status = 'locked' from public.clip_rewards where clip_id = p_clip_id)
      else null end,
    'clip_id', p_clip_id,
    'campaign_id', v_clip.campaign_id,
    'creator_id', v_clip.creator_id,
    'payout_per_1k_views', v_campaign.payout_per_1k_views,
    'budget_total', v_campaign.budget_total,
    'budget_committed', (select budget_committed from public.clip_campaigns where id = v_campaign.id),
    'budget_remaining', (select round(budget_total - budget_committed, 2) from public.clip_campaigns where id = v_campaign.id)
  );
end;
$$;

comment on function public.admin_clip_set_views(uuid, numeric, text, text) is
  'Admin records the valid view count a platform''s own insights screen showed for a pending or approved clip. PIN-gated, last-write-wins, replaced never incremented, mandatory source note. Locks the campaign first, then the clip, and refuses a closed campaign with campaign_closed. On an APPROVED clip whose figure changed, re-prices the reward with approve''s formula, posts the difference as one adjustment ledger row (adjustments carry any sign; a second clip_reward row is forbidden by the reference index), and refreshes the derived budget/counters; a positive delta that exceeds the remaining budget refuses the whole edit with budget_exceeded. Writes one clip_reviews set_views trail row and one admin.clip.set_views audit row. Positive views require checklist_outcome = ''passed''.';

revoke all on function public.admin_clip_set_views(uuid, numeric, text, text) from public, anon;

grant execute on function public.admin_clip_set_views(uuid, numeric, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. REALTIME: creators observe admin view/reward changes without refresh
-- ----------------------------------------------------------------------------
-- The creator realtime channel listens to ledger_entries already (money),
-- but clips/clip_rewards/participants/campaigns/reviews were never added to
-- the publication, so an admin correcting views never reached the creator's
-- submission detail, campaign detail or earnings header. Delivery stays
-- RLS-filtered: creators only receive rows their policies let them read.

do $realtime_pub$
declare
  v_table text;
begin
  foreach v_table in array array[
    'clip_campaigns',
    'clip_campaign_participants',
    'clips',
    'clip_reviews',
    'clip_rewards'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $realtime_pub$;
