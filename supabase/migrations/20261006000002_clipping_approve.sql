-- =============================================================================
-- PHASE 7 - REWARD ENGINE, BUDGET ENFORCEMENT, LEDGER & LOCKED EARNINGS
-- =============================================================================
-- RESULT
--   The one and only place in the codebase where clipping money is created:
--   admin_clip_approve_clip. In a single serialised transaction it computes the
--   reward from views and rate, applies cap and threshold, consumes campaign
--   budget, writes one ledger_entries row, creates one clip_rewards row, flips
--   the clip to approved, writes one clip_reviews trail row and one audit row,
--   and leaves the creator's money LOCKED. Idempotent, concurrency-safe,
--   PIN-gated, audited, and unreachable by any other path.
--
--   Nothing unlocks anything here (Phase 8), nothing changes withdrawal
--   eligibility (Phase 9), and no other way to create a clipping reward exists:
--   no batch approve, no auto-approve, no import.
--
-- DEVIATIONS FROM docs/clippingphase.md 9, each deliberate
--
--   1. FOUR BOUND RELAXATIONS, because 9.6 says "No new tables or columns" and
--      also asks for approvals the shipped schema refuses (migrations outrank
--      the plan document; the plan's own §11/§12 require these values):
--        - clip_rewards_amount_check   `> 0`  -> `>= 0`. §11: a below-threshold
--          clip is approved with ₹0.00 and STILL gets a reward row ("the work
--          is recorded, the money is not"), so reward_amount must be storable
--          as zero.
--        - clip_rewards_views_check    `between 1 and 2000000000` -> `between 0
--          and 2000000000`. §12's worked table starts at 0 views -> ₹0.00 and
--          Phase 6 already made clips.valid_views nullable-with-zero a real
--          answer.
--        - clip_reviews_reward_positive_check  `> 0` -> `>= 0`, and
--          clip_reviews_approve_shape_check  `reward_amount > 0 and
--          valid_views_after > 0` -> `>= 0` on both. The trail row for the
--          ₹0.00 approval above must be storable, and Phase 6 already relaxed
--          clip_reviews_views_after_check to `>= 0`.
--        - ledger_entries_amount_sign_check  `type = 'clip_reward' and amount >
--          0` -> `>= 0`. A zero-credit ledger row is not optional: §12 "one
--          reward, one ledger row ... always together or not at all", and
--          balance_before = balance_after + 0 keeps the chain reconcilable.
--      Every relaxation is drop-then-add (CREATE CONSTRAINT ... IF NOT EXISTS
--      does not exist for CHECK), which re-validates existing rows: a value
--      that must not already be there would fail the ADD.
--
--   2. THREE COUNTER COLUMNS + ONE TRIGGER. 9.6 says "No new columns", then in
--      the same breath specifies `reward_totals`, `views_total` and
--      `rewarded_clips_count` and a trigger that maintains them. They do not
--      exist, and budget_committed must stay DERIVED rather than hand-advanced
--      by the approve function, so the columns are added and
--      clip_campaigns_apply_reward recomputes all four from clip_rewards for
--      the campaign on every reward insert. No arithmetic about money lives in
--      the approve function beyond the one-time budget check.
--
--   3. THE RATE IS FROZEN BY THE TRIGGER. 9 never says who writes
--      clip_campaigns.rate_locked_at, but Phase 2's update function refuses a
--      rate change whenever it is set and its own comment says "the first
--      credit lands (Phase 7)". The trigger therefore sets it on the first
--      reward: one credit freezes the rate forever, prospectively only - every
--      reward snapshots payout_per_1k_views anyway.
--
--   4. THE PLAN'S §7 INSERT ORDER IS IMPOSSIBLE, so it is inverted. The plan
--      inserts clip_rewards first and then updates it with the ledger id; the
--      shipped schema has clip_rewards.ledger_entry_id NOT NULL and
--      clip_rewards_guard makes that column immutable after insert. The reward
--      id is therefore generated up front, the LEDGER ROW IS INSERTED FIRST
--      (reference_type='clip_reward', reference_id = the pre-generated reward
--      id), then clip_rewards is inserted pointing at it. Nothing is ever
--      updated. A second partial unique index on ledger_entries
--      (reference_type, reference_id) where type='clip_reward' gives the plan's
--      "unique (reference_type, reference_id) makes a second reward for the
--      same reward row impossible at the schema level" - the existing
--      ledger_sale_reference_unique only covers type='sale'.
--
--   5. IDEMPOTENCY IS CHECKED BEFORE THE BUDGET, not after it. 9.7 reads
--      budget (step 10) then idempotency (step 11). With a fully committed
--      budget a retry of an approval that already succeeded would then answer
--      `budget_exceeded` instead of `already_approved`, which §15 explicitly
--      forbids ("Double approve / retry after timeout -> already_approved").
--      The exists-check runs first, so a retry is idempotent no matter what
--      the budget looks like now.
--
--   6. BUSINESS FAILURES ARE RETURNED, NOT RAISED. Only not_authorized is
--      raised (42501). budget_exceeded, invalid_status, clip_not_found,
--      checklist_not_passed, views_not_recorded, verification_incomplete and
--      invalid_rate come back as {ok:false, error, ...context}. A raise with
--      errcode 22023 would reach adminRpcError, whose SQLSTATE-first date-range
--      fallback would render "budget_exceeded" as "Please choose a valid date
--      range". This is the same decision Phase 6 recorded, and it is why every
--      failure carries its context figures in the payload.
--
--   7. THE APPROVE FUNCTION TAKES p_verification JSONB. 9.7's signature is
--      (p_clip_id, p_pin_token, p_dry_run) and never mentions the checklist,
--      but the shipped schema REQUIRES it: clip_reviews_approve_shape_check
--      demands a complete eight-boolean `verification` on every approve row,
--      clip_reviews_verification_keys_check pins the eight keys, and
--      docs/clippingfeature.md 5 says "The client sends views and a verification
--      checklist - never an amount" and 15.x requires "the 8-point checklist as
--      required checkboxes" with Approve disabled until every one is ticked
--      (error table: approving without all eight true -> verification_incomplete).
--      Schema + feature doc outrank the plan, so the drawer collects the eight
--      checks and the server refuses an incomplete object.
--
--   8. AN ADVISORY LOCK PER CREATOR is taken IN ADDITION TO the plan's campaign
--      lock (9.7 step 4 - still the first lock, still the serialiser). Every
--      other ledger writer in the engine (sale credit, adjustment, withdrawal
--      reservation) serialises per creator with
--      pg_advisory_xact_lock(hashtextextended(creator_id::text, 0)) so that
--      balance_before/balance_after never interleave; approval must do the same
--      or a creator's first reward could race their first sale. Lock order is
--      campaign -> creator everywhere and approval is the only path that takes
--      both, so there is no cycle.
--
--   9. READ SURFACES GAIN THE LOCKED FIGURES (9.4/9.10): the queue's stats
--      carry budget_total/budget_committed for the "Locked this campaign" tile,
--      admin__transactions_base learns type='clip_reward' + the campaign title,
--      admin_balances and admin_creator gain locked_clips, and creator
--      projections gain the reward snapshot rate and lock state. Every one of
--      these is a read; none of them writes money.
--
--  10. THE TRIGGER ANNOUNCES THE BUDGET MOVE, THEN TAKES IT BACK. SET LOCAL
--      lasts until the END OF THE TRANSACTION, not until the end of the
--      statement, so a trigger that set paypage.clip_money='1' and left it set
--      would silence clip_campaign_budget_locked for everything that followed
--      in the same transaction - a direct UPDATE on budget_committed would sail
--      straight through. (It does: seeding a reward row in the same
--      transaction as that assertion is exactly what the Phase 1 suite does.)
--      The trigger therefore saves the flag, sets it for its own UPDATE, and
--      restores whatever it found, so the announcement is scoped to the single
--      statement it is for and an enclosing money RPC's own announcement is
--      never clobbered.
--
-- ORDER OF OPERATIONS (docs/clippingphase.md 9.7)
--   is_admin -> PIN -> [dry run returns here] -> lock the CAMPAIGN -> lock the
--   clip -> idempotency -> status -> checklist -> views -> verification ->
--   calculate -> budget -> lock the creator -> ledger row -> reward row ->
--   clip -> trail -> audit -> result. Steps after the campaign lock are one
--   transaction: the locks, the ledger row, the reward, the clip, the trail and
--   the audit cannot be observed apart, and budget_exceeded writes nothing.
--
-- MONEY
--   amount = round(valid_views / 1000.0 * payout_per_1k_views, 2) in numeric,
--   half-up, then cap = least(amount, max_reward_per_submission), then
--   `0 < amount < min_reward_threshold -> 0`. Never float, never negative, never
--   accepted from a client. The dry-run figure and the write path run the same
--   expression, so the dialog cannot disagree with the credit.
-- =============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. SCHEMA: the four bounds this phase actually needs (see deviation 1)
-- ----------------------------------------------------------------------------

alter table public.clip_rewards
  drop constraint if exists clip_rewards_amount_check;

alter table public.clip_rewards
  add constraint clip_rewards_amount_check
    check (reward_amount >= 0);

comment on constraint clip_rewards_amount_check on public.clip_rewards is
  'The credited amount. 0 is a real approval (below min_reward_threshold, or 0 views) and still gets a row, a trail row and an audit row; negatives are impossible from clipping - corrections go through the audited adjustment tool.';

alter table public.clip_rewards
  drop constraint if exists clip_rewards_views_check;

alter table public.clip_rewards
  add constraint clip_rewards_views_check
    check (valid_views between 0 and 2000000000);

comment on constraint clip_rewards_views_check on public.clip_rewards is
  'Snapshot of clips.valid_views at approval time. 0 is a real observation and prices at ₹0.00; the ceiling is the physical bound. The business bound of 100,000,000 lives in admin_clip_approve_clip, exactly as admin_clip_set_views holds it for clips.';

alter table public.clip_reviews
  drop constraint if exists clip_reviews_reward_positive_check;

alter table public.clip_reviews
  add constraint clip_reviews_reward_positive_check
    check (reward_amount is null or reward_amount >= 0);

alter table public.clip_reviews
  drop constraint if exists clip_reviews_approve_shape_check;

alter table public.clip_reviews
  add constraint clip_reviews_approve_shape_check
    check (action <> 'approve' or (
      verification is not null
      and reward_amount is not null and reward_amount >= 0
      and valid_views_after is not null and valid_views_after >= 0
      and rejection_reason is null));

comment on constraint clip_reviews_approve_shape_check on public.clip_reviews is
  'An approve row always carries the complete eight-boolean verification, the view count it paid on and the amount it paid - including a legitimate ₹0.00 - and never a rejection reason.';

alter table public.ledger_entries
  drop constraint if exists ledger_entries_amount_sign_check;

alter table public.ledger_entries
  add constraint ledger_entries_amount_sign_check check (
    (type = 'sale' and amount > 0)
    or (type = 'withdrawal' and amount < 0)
    or (type = 'withdrawal_reversal' and amount > 0)
    or (type = 'clip_reward' and amount >= 0)
    or (type = 'adjustment')
  );

comment on constraint ledger_entries_amount_sign_check on public.ledger_entries is
  'Per-type sign. clip_reward is a non-negative credit: a below-threshold approval posts ₹0.00 so reward and ledger row stay together, which keeps balance_after = balance_before exactly instead of dropping the row that proves the decision happened.';

-- The plan's "(reference_type, reference_id) makes a second reward for the same
-- reward row impossible at the schema level". The shipped index from ledger
-- sale idempotency is partial over type='sale', so clipping needs its own.
create unique index if not exists ledger_clip_reward_reference_unique
  on public.ledger_entries (reference_type, reference_id)
  where type = 'clip_reward';

-- ----------------------------------------------------------------------------
-- 2. SCHEMA: campaign reward counters (see deviation 2)
-- ----------------------------------------------------------------------------

alter table public.clip_campaigns
  add column if not exists reward_totals numeric(12,2) not null default 0,
  add column if not exists views_total bigint not null default 0,
  add column if not exists rewarded_clips_count integer not null default 0;

alter table public.clip_campaigns
  drop constraint if exists clip_campaigns_counters_check;

alter table public.clip_campaigns
  add constraint clip_campaigns_counters_check
    check (reward_totals >= 0 and views_total >= 0 and rewarded_clips_count >= 0);

comment on column public.clip_campaigns.reward_totals is
  'Derived: sum(clip_rewards.reward_amount) for this campaign. Maintained only by clip_campaigns_apply_reward, never hand-written - budget_committed is set to the same figure so the budget can never drift from the reward ledger.';

comment on column public.clip_campaigns.views_total is
  'Derived: sum(clip_rewards.valid_views) for this campaign - the paid views the campaign has consumed.';

comment on column public.clip_campaigns.rewarded_clips_count is
  'Derived: count(clip_rewards) for this campaign. Includes ₹0.00 approvals, which are recorded decisions.';

-- ----------------------------------------------------------------------------
-- 3. TRIGGER: clip_campaigns_apply_reward
-- ----------------------------------------------------------------------------
-- AFTER INSERT on clip_rewards, so the counters and the budget are recomputed
-- from the reward ledger itself rather than advanced by arithmetic in the
-- approve function. Inside the campaign row lock every approval already holds,
-- the recompute cannot race; outside any lock (there is no other insert path)
-- it still cannot drift, because it is a recompute and not an increment.

create or replace function public.clip_campaigns_apply_reward()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_totals      numeric(12,2);
  v_views       bigint;
  v_count       integer;
  -- What the flag already said, so an enclosing money RPC's own announcement
  -- survives this trigger instead of being clobbered back to '0'.
  v_flag        text := coalesce(current_setting('paypage.clip_money', true), '0');
begin
  -- The lifecycle guard only lets budget_committed move when the transaction
  -- announces itself, and this trigger is the thing moving it. The
  -- announcement is taken, used, and given back (deviation 10) so it covers
  -- exactly this UPDATE and nothing that follows it in the transaction.
  perform set_config('paypage.clip_money', '1', true);

  begin
    select
      coalesce(sum(r.reward_amount), 0)::numeric(12,2),
      coalesce(sum(r.valid_views), 0)::bigint,
      count(*)::integer
    into v_totals, v_views, v_count
    from public.clip_rewards r
    where r.campaign_id = new.campaign_id;

    update public.clip_campaigns
    set reward_totals       = v_totals,
        views_total         = v_views,
        rewarded_clips_count = v_count,
        budget_committed    = v_totals,
        -- The first credit freezes the rate forever (Phase 2 refuses a rate
        -- change from that moment on). Setting it from null is allowed by the
        -- lifecycle guard; un-setting it never is.
        rate_locked_at      = coalesce(rate_locked_at, now())
    where id = new.campaign_id;
  exception when others then
    -- Never leave the announcement behind on a failed statement: a caught
    -- error later in the same transaction must still see the guard working.
    perform set_config('paypage.clip_money', v_flag, true);
    raise;
  end;

  perform set_config('paypage.clip_money', v_flag, true);

  return new;
end;
$$;

comment on function public.clip_campaigns_apply_reward() is
  'Maintains reward_totals, views_total, rewarded_clips_count and budget_committed from clip_rewards for the campaign that was just credited, and freezes the campaign rate on the first credit. Announces itself to clip_campaigns_lifecycle_guard with paypage.clip_money for the span of its own UPDATE only, saving and restoring whatever the flag held before.';

drop trigger if exists clip_campaigns_apply_reward on public.clip_rewards;
create trigger clip_campaigns_apply_reward
  after insert on public.clip_rewards
  for each row execute function public.clip_campaigns_apply_reward();

-- ----------------------------------------------------------------------------
-- 4. admin_clip_approve_clip - the one and only function that creates money
-- ----------------------------------------------------------------------------
-- docs/clippingphase.md 9.7, in order:
--   1 is_admin, 2 PIN, 0 dry run (returns here), 4 lock the CAMPAIGN, 5 lock the
--   clip, 11 idempotency (moved up - deviation 5), 6 status, 7 checklist,
--   8 views, 7-verification, 9 calculate, 10 budget, 10b lock the creator,
--   12 ledger row -> reward row -> clip -> trail -> audit, 13 result.
-- Everything from the campaign lock on is one transaction: the locks, the
-- ledger row, the reward, the clip, the trail and the audit are observable
-- together or not at all, and a refusal at any gate writes nothing.

create or replace function public.admin_clip_approve_clip(
  p_clip_id      uuid,
  p_pin_token    text,
  p_verification jsonb default null,
  p_checklist    jsonb default null,
  p_dry_run      boolean default false
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip           public.clips%rowtype;
  v_campaign       public.clip_campaigns%rowtype;
  v_existing       public.clip_rewards%rowtype;
  v_keys     constant text[] := array[
    'url_opened','platform_correct','content_matches_brief','ownership_confirmed',
    'code_present','code_matches','requirements_met','views_counted'];
  v_key            text;
  v_campaign_id    uuid;
  v_verified       boolean := false;
  v_outcome        text;
  v_gross          numeric(12,2);
  v_capped_amount  numeric(12,2);
  v_amount         numeric(12,2);
  v_capped         boolean := false;
  v_committed      numeric(12,2) := 0;
  v_remaining      numeric(12,2);
  v_before         numeric(12,2);
  v_ledger_id      uuid;
  v_reward_id      uuid;
  v_blocked        text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- The eight approval checks (deviation 7): every key present and every one
  -- the boolean true. Absent, false or a non-boolean is incomplete, and the
  -- write path refuses an incomplete object - the drawer cannot approve until
  -- all eight are ticked, and the server does not take its word for it.
  v_verified := p_verification is not null and jsonb_typeof(p_verification) = 'object';
  if v_verified then
    foreach v_key in array v_keys loop
      if p_verification -> v_key is distinct from 'true'::jsonb then
        v_verified := false;
        exit;
      end if;
    end loop;
  end if;

  -- -----------------------------------------------------------------
  -- DRY RUN (9.7 step 0). Read-only: takes no lock, writes nothing, and
  -- never raises on a business condition. blocked_reason is the first
  -- gate the write path would fail, so the confirm dialog can say why
  -- approval is disabled while still showing the figures it would pay.
  -- -----------------------------------------------------------------
  if coalesce(p_dry_run, false) then
    select * into v_clip from public.clips where id = p_clip_id;
    if not found then
      return jsonb_build_object('ok', true, 'dry_run', true, 'would_succeed', false,
        'blocked_reason', 'clip_not_found', 'verification_ok', v_verified);
    end if;

    select * into v_campaign from public.clip_campaigns where id = v_clip.campaign_id;
    if not found then
      return jsonb_build_object('ok', true, 'dry_run', true, 'would_succeed', false,
        'blocked_reason', 'campaign_not_found', 'verification_ok', v_verified);
    end if;

    -- An already-approved clip is answered from the reward that exists, so a
    -- drawer opened on an approved row never shows a payable figure twice.
    select * into v_existing from public.clip_rewards where clip_id = p_clip_id;
    if found then
      return jsonb_build_object(
        'ok', true, 'dry_run', true, 'would_succeed', false,
        'blocked_reason', 'already_approved', 'verification_ok', v_verified,
        'already_approved_amount', v_existing.reward_amount,
        'credited_at', v_existing.credited_at,
        'budget_total', v_campaign.budget_total,
        'budget_committed', v_campaign.budget_committed,
        'budget_remaining', round(v_campaign.budget_total - v_campaign.budget_committed, 2));
    end if;

    -- Budget position for this campaign, recomputed from the reward ledger
    -- rather than trusted from the maintained column - the same recompute the
    -- write path performs under the lock.
    select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
      into v_committed
      from public.clip_rewards r
      where r.campaign_id = v_campaign.id;
    v_remaining := round(v_campaign.budget_total - v_committed, 2);

    -- Same gate order as the write path, so blocked_reason means the same
    -- thing in the dialog as it would on a refused approve.
    if v_clip.status <> 'pending' then
      v_blocked := 'invalid_status';
    elsif v_clip.checklist_outcome is distinct from 'passed' then
      v_blocked := 'checklist_not_passed';
    elsif v_clip.valid_views is null or v_clip.valid_views < 0
          or v_clip.valid_views > 100000000 then
      v_blocked := 'views_not_recorded';
    elsif not v_verified then
      v_blocked := 'verification_incomplete';
    end if;

    -- Figures whenever the view count is real: the dialog shows what would be
    -- paid next to the blocking reason instead of hiding it behind it.
    if v_clip.valid_views is not null and v_clip.valid_views between 0 and 100000000 then
      v_gross := round(v_clip.valid_views::numeric / 1000.0 * v_campaign.payout_per_1k_views, 2);
      v_capped_amount := least(v_gross, coalesce(v_campaign.max_reward_per_submission, v_gross));
      v_capped := v_capped_amount < v_gross;
      v_amount := case
        when v_capped_amount > 0 and v_capped_amount < coalesce(v_campaign.min_reward_threshold, 0)
          then 0
        else v_capped_amount
      end;
    end if;

    if v_blocked is null and (v_amount is null or v_amount > v_remaining) then
      v_blocked := case when v_amount is null then 'views_not_recorded' else 'budget_exceeded' end;
    end if;

    return jsonb_build_object(
      'ok', true,
      'dry_run', true,
      'would_succeed', v_blocked is null,
      'blocked_reason', v_blocked,
      'verification_ok', v_verified,
      'valid_views', v_clip.valid_views,
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'gross', v_gross,
      'capped', v_capped,
      'amount', v_amount,
      'min_reward_threshold', v_campaign.min_reward_threshold,
      'max_reward_per_submission', v_campaign.max_reward_per_submission,
      'budget_total', v_campaign.budget_total,
      'budget_committed', v_committed,
      'budget_remaining', v_remaining,
      'budget_remaining_after', case
        when v_amount is null then null
        else round(v_remaining - v_amount, 2)
      end);
  end if;

  -- -----------------------------------------------------------------
  -- WRITE PATH. Business conditions come back as {ok:false, error, ...
  -- context}; only authorization is raised (deviation 6), because a
  -- 22023 raise would be rendered by adminRpcError as a date-range
  -- message. Every payload carries the figures needed to explain it.
  -- -----------------------------------------------------------------

  -- Step 4 needs the campaign id before it can lock that row; a missing clip
  -- is answered without taking any lock at all.
  select campaign_id into v_campaign_id from public.clips where id = p_clip_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- Step 4: THE campaign lock. Every approval of any clip in this campaign
  -- serialises here, so budget_committed can never be observed mid-consumption
  -- and two approvals cannot both read the same remaining budget.
  select * into v_campaign
  from public.clip_campaigns
  where id = v_campaign_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- Step 5: the clip, under the campaign lock, so the lock order is
  -- campaign -> clip -> creator everywhere and never the reverse.
  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- Step 11 before step 10 (deviation 5): a retry of an approval that already
  -- landed answers already_approved with the reward it created, whatever the
  -- budget looks like now. This is the only path that returns ok:true twice
  -- for the same clip, and it never writes a second row.
  select * into v_existing from public.clip_rewards where clip_id = p_clip_id;
  if found then
    return jsonb_build_object(
      'ok', true,
      'already_approved', true,
      'status', 'approved',
      'locked', true,
      'clip_rewards_id', v_existing.id,
      'ledger_entry_id', v_existing.ledger_entry_id,
      'amount', v_existing.reward_amount,
      'valid_views', v_existing.valid_views,
      'payout_per_1k_views', v_existing.payout_per_1k_views,
      'capped', v_existing.capped,
      'credited_at', v_existing.credited_at);
  end if;

  -- Step 6: only pending clips can be approved. rejected/deferred/lapsed are
  -- terminal in their own direction, approved is handled just above.
  if v_clip.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status', 'status', v_clip.status);
  end if;

  -- Step 7: save the reviewer's triage checklist first if one came with the
  -- call, exactly as claim/release/defer/reject do - an approve must not lose
  -- the ticks the drawer is holding - and gate on the derived outcome.
  v_outcome := public.clip_apply_checklist(p_clip_id, p_checklist, v_campaign.platforms);

  if v_outcome is distinct from 'passed' then
    return jsonb_build_object('ok', false, 'error', 'checklist_not_passed',
      'checklist_outcome', coalesce(v_outcome, 'not_reviewed'));
  end if;

  -- Step 8: the view count this reward is priced on. 0 is a real observation
  -- and pays ₹0.00; null is "not recorded yet" and refuses.
  if v_clip.valid_views is null or v_clip.valid_views < 0 or v_clip.valid_views > 100000000 then
    return jsonb_build_object('ok', false, 'error', 'views_not_recorded',
      'valid_views', v_clip.valid_views);
  end if;

  -- Step 7/verification (deviation 7): the eight-boolean approval checklist
  -- the schema would refuse anyway - checked here so the refusal carries a
  -- sentence instead of a constraint violation.
  if not v_verified then
    return jsonb_build_object('ok', false, 'error', 'verification_incomplete');
  end if;

  -- Step 9: calculate. Numeric, half-up, from views and rate; the client never
  -- supplies any part of this. Rounding of a non-negative value is away from
  -- zero, which is the half-up the plan asks for.
  v_gross := round(v_clip.valid_views::numeric / 1000.0 * v_campaign.payout_per_1k_views, 2);
  v_capped_amount := least(v_gross, coalesce(v_campaign.max_reward_per_submission, v_gross));
  v_capped := v_capped_amount < v_gross;
  v_amount := case
    when v_capped_amount > 0 and v_capped_amount < coalesce(v_campaign.min_reward_threshold, 0)
      then 0
    else v_capped_amount
  end;

  -- Step 10: budget, recomputed from clip_rewards while holding the campaign
  -- lock. budget_exceeded returns nothing: no ledger row, no reward, no clip
  -- change, no trail, no audit.
  select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_committed
    from public.clip_rewards r
    where r.campaign_id = v_campaign.id;
  v_remaining := round(v_campaign.budget_total - v_committed, 2);

  if v_amount > v_remaining then
    return jsonb_build_object(
      'ok', false,
      'error', 'budget_exceeded',
      'amount', v_amount,
      'valid_views', v_clip.valid_views,
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'budget_total', v_campaign.budget_total,
      'budget_committed', v_committed,
      'budget_remaining', v_remaining);
  end if;

  -- Step 10b (deviation 8): the per-creator serialiser every other ledger
  -- writer uses, so this creator's first clipping reward cannot interleave
  -- with their first sale or withdrawal reservation. Campaign is already
  -- locked, and approval is the only path that locks both, in that order.
  perform pg_advisory_xact_lock(hashtextextended(v_clip.creator_id::text, 0));

  -- Balance chain read under that lock, so balance_after = balance_before +
  -- amount holds against everything else this creator has in flight.
  select coalesce(sum(l.amount), 0)::numeric(12,2)
    into v_before
    from public.ledger_entries l
    where l.creator_id = v_clip.creator_id;

  -- Step 12 (deviation 4): ids first, ledger row first, reward row second.
  -- clip_rewards.ledger_entry_id is NOT NULL and immutable, so the reward
  -- cannot be inserted first and back-filled; reference_id on the ledger row
  -- points at the reward id that is about to exist, and
  -- ledger_clip_reward_reference_unique makes a second ledger row for the
  -- same reward impossible at the schema level.
  v_reward_id := gen_random_uuid();
  v_ledger_id := gen_random_uuid();

  begin
    insert into public.ledger_entries (
      id, creator_id, type, amount, reference_type, reference_id,
      balance_before, balance_after
    ) values (
      v_ledger_id, v_clip.creator_id, 'clip_reward', v_amount, 'clip_reward', v_reward_id,
      v_before, round(v_before + v_amount, 2)
    );

    insert into public.clip_rewards (
      id, campaign_id, participation_id, clip_id, creator_id, ledger_entry_id,
      valid_views, payout_per_1k_views, reward_amount, capped, status,
      campaign_title, platform, created_by, credited_at
    ) values (
      v_reward_id, v_clip.campaign_id, v_clip.participation_id, v_clip.id, v_clip.creator_id, v_ledger_id,
      v_clip.valid_views, v_campaign.payout_per_1k_views, v_amount, v_capped, 'locked',
      v_campaign.title, v_clip.platform, auth.uid(), now()
    );
  exception when unique_violation then
    -- The campaign lock already serialised this clip; if the schema-level
    -- idempotency fires anyway the correct answer is the reward that exists
    -- (9.7 step 13), never a second one. The sub-transaction has rolled back
    -- the ledger row, so returning from here leaves nothing partial.
    select * into v_existing from public.clip_rewards where clip_id = p_clip_id;
    if found then
      return jsonb_build_object(
        'ok', true,
        'already_approved', true,
        'status', 'approved',
        'locked', true,
        'clip_rewards_id', v_existing.id,
        'ledger_entry_id', v_existing.ledger_entry_id,
        'amount', v_existing.reward_amount,
        'valid_views', v_existing.valid_views,
        'capped', v_existing.capped,
        'credited_at', v_existing.credited_at);
    end if;
    raise;
  end;

  -- The clip flips to approved with its claim cleared (clips_claim_cleared_check
  -- forbids a reviewer surviving a terminal decision) and its review stamped.
  -- valid_views, checklist_outcome and checklist are deliberately untouched:
  -- they are the evidence this decision was made on.
  update public.clips
  set status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      reviewer_id = null,
      updated_at = now()
  where id = p_clip_id;

  -- The trail row: the approval, the count it paid on, the amount it paid and
  -- the eight checks it was made against. valid_views_before stays null - no
  -- view count changes here (set_views rows carry that), so a before -> after
  -- arrow would claim an edit that did not happen.
  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action,
    valid_views_after, reward_amount, verification
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'approve',
    v_clip.valid_views, v_amount, p_verification
  );

  -- One audit row, with everything needed to re-derive the money from the
  -- record: views, rate, gross, cap, amount, the ledger id, the budget on both
  -- sides of it and the checks it was approved on.
  perform public.admin_audit(
    'admin.clip.approve',
    'clips',
    p_clip_id,
    jsonb_build_object(
      'clip_id', p_clip_id,
      'campaign_id', v_clip.campaign_id,
      'creator_id', v_clip.creator_id,
      'valid_views', v_clip.valid_views,
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'gross', v_gross,
      'cap_applied', v_capped,
      'min_reward_threshold', v_campaign.min_reward_threshold,
      'amount', v_amount,
      'ledger_entry_id', v_ledger_id,
      'clip_rewards_id', v_reward_id,
      'budget_total', v_campaign.budget_total,
      'budget_before', v_committed,
      'budget_after', round(v_committed + v_amount, 2),
      'verification', p_verification,
      'reviewer_id', v_clip.reviewer_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'already_approved', false,
    'status', 'approved',
    'locked', true,
    'clip_rewards_id', v_reward_id,
    'ledger_entry_id', v_ledger_id,
    'amount', v_amount,
    'valid_views', v_clip.valid_views,
    'payout_per_1k_views', v_campaign.payout_per_1k_views,
    'gross', v_gross,
    'capped', v_capped,
    'budget_total', v_campaign.budget_total,
    'budget_committed', round(v_committed + v_amount, 2),
    'budget_remaining', round(v_remaining - v_amount, 2),
    'credited_at', now());
end;
$$;

comment on function public.admin_clip_approve_clip(uuid, text, jsonb, jsonb, boolean) is
  'Approves one clip and creates the money for it: computes amount from views and rate, applies cap and threshold, consumes campaign budget, writes one ledger row, one reward row (locked), the clip update, one approve trail row with the eight-point verification, and one audit row. PIN-gated, idempotent (already_approved), concurrency-safe (campaign lock then creator advisory lock), auditable, refund-proof. p_dry_run previews the same figures without locking or writing and never raises on a business condition. The only path that can create a clipping reward.';

revoke all on function public.admin_clip_approve_clip(uuid, text, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.admin_clip_approve_clip(uuid, text, jsonb, jsonb, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. admin_clip_list_clips: the budget figures the fifth summary tile needs
-- ----------------------------------------------------------------------------
-- Identical signature, identical filters, identical ordering and an identical
-- {ok, data, count, stats} envelope - only v_stats gains budget_total and
-- budget_committed over the campaign scope, so the queue can show "Locked this
-- campaign: ₹X of ₹Y" when a campaign filter is on and "Locked across
-- campaigns" when it is not (deviation 9). Committed is recomputed from
-- clip_rewards rather than read from the maintained column, so the tile can
-- never disagree with the money: the same recompute the approve function
-- performs under its campaign lock. Counts are untouched.

create or replace function public.admin_clip_list_clips(
  p_campaign_id       uuid    default null,
  p_status            text    default null,
  p_platform          text    default null,
  p_checklist_outcome text    default null,
  p_claimed           text    default null,
  p_search            text    default null,
  p_limit             integer default null,
  p_offset            integer default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit            integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset           integer := greatest(coalesce(p_offset, 0), 0);
  v_search           text    := btrim(coalesce(p_search, ''));
  v_pattern          text;
  v_rows             jsonb;
  v_stats            jsonb;
  v_budget_total     numeric(12,2);
  v_budget_committed numeric(12,2);
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null
     and p_status not in ('pending','under_review','deferred','approved','rejected','lapsed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  if p_platform is not null and p_platform not in ('instagram','youtube','tiktok') then
    raise exception 'invalid_platform' using errcode = '22023';
  end if;

  if p_checklist_outcome is not null
     and p_checklist_outcome not in ('not_reviewed','failed','passed','partial') then
    raise exception 'invalid_checklist_outcome' using errcode = '22023';
  end if;

  if p_claimed is not null and p_claimed not in ('me','claimed','unclaimed') then
    raise exception 'invalid_claimed_filter' using errcode = '22023';
  end if;

  if char_length(v_search) > 200 then
    raise exception 'search_too_long' using errcode = '22023';
  end if;

  if v_search <> '' then
    v_pattern := '%'
      || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_')
      || '%';
  end if;

  -- Summary tiles are counted over the campaign scope only - status and
  -- platform filters must not shrink them, because a tile that echoes the
  -- filter is not a summary.
  select jsonb_build_object(
           'pending',   count(*) filter (where c.status = 'pending'),
           'in_review', count(*) filter (where c.status = 'pending'
                                            and c.reviewer_id is not null),
           'approved',  count(*) filter (where c.status = 'approved'),
           'rejected',  count(*) filter (where c.status = 'rejected')
         )
    into v_stats
  from public.clips c
  where p_campaign_id is null or c.campaign_id = p_campaign_id;

  -- Budget over the SAME scope as those counts: one campaign's budget when a
  -- campaign is selected, every campaign's budget otherwise.
  select
    coalesce(sum(camp.budget_total), 0),
    coalesce((
      select sum(rw.reward_amount)
      from public.clip_rewards rw
      where p_campaign_id is null or rw.campaign_id = p_campaign_id
    ), 0)
  into v_budget_total, v_budget_committed
  from public.clip_campaigns camp
  where p_campaign_id is null or camp.id = p_campaign_id;

  v_stats := v_stats || jsonb_build_object(
    'budget_total', round(v_budget_total, 2),
    'budget_committed', round(v_budget_committed, 2)
  );

  select coalesce(jsonb_agg(row_to_json(rv)), '[]'::jsonb)
    into v_rows
  from (
    select
      c.id,
      c.campaign_id,
      camp.title as campaign_title,
      c.participation_id,
      c.creator_id,
      cr.username as creator_username,
      cr.name     as creator_name,
      c.platform,
      c.url,
      c.canonical_url,
      c.status,
      c.valid_views,
      rw.reward_amount,
      c.clip_code_snapshot,
      c.submitted_at,
      c.reviewer_id,
      rev.username as reviewer_username,
      rev.name     as reviewer_name,
      c.review_started_at,
      c.reviewed_by,
      c.reviewed_at,
      c.rejection_reason,
      c.checklist,
      c.checklist_outcome,
      c.created_at,
      c.updated_at
    from public.clips c
    join public.clip_campaigns camp on camp.id = c.campaign_id
    join public.profiles cr on cr.id = c.creator_id
    left join public.profiles rev on rev.id = c.reviewer_id
    left join public.clip_rewards rw on rw.clip_id = c.id
    where (p_campaign_id is null or c.campaign_id = p_campaign_id)
      and (p_status is null or c.status = p_status)
      and (p_platform is null or c.platform = p_platform)
      and (p_checklist_outcome is null or c.checklist_outcome = p_checklist_outcome)
      and (p_claimed is null
           or (p_claimed = 'me'       and c.reviewer_id = auth.uid())
           or (p_claimed = 'claimed'  and c.reviewer_id is not null)
           or (p_claimed = 'unclaimed' and c.reviewer_id is null))
      and (v_pattern is null
           or c.url          ilike v_pattern escape '\'
           or c.canonical_url ilike v_pattern escape '\'
           or camp.title      ilike v_pattern escape '\'
           or coalesce(cr.name, '')     ilike v_pattern escape '\'
           or coalesce(cr.username, '') ilike v_pattern escape '\')
    order by
      (case when c.status = 'pending' then 0 else 1 end),
      c.submitted_at asc,
      c.id asc
    limit v_limit
    offset v_offset
  ) rv;

  return jsonb_build_object(
    'ok', true,
    'data', v_rows,
    'count', jsonb_array_length(v_rows),
    'stats', v_stats
  );
end;
$$;

comment on function public.admin_clip_list_clips(uuid, text, text, text, text, text, integer, integer) is
  'Admin review queue over submitted clips. Filters by campaign, status, platform, checklist outcome, claim and free-text search; pending clips sort first, oldest first. Returns {ok, data, count, stats} where stats counts the campaign scope for the summary tiles and carries budget_total / budget_committed recomputed from clip_rewards for the locked-this-campaign tile. Never writes money.';

-- ----------------------------------------------------------------------------
-- 6. creator_transactions: clip reward rows in the creator's ledger
-- ----------------------------------------------------------------------------
-- Return shape changes (reward_views, reward_status), so DROP + CREATE - an
-- OUT parameter list cannot be altered by REPLACE. item_title for a clipping
-- credit is built from the campaign title SNAPSHOTTED onto the reward at
-- approval, so a later campaign rename never rewrites history.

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
  reward_views bigint,
  reward_status text,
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
    case
      when l.type = 'clip_reward'
        then 'Campaign reward — ' || coalesce(rw.campaign_title, 'campaign')
      else coalesce(pr.title, se.title)
    end as item_title,
    -- Only populated on a clip_reward row: the views it was priced on and
    -- whether the money is still locked. Null everywhere else, so the client
    -- can branch on type rather than guess.
    case when l.type = 'clip_reward' then rw.valid_views end as reward_views,
    case when l.type = 'clip_reward' then rw.status end as reward_status,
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
  left join public.clip_rewards rw
    on l.reference_type = 'clip_reward' and rw.id = l.reference_id
  where l.creator_id = p_creator
  order by l.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.creator_transactions(uuid, integer, integer) from public, anon;
grant execute on function public.creator_transactions(uuid, integer, integer) to authenticated;

-- ----------------------------------------------------------------------------
-- 7. admin__transactions_base: clip_reward as a filterable type with a title
-- ----------------------------------------------------------------------------
-- The shared predicate every admin ledger surface runs through, so widening
-- it here is what lets admin_transactions and admin_transactions_totals
-- (same predicate, no drift) accept a clip_reward filter and title its rows in
-- one step. OUT columns are unchanged, so REPLACE is enough.

create or replace function public.admin__transactions_base(
  p_type text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_creator uuid default null,
  p_search text default null
)
returns table (
  id uuid,
  type text,
  amount numeric(12,2),
  reference_type text,
  reference_id uuid,
  balance_before numeric(12,2),
  balance_after numeric(12,2),
  created_at timestamptz,
  creator_id uuid,
  creator_username text,
  creator_name text,
  item_title text,
  manual_reference text
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_type is not null and p_type not in ('all', 'sale', 'withdrawal', 'withdrawal_reversal', 'adjustment', 'clip_reward') then
    raise exception 'Invalid type filter.' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'Invalid date range.' using errcode = '22023';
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
    l.creator_id,
    cp.username as creator_username,
    cp.name as creator_name,
    case
      when l.type = 'clip_reward'
        then 'Campaign reward — ' || coalesce(rw.campaign_title, 'campaign')
      else coalesce(pr.title, se.title)
    end as item_title,
    w.reference_id as manual_reference
  from public.ledger_entries l
  join public.profiles cp on cp.id = l.creator_id
  left join public.orders o
    on l.reference_type = 'order' and o.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.bookings b
    on l.reference_type = 'booking' and b.id = l.reference_id and l.type in ('sale', 'adjustment')
  left join public.products pr on pr.id = o.product_id
  left join public.sessions se on se.id = b.session_id
  left join public.withdrawals w
    on l.reference_type = 'withdrawal' and w.id = l.reference_id
  left join public.clip_rewards rw
    on l.reference_type = 'clip_reward' and rw.id = l.reference_id
  where (p_creator is null or l.creator_id = p_creator)
    and (p_type = 'all' or p_type is null or l.type = p_type)
    and (p_from is null or l.created_at >= p_from)
    and (p_to is null or l.created_at <= p_to)
    and (
      v_search = ''
      or l.id::text ilike '%' || v_search || '%'
      or l.reference_id::text ilike '%' || v_search || '%'
      or cp.username ilike '%' || v_search || '%'
      or cp.name ilike '%' || v_search || '%'
      or cp.email ilike '%' || v_search || '%'
      or w.reference_id ilike '%' || v_search || '%'
      or rw.campaign_title ilike '%' || v_search || '%'
    );
end;
$$;

revoke all on function public.admin__transactions_base(text, timestamptz, timestamptz, uuid, text) from public, anon;
grant execute on function public.admin__transactions_base(text, timestamptz, timestamptz, uuid, text) to authenticated;

comment on function public.admin__transactions_base(text, timestamptz, timestamptz, uuid, text) is
  'Shared admin ledger predicate (no drift between admin_transactions and its totals). p_type in (all|sale|withdrawal|withdrawal_reversal|adjustment|clip_reward); item_title falls back from order/booking product or session title to the snapping campaign title on a clip_reward row; manual_reference is the withdrawal UTR.';

-- ----------------------------------------------------------------------------
-- 8. admin_balances: locked_clips per creator
-- ----------------------------------------------------------------------------
-- Return shape changes, so DROP + CREATE. locked_clips is DISPLAY ONLY: the
-- money is already inside current_balance from the moment the reward was
-- credited (the ledger row exists at approval), so it is subtracted from
-- nothing - it is the "of which still locked" figure that Phase 8 will unwind.

drop function if exists public.admin_balances(text, text, integer, integer);

create function public.admin_balances(
  p_search text default null,
  p_sort text default 'balance',
  p_page integer default 0,
  p_limit integer default 20
)
returns table (
  creator_id uuid,
  creator_username text,
  creator_name text,
  creator_email text,
  current_balance numeric(12,2),
  pending_debits numeric(12,2),
  locked_clips numeric(12,2),
  last_activity timestamptz,
  invariant_ok boolean,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_page integer := greatest(coalesce(p_page, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_sort is null or p_sort not in ('balance', 'pending', 'name') then
    raise exception 'Invalid sort.' using errcode = '22023';
  end if;

  return query
  select
    p.id,
    p.username,
    p.name,
    p.email,
    coalesce(lg.bal, 0)::numeric(12,2) as current_balance,
    coalesce(wg.pending, 0)::numeric(12,2) as pending_debits,
    coalesce(cl.locked, 0)::numeric(12,2) as locked_clips,
    lg.last_at as last_activity,
    coalesce(lg.inv, true) as invariant_ok,
    count(*) over () as total_count
  from public.profiles p
  left join (
    select
      l.creator_id,
      round(sum(l.amount), 2) as bal,
      max(l.created_at) as last_at,
      bool_and(l.balance_after = round(l.balance_before + l.amount, 2)) as inv
    from public.ledger_entries l
    group by l.creator_id
  ) lg on lg.creator_id = p.id
  left join (
    select w.creator_id, round(sum(w.amount), 2) as pending
    from public.withdrawals w
    where w.status in ('pending', 'approved')
    group by w.creator_id
  ) wg on wg.creator_id = p.id
  left join (
    select rw.creator_id, round(sum(rw.reward_amount), 2) as locked
    from public.clip_rewards rw
    where rw.status = 'locked'
    group by rw.creator_id
  ) cl on cl.creator_id = p.id
  where (lg.creator_id is not null or wg.creator_id is not null)
    and (
      v_search = ''
      or p.username ilike '%' || v_search || '%'
      or p.name ilike '%' || v_search || '%'
      or p.email ilike '%' || v_search || '%'
      or p.id::text ilike '%' || v_search || '%'
    )
  order by
    case when p_sort = 'balance' then coalesce(lg.bal, 0) end desc nulls last,
    case when p_sort = 'pending' then coalesce(wg.pending, 0) end desc nulls last,
    case when p_sort = 'name' then lower(coalesce(p.name, '')) end asc nulls last,
    lower(coalesce(p.username, '')) asc,
    p.id asc
  limit v_limit offset v_limit * v_page;
end;
$$;

revoke all on function public.admin_balances(text, text, integer, integer) from public, anon;
grant execute on function public.admin_balances(text, text, integer, integer) to authenticated;

comment on function public.admin_balances(text, text, integer, integer) is
  'Admin-only creator balance sheet (architecture §18.6). Lists every creator with ledger activity or an in-flight (pending/approved) withdrawal hold. current_balance = sum(ledger.amount) rounded to 2dp; pending_debits = in-flight withdrawal holds (display only, never subtracted); locked_clips = sum of clip_rewards still locked for that creator (already inside current_balance from credit time, displayed as the of-which-locked figure Phase 8 unwinds); last_activity = newest ledger entry; invariant_ok = every entry satisfies balance_after = round(balance_before + amount, 2). p_sort in (balance|pending|name); p_search matches username/name/email/id. total_count envelope.';

-- ----------------------------------------------------------------------------
-- 9. admin_creator: the same locked figure on the creator detail page
-- ----------------------------------------------------------------------------

create or replace function public.admin_creator(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_balance jsonb;
  v_locked_clips numeric(12,2);
  v_orders_count bigint;
  v_gtv numeric(12,2);
  v_products_count bigint;
  v_sessions_count bigint;
  v_bookings_count bigint;
  v_withdrawals_count bigint;
  v_pending_withdrawals_count bigint;
  v_storefront jsonb;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_id;
  if not found then
    raise exception 'creator_not_found' using errcode = '22023';
  end if;

  -- Reuse the existing creator balance summary (single source of truth;
  -- its own guard admits is_admin() for the definer caller).
  v_balance := public.creator_balance_summary(p_id);

  -- Of which still locked: already inside the balance above from credit time.
  select coalesce(sum(rw.reward_amount), 0)
    into v_locked_clips
    from public.clip_rewards rw
    where rw.creator_id = p_id
      and rw.status = 'locked';

  select count(*) into v_orders_count
    from public.orders o where o.seller_creator_id = p_id;

  select
    coalesce((select sum(o.gross_amount) from public.orders o
              where o.seller_creator_id = p_id and o.status = 'paid'), 0)
    +
    coalesce((select sum(b.gross_amount) from public.bookings b
              where b.seller_creator_id = p_id and b.status = 'confirmed'), 0)
  into v_gtv;

  select count(*) into v_products_count
    from public.products pr where pr.creator_id = p_id;

  select count(*) into v_sessions_count
    from public.sessions s where s.creator_id = p_id;

  select count(*) into v_bookings_count
    from public.bookings b where b.seller_creator_id = p_id;

  select count(*) into v_withdrawals_count
    from public.withdrawals w where w.creator_id = p_id;

  select count(*) into v_pending_withdrawals_count
    from public.withdrawals w where w.creator_id = p_id and w.status = 'pending';

  select jsonb_build_object(
    'is_published', s.is_published,
    'published_at', s.published_at,
    'updated_at', s.updated_at,
    'config', coalesce(s.config, '{}'::jsonb)
  ) into v_storefront
    from public.creator_storefront s where s.creator_id = p_id;
  v_storefront := coalesce(v_storefront, jsonb_build_object('is_published', false));

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'email', v_profile.email,
      'name', v_profile.name,
      'username', v_profile.username,
      'avatar_url', v_profile.avatar_url,
      'bio', v_profile.bio,
      'social_links', coalesce(v_profile.social_links, '{}'::jsonb),
      'role', v_profile.role,
      'is_suspended', v_profile.is_suspended,
      'storefront_visible', v_profile.storefront_visible,
      'created_at', v_profile.created_at,
      'updated_at', v_profile.updated_at
    ),
    'balance', v_balance,
    'locked_clips', round(coalesce(v_locked_clips, 0), 2),
    'counts', jsonb_build_object(
      'orders_count', v_orders_count,
      'gtv', round(coalesce(v_gtv, 0), 2),
      'products_count', v_products_count,
      'sessions_count', v_sessions_count,
      'bookings_count', v_bookings_count,
      'withdrawals_count', v_withdrawals_count,
      'pending_withdrawals_count', v_pending_withdrawals_count
    ),
    'storefront', v_storefront
  );
end;
$$;

revoke all on function public.admin_creator(uuid) from public, anon;
grant execute on function public.admin_creator(uuid) to authenticated;

comment on function public.admin_creator(uuid) is
  'Admin-only creator detail: safe profile columns, ledger-derived balance (creator_balance_summary), locked_clips (clip rewards still locked - already inside the balance, shown as the of-which-locked figure), lifecycle counts, Phase 3 scoped GTV and storefront summary. Raises creator_not_found (22023) for missing profiles.';

-- ----------------------------------------------------------------------------
-- 10. clip_my_clips / clip_clip_history: the snapshot rate and the lock state
-- ----------------------------------------------------------------------------
-- Both return jsonb, so new keys need no DROP - the campaign rate fields
-- already on the row are the live PREVIEW inputs, while reward_rate is the
-- rate this money was actually priced at and reward_status is the lock state
-- the badge and the unlock line render. Until Phase 7 writes a reward row both
-- stay null and the UI keeps showing "pending review".

create or replace function public.clip_my_clips(
  p_campaign_id uuid default null,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
  v_clips jsonb;
begin
  if v_creator is null
     or not exists (
       select 1 from public.profiles
       where id = v_creator
         and role = 'creator'
         and is_suspended = false
     ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status <> ''
     and p_status not in ('pending','under_review','deferred','approved','rejected','lapsed') then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.submitted_at desc, t.id desc), '[]'::jsonb)
  into v_clips
  from (
    select
      c.id,
      c.participation_id,
      c.campaign_id,
      camp.title as campaign_title,
      c.platform,
      c.url,
      c.canonical_url,
      c.status,
      c.valid_views,
      c.clip_code_snapshot,
      c.submitted_at,
      c.rejection_reason,
      c.lapse_reason,
      c.reviewer_id,
      c.review_started_at,
      c.reviewed_by,
      c.reviewed_at,
      -- The reviewer's identity is not exposed; only the fact that a claim is
      -- open, which is what the lock badge renders.
      (c.reviewer_id is not null) as is_claimed,
      -- Campaign rate fields travel with the row so the client can render the
      -- documented preview without inventing a rate. They are read-only inputs
      -- to a display calculation and never a persisted reward.
      camp.payout_per_1k_views,
      camp.max_reward_per_submission,
      camp.min_reward_threshold,
      -- Phase 7: null until the clip is approved. reward_rate is the rate the
      -- credit was priced at (the snapshot, not today's campaign rate) and
      -- reward_status is 'locked' until Phase 8 unlocks it.
      r.reward_amount,
      r.capped as reward_capped,
      r.payout_per_1k_views as reward_rate,
      r.status as reward_status
    from public.clips c
    join public.clip_campaigns camp on camp.id = c.campaign_id
    left join public.clip_rewards r on r.clip_id = c.id
    where c.creator_id = v_creator
      and (p_campaign_id is null or c.campaign_id = p_campaign_id)
      and (p_status is null or p_status = '' or c.status = p_status)
  ) t;

  return jsonb_build_object('ok', true, 'clips', v_clips);
end;
$$;

comment on function public.clip_my_clips(uuid, text) is
  'Creator read of their own clips, newest first, with the campaign rate fields for the documented preview and, once Phase 7 has approved one, the reward amount, the rate it was priced at, whether it is capped and whether it is locked. Never returns another creator''s clip.';

create or replace function public.clip_clip_history(p_clip_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
  v_clip jsonb;
  v_reviews jsonb;
begin
  if v_creator is null
     or not exists (
       select 1 from public.profiles
       where id = v_creator
         and role = 'creator'
         and is_suspended = false
     ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_clip_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  -- The clip projection carries its reward beside it (always present, null
  -- until approved) so the history header can render the credited amount and
  -- its lock state without a second round trip. Another creator's clip id
  -- still answers clip_not_found.
  select to_jsonb(c) || coalesce((
    select jsonb_build_object(
      'reward_amount', rw.reward_amount,
      'reward_capped', rw.capped,
      'reward_rate', rw.payout_per_1k_views,
      'reward_status', rw.status
    )
    from public.clip_rewards rw
    where rw.clip_id = c.id
  ), jsonb_build_object(
    'reward_amount', null,
    'reward_capped', null,
    'reward_rate', null,
    'reward_status', null
  )) into v_clip
  from public.clips c
  where c.id = p_clip_id
    and c.creator_id = v_creator;

  if v_clip is null then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  select coalesce(jsonb_agg(row_to_json(rv) order by rv.created_at asc, rv.id asc), '[]'::jsonb)
  into v_reviews
  from (
    select
      rv.id,
      rv.action,
      rv.admin_id,
      prof.username as admin_username,
      rv.valid_views_before,
      rv.valid_views_after,
      rv.reward_amount,
      rv.rejection_reason,
      rv.note,
      rv.created_at
    from public.clip_reviews rv
    left join public.profiles prof on prof.id = rv.admin_id
    where rv.clip_id = p_clip_id
  ) rv;

  return jsonb_build_object('ok', true, 'clip', v_clip, 'reviews', v_reviews);
end;
$$;

comment on function public.clip_clip_history(uuid) is
  'Creator read of one of their own clips, its reward (amount, snapshot rate, cap, lock state - null until approved) and its clip_reviews trail, oldest first. Answers clip_not_found for another creator''s clip id so existence is not leaked.';

commit;
