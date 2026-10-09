-- =============================================================================
-- PHASE 8 - STOP CAMPAIGN, CAMPAIGN CLOSE & THE UNLOCK MODEL
-- =============================================================================
-- RESULT
--   Two write paths make clipping money available, four read helpers publish
--   the figures:
--
--   clip_stop_campaign        - a creator stops their own participation; only
--                               their own locked rewards in only that campaign
--                               unlock.
--   admin_clip_close_campaign - an admin closes the campaign; everything still
--                               in review lapses, every active participation
--                               completes and every remaining locked reward
--                               unlocks in one set-based statement.
--
--   Unlocking flips clip_rewards.status to 'unlocked' and stamps unlocked_at.
--   It writes NO ledger row, ever, so the ledger keeps its append-only shape
--   and the available balance simply subtracts less:
--
--     current_ledger_balance(c) - creator_clipped_locked_total(c)
--       = creator_spendable_balance(c).available     (floored at 0.00)
--
--   creator_clipped_summary derives every number from clip_rewards at read
--   time - there is no cached balance that can go stale.
--
--   Five existing RPCs are recreated with one change each: a campaign-closed
--   gate, plus a campaign-first lock order where the original took no
--   campaign lock. A closed campaign is read-only everywhere, so after close
--   admin_clip_update_campaign, admin_clip_rotate_code,
--   admin_clip_remove_participant, admin_clip_set_views and
--   admin_clip_approve_clip all answer campaign_closed (claim / release /
--   defer / reject find their targets terminal and are deliberately not
--   recreated). The two admin reads gain the close fields:
--   admin_clip_get_campaign with close_preview + per-participant money,
--   admin_clip_get_clip with campaign_status.
--
-- LOCK ORDER - campaign -> participation -> clip -> creator advisory, always.
--   Close: campaign -> participants -> clips. Stop: campaign -> participation.
--   Approve already takes campaign -> clip -> creator. Every path acquires the
--   campaign row first, so stop, close and approve can never deadlock against
--   each other. Phase 10's stop step 2 locks the participation first; that is
--   inverted here for exactly this reason (deviation 1).
--
-- DEVIATIONS FROM docs/clippingphase.md 10 / docs/clippingfeature.md 5, 12, 14
-- (the full 14-item register lives in docs/clipping-phase8-report.md; these
-- are the ones this file implements):
--
--   1. STOP CHECKS THE CAMPAIGN BEFORE THE PARTICIPATION STATUS. The phase
--      orders active -> already_stopped ahead of closed -> already_closed,
--      but close moves every active participation to completed, which would
--      make its own step 5 unreachable after a close and report "already
--      stopped" for money close already released. Order here: creator guard ->
--      plain read -> lock campaign -> lock participation -> ownership ->
--      already_closed -> already_stopped -> reason -> flip.
--   2. NO AUDIT ROW FOR STOP. admin_audit_log is an admin tool and stop is a
--      creator action on their own money (phase 10 section 7 trailing
--      paragraph; feature 12.3 agrees): stopped_at / stop_reason and each
--      reward's unlocked_at are the record.
--   3. IDEMPOTENCY ENVELOPES ANSWER ok:true, unchanged:true so the UI shows no
--      second toast: already_stopped carries the current status,
--      already_closed carries closed_at (the dialog can name the date).
--   4. AUDIT ACTION campaign.clip.close ON ENTITY clip_campaign (feature 12.3
--      and this codebase's campaign.* family) instead of the phase's
--      admin.clip.close_campaign; details are a superset of the phase keys.
--   5. POST-CLOSE REFUSALS RETURN {ok:false, error:'campaign_closed'} AS jsonb
--      - the shape publish and pause already use - instead of the phase's
--      invalid_status. A draft close still answers invalid_status (the admin
--      client remaps it to close_not_allowed: "This campaign was never
--      published - nothing to close.").
--   6. CLOSE ALSO LAPSES pending/under_review/deferred clips (one clip_reviews
--      'lapse' row each, claim cleared) AND completes every active
--      participation - feature 5:272/:304-354; the phase's section 7 list
--      omits both and would leave clips in a review queue whose campaign no
--      longer accepts them.
--   7. NEW COLUMN clip_campaigns.closed_by (references profiles), written
--      once alongside closed_at by the close RPC only.
--   8. current_ledger_balance(p_creator_id uuid default auth.uid()) IS CREATED
--      HERE - it never existed anywhere in the repo. Spendable is
--      greatest(ledger - locked, 0), not feature 12.4's total_earned -
--      locked: creator_balance_summary defines total_earned as the sum of
--      type='sale' rows only, so subtracting clip locks from it would go
--      negative. Phase 9 wires this into the withdrawal gate; nothing here
--      changes a single withdrawal rule.
--   9. SUSPENDED CREATORS ARE REFUSED BY ALL FOUR HELPERS (feature 14.1:
--      "cannot read nor write"), where phase 10 section 8 says a suspended
--      creator may still read their summary. The SQL auth group asserts the
--      refusal.
--  10. APPROVE GAINS stopped_before_approval: a participation that stopped
--      before the approval landed gets its reward row created already
--      unlocked (unlock_reason 'stopped_before_approval', unlocked_at now()),
--      so nobody keeps locked money they already released. removed_by_admin
--      stays locked until close. The response's 'locked' booleans become
--      conditional on the reward's real status.
--  11. stop_reason LONGER THAN 500 CHARS -> {error:'validation_error',
--      field:'reason'}, never silently truncated (phase section 7 step 6 says
--      "capped at 500").
--  12. THE FOUR READ HELPERS RETURN jsonb {ok, ...} ENVELOPES; only
--      current_ledger_balance returns plain numeric.

begin;

-- ---------------------------------------------------------------------------
-- 1. closed_by - who closed the campaign. Only admin_clip_close_campaign
--    writes it, once, together with status='closed' and closed_at. Mirrors
--    created_by's FK behaviour so an admin profile cannot be deleted out from
--    under the record of what they did.
-- ---------------------------------------------------------------------------
alter table public.clip_campaigns
  add column if not exists closed_by uuid references public.profiles (id) on delete restrict;

comment on column public.clip_campaigns.closed_by is
  'Admin who closed the campaign (admin_clip_close_campaign). Set once with status=closed and closed_at; never cleared, never re-pointed. Not in any patch allow-list, so no update path can write it.';

-- ---------------------------------------------------------------------------
-- 2. Unlock stamp safety net.
--
--    clip_rewards_guard ('g') fires before this trigger ('u') alphabetically,
--    so the paypage.clip_unlock flag check already passed by the time we run,
--    and clip_rewards_lock_shape_check validates the row after both. The
--    unlocking RPCs set unlocked_at explicitly; this fills the one case where
--    a future writer flips status without remembering the stamp - which the
--    shape constraint would otherwise reject anyway.
-- ---------------------------------------------------------------------------
create or replace function public.clip_rewards_unlock_on_status_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'locked' and new.status = 'unlocked' and new.unlocked_at is null then
    new.unlocked_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists clip_rewards_unlock_on_status_change on public.clip_rewards;
create trigger clip_rewards_unlock_on_status_change
  before update on public.clip_rewards
  for each row
  execute function public.clip_rewards_unlock_on_status_change();

comment on function public.clip_rewards_unlock_on_status_change() is
  'Fills unlocked_at on a locked -> unlocked transition when the unlocking RPC left it null. Fires after clip_rewards_guard (t < u alphabetically) and before clip_rewards_lock_shape_check, which still requires unlock_reason alongside it.';

-- ---------------------------------------------------------------------------
-- 3. current_ledger_balance - the ledger half of the spendable expression
--    (deviation 8: it never existed). Plain numeric by design; the creator
--    helpers wrap themselves in jsonb envelopes, this one is arithmetic.
--
--    Guard rule for all four helpers (feature 14): another creator's id needs
--    is_admin(); your own needs role='creator' and is_suspended=false, unless
--    you are an admin. Suspended creators are refused (deviation 9).
-- ---------------------------------------------------------------------------
create or replace function public.current_ledger_balance(p_creator_id uuid default auth.uid())
returns numeric
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_balance numeric(12,2);
begin
  if p_creator_id is null or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_creator_id = auth.uid() then
    if public.is_admin() is not true and not exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'creator' and is_suspended = false
    ) then
      raise exception 'not_authorized' using errcode = '42501';
    end if;
  elsif public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- The same sum create_withdrawal_reservation computes inline: every ledger
  -- row is a credit or debit that already happened, so no clipping state can
  -- make this figure wrong.
  select coalesce(sum(l.amount), 0)::numeric(12,2)
    into v_balance
    from public.ledger_entries l
   where l.creator_id = p_creator_id;

  return round(v_balance, 2);
end;
$$;

comment on function public.current_ledger_balance(uuid) is
  'Sum of a creator''s ledger_entries amounts (the balance before any clipping subtraction). SECURITY DEFINER, stable, self-or-admin: self requires role=''creator'' and is_suspended=false (or is_admin), another creator requires is_admin. Created in Phase 8 because it never existed; Phase 9 reads it for the withdrawal gate.';

-- ---------------------------------------------------------------------------
-- 4. creator_clipped_locked_total - THE withdrawal subtraction. Derived from
--    clip_rewards every time (never a cached column), index-only via
--    clip_rewards_creator_locked_idx.
-- ---------------------------------------------------------------------------
create or replace function public.creator_clipped_locked_total(p_creator_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_locked numeric(12,2);
begin
  if p_creator_id is null or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_creator_id = auth.uid() then
    if public.is_admin() is not true and not exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'creator' and is_suspended = false
    ) then
      raise exception 'not_authorized' using errcode = '42501';
    end if;
  elsif public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_locked
    from public.clip_rewards r
   where r.creator_id = p_creator_id
     and r.status = 'locked';

  return jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'locked_total', round(v_locked, 2)
  );
end;
$$;

comment on function public.creator_clipped_locked_total(uuid) is
  'Sum of clip_rewards.reward_amount where status=''locked'' for one creator, coalesced to 0.00, wrapped as {ok, creator_id, locked_total}. SECURITY DEFINER, stable, self-or-admin (suspended creators refused). The single source of truth every spendable-balance figure subtracts.';

-- ---------------------------------------------------------------------------
-- 5. creator_spendable_balance - what the UI calls "available to withdraw".
--    ledger - locked, floored at 0.00 (phase 10 section 7: a negative must
--    surface as 0.00 with the breakdown, never as a figure the UI has to
--    special-case). Delegates to the two helpers above so all three figures
--    come from the same arithmetic, and the guard runs once per helper.
-- ---------------------------------------------------------------------------
create or replace function public.creator_spendable_balance(p_creator_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_ledger numeric(12,2);
  v_locked numeric(12,2);
begin
  if p_creator_id is null or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_creator_id = auth.uid() then
    if public.is_admin() is not true and not exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'creator' and is_suspended = false
    ) then
      raise exception 'not_authorized' using errcode = '42501';
    end if;
  elsif public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  v_ledger := public.current_ledger_balance(p_creator_id);
  v_locked := (public.creator_clipped_locked_total(p_creator_id) ->> 'locked_total')::numeric;

  return jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'available', greatest(round(v_ledger - v_locked, 2), 0),
    'ledger_balance', round(v_ledger, 2),
    'locked_clips', round(v_locked, 2)
  );
end;
$$;

comment on function public.creator_spendable_balance(uuid) is
  'What the creator can withdraw right now: greatest(current_ledger_balance - creator_clipped_locked_total, 0) with the breakdown {ok, creator_id, available, ledger_balance, locked_clips}. SECURITY DEFINER, stable, self-or-admin (suspended creators refused). Phase 8 computes it only - it changes no withdrawal rule (Phase 9 wires the gate).';

-- ---------------------------------------------------------------------------
-- 6. creator_clipped_summary - the earnings header, the My-campaigns money
--    columns and the stop dialog's server-sourced locked amount all read this.
--    Superset of the feature 14 shape: the phase's key names and the feature's
--    key names both come back (deviation 12), and campaigns[] carries the
--    per-participation money the stop dialog must never sum client-side.
--    Everything is derived from clip_rewards; nothing is cached.
-- ---------------------------------------------------------------------------
create or replace function public.creator_clipped_summary(p_creator_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_earned          numeric(12,2) := 0;
  v_locked          numeric(12,2) := 0;
  v_unlocked        numeric(12,2) := 0;
  v_campaigns_joined bigint := 0;
  v_active_campaigns bigint := 0;
  v_clips_submitted  bigint := 0;
  v_clips_approved   bigint := 0;
  v_clips_rejected   bigint := 0;
  v_pending_clips    bigint := 0;
  v_spendable        numeric(12,2) := 0;
  v_campaigns        jsonb;
begin
  if p_creator_id is null or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_creator_id = auth.uid() then
    if public.is_admin() is not true and not exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'creator' and is_suspended = false
    ) then
      raise exception 'not_authorized' using errcode = '42501';
    end if;
  elsif public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select
    coalesce(sum(r.reward_amount), 0)::numeric(12,2),
    coalesce(sum(r.reward_amount) filter (where r.status = 'locked'), 0)::numeric(12,2),
    coalesce(sum(r.reward_amount) filter (where r.status = 'unlocked'), 0)::numeric(12,2)
    into v_earned, v_locked, v_unlocked
    from public.clip_rewards r
   where r.creator_id = p_creator_id;

  select
    count(*)::bigint,
    count(*) filter (where p.status = 'active')::bigint
    into v_campaigns_joined, v_active_campaigns
    from public.clip_campaign_participants p
   where p.creator_id = p_creator_id;

  select
    count(*)::bigint,
    count(*) filter (where c.status = 'approved')::bigint,
    count(*) filter (where c.status = 'rejected')::bigint,
    count(*) filter (where c.status in ('pending', 'under_review', 'deferred'))::bigint
    into v_clips_submitted, v_clips_approved, v_clips_rejected, v_pending_clips
    from public.clips c
   where c.creator_id = p_creator_id;

  v_spendable := (public.creator_spendable_balance(p_creator_id) ->> 'available')::numeric;

  select coalesce(jsonb_agg(x order by x.joined_at desc, x.participation_id desc), '[]'::jsonb)
    into v_campaigns
  from (
    select
      p.id            as participation_id,
      p.campaign_id,
      camp.title,
      camp.status     as campaign_status,
      p.status        as participation_status,
      camp.payout_per_1k_views,
      p.joined_at,
      p.stopped_at,
      cl.clip_count,
      cl.pending_clips,
      cl.approved_clips,
      cl.rejected_clips,
      cl.lapsed_clips,
      rw.earned,
      rw.locked,
      rw.unlocked
    from public.clip_campaign_participants p
    join public.clip_campaigns camp on camp.id = p.campaign_id
    left join lateral (
      select
        count(*)::bigint as clip_count,
        count(*) filter (where c.status in ('pending', 'under_review', 'deferred'))::bigint as pending_clips,
        count(*) filter (where c.status = 'approved')::bigint as approved_clips,
        count(*) filter (where c.status = 'rejected')::bigint as rejected_clips,
        count(*) filter (where c.status = 'lapsed')::bigint as lapsed_clips
      from public.clips c
      where c.participation_id = p.id
    ) cl on true
    left join lateral (
      select
        coalesce(sum(r.reward_amount), 0)::numeric(12,2) as earned,
        coalesce(sum(r.reward_amount) filter (where r.status = 'locked'), 0)::numeric(12,2) as locked,
        coalesce(sum(r.reward_amount) filter (where r.status = 'unlocked'), 0)::numeric(12,2) as unlocked
      from public.clip_rewards r
      where r.participation_id = p.id
    ) rw on true
    where p.creator_id = p_creator_id
  ) x;

  return jsonb_build_object(
    'ok', true,
    'creator_id', p_creator_id,
    'campaigns_joined', v_campaigns_joined,
    'active_campaigns', v_active_campaigns,
    'clips_submitted', v_clips_submitted,
    'clips_approved', v_clips_approved,
    'approved_clips', v_clips_approved,
    'clips_rejected', v_clips_rejected,
    'pending_clips', v_pending_clips,
    'earned_total', round(v_earned, 2),
    'total_earned', round(v_earned, 2),
    'locked_total', round(v_locked, 2),
    'unlocked_total', round(v_unlocked, 2),
    'spendable_balance', round(v_spendable, 2),
    'campaigns', v_campaigns
  );
end;
$$;

comment on function public.creator_clipped_summary(uuid) is
  'Clipping earnings payload: totals (campaigns_joined, active_campaigns, clips_submitted, clips_approved/approved_clips, clips_rejected, pending_clips, earned_total/total_earned, locked_total, unlocked_total, spendable_balance) plus campaigns[] with per-participation clip counts by status and earned/locked/unlocked money, newest join first. SECURITY DEFINER, stable, self-or-admin (suspended creators refused). Everything derived from clip_rewards at read time.';

-- ---------------------------------------------------------------------------
-- 7. clip_stop_campaign - the creator's half of the unlock model.
--
--    Self-scoped and creator-only: the unlock statement is filtered on
--    campaign_id AND creator_id, so a crafted participation id can never touch
--    another creator's money, and a participation belonging to someone else
--    answers not_authorized (raised, never not_found) so nothing about other
--    creators' rows leaks. No audit row is written (deviation 2) - this is a
--    creator acting on their own money; stopped_at/stop_reason and the
--    rewards' unlocked_at are the record.
-- ---------------------------------------------------------------------------
create or replace function public.clip_stop_campaign(
  p_participation_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_creator_id    uuid := auth.uid();
  v_campaign_id   uuid;
  v_campaign      public.clip_campaigns%rowtype;
  v_participation public.clip_campaign_participants%rowtype;
  v_reason        text;
  v_unlock_count  bigint := 0;
  v_unlock_amount numeric(12,2) := 0;
  v_spendable     numeric(12,2) := 0;
begin
  -- 1. Creator guard: a suspended creator cannot stop, which is intentional -
  --    the admin must be able to close on their behalf (phase 10 section 7).
  if v_creator_id is null or not exists (
    select 1 from public.profiles
    where id = v_creator_id and role = 'creator' and is_suspended = false
  ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- 11. Length is refused, never truncated (deviation 11). Checked before any
  --     lock so a bad payload costs nothing.
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    return jsonb_build_object(
      'ok', false,
      'error', 'validation_error',
      'field', 'reason',
      'message', 'The stop reason must be 500 characters or fewer.'
    );
  end if;

  -- 2. Plain read for the campaign id: a missing participation answers
  --    clip_not_found without taking any lock at all. The phase locks the
  --    participation first; that order is inverted here (deviation 1) so the
  --    campaign row - which close locks before touching any participation -
  --    is always acquired first and stop/close can never deadlock.
  select campaign_id
    into v_campaign_id
    from public.clip_campaign_participants
   where id = p_participation_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- 3. THE campaign lock. Everything this function reads and writes is read
  --    under it, so a close racing this stop serialises: whichever wins the
  --    row decides, and the loser takes the already_* envelope.
  select *
    into v_campaign
    from public.clip_campaigns
   where id = v_campaign_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- 4. Lock the participation and check ownership on the locked row.
  select *
    into v_participation
    from public.clip_campaign_participants
   where id = p_participation_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  if v_participation.creator_id <> v_creator_id then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- 5. Closed BEFORE the participation status (deviation 1): close moves
  --    active -> completed, so a status-first order would report "already
  --    stopped" for money the close already unlocked. already_closed is
  --    ok:true, unchanged:true (deviation 3) - nothing is wrong, the work was
  --    already done for them.
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'already_closed', true,
      'campaign_id', v_campaign.id,
      'status', 'closed',
      'closed_at', v_campaign.closed_at,
      'unlocked_count', 0,
      'unlocked_amount', 0
    );
  end if;

  -- 6. Idempotent: stopped, removed_by_admin or completed all answer
  --    already_stopped with the current status and unlock nothing twice
  --    (deviation 3: ok:true so the UI shows no second toast).
  if v_participation.status <> 'active' then
    return jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'already_stopped', true,
      'campaign_id', v_campaign.id,
      'status', v_participation.status,
      'participation_status', v_participation.status,
      'unlocked_count', 0,
      'unlocked_amount', 0
    );
  end if;

  -- 7. The flip. stopped_at/stop_reason are Phase 1 columns written for the
  --    first time here; the reason is stored trimmed and null-if-empty.
  update public.clip_campaign_participants
     set status = 'stopped',
         stopped_at = now(),
         stop_reason = v_reason,
         updated_at = now()
   where id = v_participation.id;

  -- 8. Unlock EXACTLY this creator's locked rewards in EXACTLY this campaign.
  --    The count/sum is read first so the response can name what moved; the
  --    flag announces the write to clip_rewards_guard, unlock_reason and
  --    unlocked_at satisfy clip_rewards_lock_shape_check, and a second stop
  --    can never re-run this because step 6 answers first.
  select count(*), coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_unlock_count, v_unlock_amount
    from public.clip_rewards r
   where r.campaign_id = v_campaign.id
     and r.creator_id = v_creator_id
     and r.status = 'locked';

  if v_unlock_count > 0 then
    perform set_config('paypage.clip_unlock', '1', true);

    update public.clip_rewards
       set status = 'unlocked',
           unlock_reason = 'creator_stopped',
           unlocked_at = now()
     where campaign_id = v_campaign.id
       and creator_id = v_creator_id
       and status = 'locked';
  end if;

  -- 9. The figure the confirmation toast and the earnings header show next.
  v_spendable := (public.creator_spendable_balance(v_creator_id) ->> 'available')::numeric;

  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'already_stopped', false,
    'status', 'stopped',
    'participation_status', 'stopped',
    'campaign_id', v_campaign.id,
    'participation_id', v_participation.id,
    'unlocked_count', v_unlock_count,
    'unlocked_amount', round(v_unlock_amount, 2),
    'spendable_balance', round(v_spendable, 2)
  );
end;
$$;

comment on function public.clip_stop_campaign(uuid, text) is
  'Creator stops their own participation: status=stopped with stopped_at and the (optional, <=500 char) reason, then unlocks their own locked rewards in that campaign only (reason creator_stopped) and returns the unlock figures plus the refreshed spendable balance. SECURITY DEFINER, PIN-free, creator-only and self-scoped; ownership mismatch raises not_authorized rather than not_found. Idempotent: already_stopped and already_closed answer ok:true, unchanged:true. Writes no audit row - the participation and reward stamps are the record.';

-- ---------------------------------------------------------------------------
-- 8. admin_clip_close_campaign - the heaviest transactional function in the
--    clipping system. One transaction: lock, close, lapse, complete,
--    unlock, audit, report.
--
--    Order of the phases' section 7 with this file's deviations folded in:
--    guards -> campaign lock -> already_closed -> invalid_status (draft) ->
--    close -> lapse -> complete -> unlock -> counts -> audit -> panel.
--    Everything from the campaign lock on observes the same campaign: a
--    concurrent approve, set_views, rotate or stop waits on the row we hold.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_close_campaign(
  p_campaign_id uuid,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_campaign      public.clip_campaigns%rowtype;
  v_lapsed        bigint := 0;
  v_completed     bigint := 0;
  v_participants  bigint := 0;
  v_stopped       bigint := 0;
  v_approved      bigint := 0;
  v_rejected      bigint := 0;
  v_unlock_count  bigint := 0;
  v_unlock_amount numeric(12,2) := 0;
begin
  -- 1. Admin guard, then PIN guard - both raise 42501 (authorization is the
  --    only thing this function raises on; every business condition returns).
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- 2. THE campaign lock. Counts, lapse, completion, unlock and audit are all
  --    read or written under it, so the panel the dialog previewed and the
  --    figures the audit records cannot drift apart.
  select *
    into v_campaign
    from public.clip_campaigns
   where id = p_campaign_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- 3. Idempotent: a second close unlocks nothing and audits nothing again
  --    (deviation 3 - ok:true so the UI can say "already closed on <date>").
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'already_closed', true,
      'campaign_id', v_campaign.id,
      'status', 'closed',
      'closed_at', v_campaign.closed_at
    );
  end if;

  -- 4. Only published and paused campaigns close; a draft never went live, so
  --    it answers the phase's literal invalid_status (deviation 5 - the admin
  --    client remaps it to close_not_allowed with the "never published" copy).
  if v_campaign.status not in ('published', 'paused') then
    return jsonb_build_object(
      'ok', false,
      'error', 'invalid_status',
      'campaign_id', v_campaign.id,
      'status', v_campaign.status
    );
  end if;

  -- 5. Close it. The lifecycle guard is satisfied by construction: published
  --    campaigns have published_at, closed requires closed_at, and budget
  --    does not move (unspent budget stays unspent - phase 10 section 5).
  update public.clip_campaigns
     set status = 'closed',
         closed_at = now(),
         closed_by = auth.uid()
   where id = v_campaign.id;

  -- 6. Lapse everything still in review (deviation 6, feature 5:304-354):
  --    pending / under_review / deferred are not terminal yet and must not
  --    survive the close. reviewer_id is cleared (clips_claim_cleared_check),
  --    lapse_reason is stamped (clips_lapsed_shape_check) and one
  --    clip_reviews 'lapse' row per clip records the act. The CTE's own count
  --    is the authoritative figure - a pre-count could race a reject landing
  --    on a row this statement has not reached yet.
  with lapsed as (
    update public.clips cl
       set status = 'lapsed',
           lapse_reason = 'campaign_closed',
           reviewer_id = null,
           reviewed_by = auth.uid(),
           reviewed_at = now()
     where cl.campaign_id = v_campaign.id
       and cl.status in ('pending', 'under_review', 'deferred')
    returning cl.id, cl.campaign_id, cl.creator_id
  ), lapsed_trail as (
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action)
    select l.id, l.campaign_id, l.creator_id, auth.uid(), 'lapse'
      from lapsed l
  )
  select count(*) into v_lapsed from lapsed;

  -- 7. Every active participation completes: the campaign is over for them.
  --    Stopped and removed keep their own terminal states, so the
  --    participants table reads back as the full history of the campaign.
  update public.clip_campaign_participants
     set status = 'completed',
         updated_at = now()
   where campaign_id = v_campaign.id
     and status = 'active';
  get diagnostics v_completed = row_count;

  -- 8. Unlock everything still locked, one set-based statement (phase step 6,
  --    feature 5:354): stopped AND removed participants are included
  --    automatically, so nobody keeps locked money they can no longer
  --    release. The flag announces the write to clip_rewards_guard;
  --    unlock_reason/unlocked_at satisfy clip_rewards_lock_shape_check; a
  --    second close cannot reach here (step 3 answers first).
  select count(*), coalesce(sum(r.reward_amount), 0)::numeric(12,2)
    into v_unlock_count, v_unlock_amount
    from public.clip_rewards r
   where r.campaign_id = v_campaign.id
     and r.status = 'locked';

  if v_unlock_count > 0 then
    perform set_config('paypage.clip_unlock', '1', true);

    update public.clip_rewards
       set status = 'unlocked',
           unlock_reason = 'campaign_closed',
           unlocked_at = now()
     where campaign_id = v_campaign.id
       and status = 'locked';
  end if;

  -- 9. Final figures, all read under the campaign lock. The maintained counter
  --    columns (Phase 7) cannot have drifted: every reward insert locks this
  --    same campaign row first, and we have held it throughout.
  select count(*)
    into v_participants
    from public.clip_campaign_participants
   where campaign_id = v_campaign.id;

  select count(*)
    into v_stopped
    from public.clip_campaign_participants
   where campaign_id = v_campaign.id
     and status = 'stopped';

  select count(*)
    into v_approved
    from public.clips
   where campaign_id = v_campaign.id
     and status = 'approved';

  select count(*)
    into v_rejected
    from public.clips
   where campaign_id = v_campaign.id
     and status = 'rejected';

  -- 10. One audit row (deviation 4: campaign.clip.close on clip_campaign, the
  --     codebase's campaign.* family). Details are a superset of the phase's
  --     key list so the audit drawer renders the whole close without a second
  --     query.
  perform public.admin_audit(
    'campaign.clip.close',
    'clip_campaign',
    v_campaign.id,
    jsonb_build_object(
      'campaign_id', v_campaign.id,
      'title', v_campaign.title,
      'from_status', v_campaign.status,
      'participants', v_participants,
      'stopped_participants', v_stopped,
      'completed_participants', v_completed,
      'lapsed_clips', v_lapsed,
      'approved_clips', v_approved,
      'rejected_clips', v_rejected,
      'unlocked_count', v_unlock_count,
      'unlocked_amount', round(v_unlock_amount, 2),
      'reward_totals', v_campaign.reward_totals,
      'views_total', v_campaign.views_total,
      'rewarded_clips_count', v_campaign.rewarded_clips_count,
      'budget_total', v_campaign.budget_total,
      'budget_committed', v_campaign.budget_committed,
      'budget_outstanding', round(v_campaign.budget_total - v_campaign.budget_committed, 2)
    )
  );

  -- 11. The same figures the confirm dialog previewed, now final - plus
  --     lapsed_clips / completed_participants and budget_outstanding, the
  --     superset the result panel renders (feature 14.1's close shape).
  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'status', 'closed',
    'campaign_id', v_campaign.id,
    'lapsed_clips', v_lapsed,
    'participants', v_participants,
    'stopped_participants', v_stopped,
    'completed_participants', v_completed,
    'approved_clips', v_approved,
    'rejected_clips', v_rejected,
    'unlocked_count', v_unlock_count,
    'unlocked_amount', round(v_unlock_amount, 2),
    'reward_totals', v_campaign.reward_totals,
    'views_total', v_campaign.views_total,
    'rewarded_clips_count', v_campaign.rewarded_clips_count,
    'budget_total', v_campaign.budget_total,
    'budget_committed', v_campaign.budget_committed,
    'budget_outstanding', round(v_campaign.budget_total - v_campaign.budget_committed, 2),
    'closed_at', now()
  );
end;
$$;

comment on function public.admin_clip_close_campaign(uuid, text) is
  'PIN-gated close: published/paused -> closed with closed_at and closed_by, in one transaction. Lapses every clip still in review (claim cleared, one clip_reviews lapse row each), completes every active participation, unlocks every remaining locked reward in the campaign in one set-based statement (reason campaign_closed), and appends one campaign.clip.close audit row carrying the full panel figures. Already-closed is idempotent {ok, unchanged, already_closed, closed_at} with no second unlock and no second audit; a draft answers invalid_status. Nothing reopens a closed campaign.';

-- ---------------------------------------------------------------------------
-- 9. admin_clip_update_campaign - Phase 2's body, verbatim, with one gate.
--    The closed check sits AFTER the row lock so a close racing an edit
--    serialises on the same campaign row: whoever wins decides, and the loser
--    sees the committed state (campaign_closed if the close landed first, a
--    normal edit if it has not started). Everything else - allow-list, type
--    guards, conditional PIN gate, rate_locked check, audit shape - is
--    unchanged from 20261006000000_clipping_banner_url_fix.sql.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_update_campaign(
  p_campaign_id uuid,
  p_patch jsonb,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.clip_campaigns%rowtype;
  v_new_title text;
  v_new_banner text;
  v_new_description text;
  v_new_instructions text;
  v_new_drive text;
  v_new_platforms text[];
  v_new_budget numeric;
  v_new_rate numeric;
  v_new_threshold numeric;
  v_new_max_reward numeric;
  v_new_participant_limit integer;
  v_new_max_clips integer;
  v_new_starts timestamptz;
  v_new_ends timestamptz;
  v_changed text[] := array[]::text[];
  v_financial_changed text[] := array[]::text[];
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  if exists (
    select 1
    from jsonb_object_keys(p_patch) k
    where k not in (
      'title', 'banner_url', 'description', 'instructions', 'drive_url',
      'platforms', 'budget_total', 'payout_per_1k_views',
      'min_reward_threshold', 'max_reward_per_submission',
      'participant_limit', 'max_clips_per_creator', 'starts_at', 'ends_at'
    )
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  -- Type guards before any cast, mirroring create: a malformed patch gets the
  -- field's own invalid_* code rather than a raw cast error.
  if p_patch ? 'budget_total' and jsonb_typeof(p_patch -> 'budget_total') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_budget');
  end if;
  if p_patch ? 'payout_per_1k_views' and jsonb_typeof(p_patch -> 'payout_per_1k_views') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_payout_rate');
  end if;
  if p_patch ? 'min_reward_threshold' and jsonb_typeof(p_patch -> 'min_reward_threshold') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_min_reward_threshold');
  end if;
  if p_patch ? 'max_reward_per_submission'
     and jsonb_typeof(p_patch -> 'max_reward_per_submission') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_reward');
  end if;
  if p_patch ? 'participant_limit' and jsonb_typeof(p_patch -> 'participant_limit') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_participant_limit');
  end if;
  if p_patch ? 'max_clips_per_creator' and jsonb_typeof(p_patch -> 'max_clips_per_creator') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_clips');
  end if;
  if (p_patch ? 'starts_at' and jsonb_typeof(p_patch -> 'starts_at') <> 'string')
     or (p_patch ? 'ends_at' and jsonb_typeof(p_patch -> 'ends_at') not in ('string','null')) then
    return jsonb_build_object('ok', false, 'error', 'invalid_schedule');
  end if;

  -- The conditional PIN gate: a patch that names a financial term needs a
  -- valid token even if the value is unchanged, so the decision is made on the
  -- intent to touch money, not on the diff.
  if exists (
    select 1
    from jsonb_object_keys(p_patch) k
    where k in (
      'budget_total', 'payout_per_1k_views', 'min_reward_threshold',
      'max_reward_per_submission', 'participant_limit', 'max_clips_per_creator'
    )
  ) then
    if public.admin_token_valid(p_pin_token) is not true then
      return jsonb_build_object('ok', false, 'error', 'pin_required');
    end if;
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- Phase 8: a closed campaign is read-only everywhere (deviation 5). The
  -- gate runs under the campaign lock, so a close that has committed is seen
  -- and a close that has not started cannot interleave with this edit.
  if v_camp.status = 'closed' then
    return jsonb_build_object('ok', false, 'error', 'campaign_closed');
  end if;

  -- Resolve the post-update value of every field the patch names.
  v_new_title := case when p_patch ? 'title'
    then btrim(p_patch ->> 'title') else v_camp.title end;
  v_new_banner := case when p_patch ? 'banner_url'
    then nullif(btrim(coalesce(p_patch ->> 'banner_url', '')), '') else v_camp.banner_url end;
  v_new_description := case when p_patch ? 'description'
    then p_patch ->> 'description' else v_camp.description end;
  v_new_instructions := case when p_patch ? 'instructions'
    then p_patch ->> 'instructions' else v_camp.instructions end;
  v_new_drive := case when p_patch ? 'drive_url'
    then btrim(p_patch ->> 'drive_url') else v_camp.drive_url end;

  if p_patch ? 'platforms' then
    if p_patch -> 'platforms' is not null
       and jsonb_typeof(p_patch -> 'platforms') <> 'array' then
      return jsonb_build_object('ok', false, 'error', 'invalid_platforms');
    end if;

    select array_agg(s.value order by s.value)
    into v_new_platforms
    from (
      select distinct elem::text as value
      from jsonb_array_elements_text(coalesce(p_patch -> 'platforms', '[]'::jsonb)) as elem
    ) s;
  else
    v_new_platforms := v_camp.platforms;
  end if;

  v_new_budget := case when p_patch ? 'budget_total'
    then (p_patch ->> 'budget_total')::numeric else v_camp.budget_total end;
  v_new_rate := case when p_patch ? 'payout_per_1k_views'
    then (p_patch ->> 'payout_per_1k_views')::numeric else v_camp.payout_per_1k_views end;
  v_new_threshold := case when p_patch ? 'min_reward_threshold'
    then coalesce((p_patch ->> 'min_reward_threshold')::numeric, 0) else v_camp.min_reward_threshold end;
  v_new_max_reward := case when p_patch ? 'max_reward_per_submission'
    then case when p_patch -> 'max_reward_per_submission' is not null
              and jsonb_typeof(p_patch -> 'max_reward_per_submission') <> 'null'
         then (p_patch ->> 'max_reward_per_submission')::numeric
         else null end
    else v_camp.max_reward_per_submission end;
  v_new_participant_limit := case when p_patch ? 'participant_limit'
    then case when p_patch -> 'participant_limit' is not null
              and jsonb_typeof(p_patch -> 'participant_limit') <> 'null'
         then (p_patch ->> 'participant_limit')::integer
         else null end
    else v_camp.participant_limit end;
  v_new_max_clips := case when p_patch ? 'max_clips_per_creator'
    then case when p_patch -> 'max_clips_per_creator' is not null
              and jsonb_typeof(p_patch -> 'max_clips_per_creator') <> 'null'
         then (p_patch ->> 'max_clips_per_creator')::integer
         else null end
    else v_camp.max_clips_per_creator end;
  v_new_starts := case when p_patch ? 'starts_at'
    then coalesce((p_patch ->> 'starts_at')::timestamptz, v_camp.starts_at) else v_camp.starts_at end;
  v_new_ends := case when p_patch ? 'ends_at'
    then case when p_patch -> 'ends_at' is not null
              and jsonb_typeof(p_patch -> 'ends_at') <> 'null'
         then (p_patch ->> 'ends_at')::timestamptz
         else null end
    else v_camp.ends_at end;

  -- Validate only what the patch names, so an unrelated stored value can never
  -- block an edit, and every code is specific enough to hang on a field.
  if p_patch ? 'title' and char_length(v_new_title) not between 3 and 120 then
    return jsonb_build_object('ok', false, 'error', 'invalid_title');
  end if;
  if p_patch ? 'description' and char_length(coalesce(v_new_description, '')) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_description');
  end if;
  if p_patch ? 'instructions' and char_length(coalesce(v_new_instructions, '')) not between 1 and 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_instructions');
  end if;
  if p_patch ? 'drive_url' and v_new_drive !~ '^https://drive\.google\.com/' then
    return jsonb_build_object('ok', false, 'error', 'invalid_drive_url');
  end if;
  if p_patch ? 'banner_url'
     and v_new_banner is not null
     and v_new_banner !~ '^https://[a-z0-9.-]+\.supabase\.co/storage/v1/object/public/clip-banners/' then
    return jsonb_build_object('ok', false, 'error', 'invalid_banner_url');
  end if;
  if p_patch ? 'platforms'
     and (v_new_platforms is null
          or cardinality(v_new_platforms) not between 1 and 3
          or v_new_platforms <@ array['instagram','youtube','tiktok']::text[] is not true) then
    return jsonb_build_object('ok', false, 'error', 'invalid_platforms');
  end if;
  if p_patch ? 'budget_total' and v_new_budget <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_budget');
  end if;
  if p_patch ? 'payout_per_1k_views' and (v_new_rate <= 0 or v_new_rate > 1000) then
    return jsonb_build_object('ok', false, 'error', 'invalid_payout_rate');
  end if;
  if p_patch ? 'min_reward_threshold' and v_new_threshold < 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_min_reward_threshold');
  end if;
  if p_patch ? 'max_reward_per_submission'
     and v_new_max_reward is not null and v_new_max_reward <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_reward');
  end if;
  if p_patch ? 'participant_limit'
     and v_new_participant_limit is not null and v_new_participant_limit <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_participant_limit');
  end if;
  if p_patch ? 'max_clips_per_creator'
     and v_new_max_clips is not null and v_new_max_clips <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_clips');
  end if;
  if (p_patch ? 'ends_at' or p_patch ? 'starts_at')
     and v_new_ends is not null and v_new_ends <= v_new_starts then
    return jsonb_build_object('ok', false, 'error', 'invalid_schedule');
  end if;

  -- The real diff. `rate_locked_at` is immutable once the first credit lands
  -- (Phase 7), so a rate change on a locked campaign is refused here with the
  -- specific code instead of being left to a later trigger to reject the whole
  -- statement.
  if v_new_title is distinct from v_camp.title then v_changed := array_append(v_changed, 'title'); end if;
  if v_new_banner is distinct from v_camp.banner_url then v_changed := array_append(v_changed, 'banner_url'); end if;
  if v_new_description is distinct from v_camp.description then v_changed := array_append(v_changed, 'description'); end if;
  if v_new_instructions is distinct from v_camp.instructions then v_changed := array_append(v_changed, 'instructions'); end if;
  if v_new_drive is distinct from v_camp.drive_url then v_changed := array_append(v_changed, 'drive_url'); end if;
  if v_new_platforms is distinct from v_camp.platforms then v_changed := array_append(v_changed, 'platforms'); end if;
  if v_new_starts is distinct from v_camp.starts_at then v_changed := array_append(v_changed, 'starts_at'); end if;
  if v_new_ends is distinct from v_camp.ends_at then v_changed := array_append(v_changed, 'ends_at'); end if;

  if v_new_budget is distinct from v_camp.budget_total then
    v_changed := array_append(v_changed, 'budget_total');
    v_financial_changed := array_append(v_financial_changed, 'budget_total');
  end if;
  if v_new_rate is distinct from v_camp.payout_per_1k_views then
    if v_camp.rate_locked_at is not null then
      return jsonb_build_object('ok', false, 'error', 'rate_locked');
    end if;
    v_changed := array_append(v_changed, 'payout_per_1k_views');
    v_financial_changed := array_append(v_financial_changed, 'payout_per_1k_views');
  end if;
  if v_new_threshold is distinct from v_camp.min_reward_threshold then
    v_changed := array_append(v_changed, 'min_reward_threshold');
    v_financial_changed := array_append(v_financial_changed, 'min_reward_threshold');
  end if;
  if v_new_max_reward is distinct from v_camp.max_reward_per_submission then
    v_changed := array_append(v_changed, 'max_reward_per_submission');
    v_financial_changed := array_append(v_financial_changed, 'max_reward_per_submission');
  end if;
  if v_new_participant_limit is distinct from v_camp.participant_limit then
    v_changed := array_append(v_changed, 'participant_limit');
    v_financial_changed := array_append(v_financial_changed, 'participant_limit');
  end if;
  if v_new_max_clips is distinct from v_camp.max_clips_per_creator then
    v_changed := array_append(v_changed, 'max_clips_per_creator');
    v_financial_changed := array_append(v_financial_changed, 'max_clips_per_creator');
  end if;

  if cardinality(v_changed) = 0 then
    return jsonb_build_object(
      'ok', true,
      'campaign_id', v_camp.id,
      'status', v_camp.status,
      'changed', false,
      'unchanged', true
    );
  end if;

  update public.clip_campaigns
  set
    title = v_new_title,
    banner_url = v_new_banner,
    description = v_new_description,
    instructions = v_new_instructions,
    drive_url = v_new_drive,
    platforms = v_new_platforms,
    budget_total = v_new_budget,
    payout_per_1k_views = v_new_rate,
    min_reward_threshold = v_new_threshold,
    max_reward_per_submission = v_new_max_reward,
    participant_limit = v_new_participant_limit,
    max_clips_per_creator = v_new_max_clips,
    starts_at = v_new_starts,
    ends_at = v_new_ends
  where id = v_camp.id;

  perform public.admin_audit(
    'campaign.update',
    'clip_campaign',
    v_camp.id,
    jsonb_build_object(
      'fields', to_jsonb(v_changed),
      'financial_fields', to_jsonb(v_financial_changed),
      -- before/after for every financial term, so the audit drawer shows what
      -- the money terms were and what they became without a second lookup.
      'before', jsonb_build_object(
        'budget_total', v_camp.budget_total,
        'payout_per_1k_views', v_camp.payout_per_1k_views,
        'min_reward_threshold', v_camp.min_reward_threshold,
        'max_reward_per_submission', v_camp.max_reward_per_submission,
        'participant_limit', v_camp.participant_limit,
        'max_clips_per_creator', v_camp.max_clips_per_creator
      ),
      'after', jsonb_build_object(
        'budget_total', v_new_budget,
        'payout_per_1k_views', v_new_rate,
        'min_reward_threshold', v_new_threshold,
        'max_reward_per_submission', v_new_max_reward,
        'participant_limit', v_new_participant_limit,
        'max_clips_per_creator', v_new_max_clips
      )
    )
  );

  return jsonb_build_object('ok', true, 'campaign_id', v_camp.id, 'changed', true);
end;
$$;

comment on function public.admin_clip_update_campaign(uuid, jsonb, text) is
  'Partial campaign update with a CONDITIONAL PIN gate: a patch naming any financial term (budget_total, payout_per_1k_views, min_reward_threshold, max_reward_per_submission, participant_limit, max_clips_per_creator) requires a valid admin_token_valid(p_pin_token); a patch confined to the non-financial fields does not. Unknown keys are rejected, so status, published_at, budget_committed, rate_locked_at, created_by, closed_at and closed_by cannot be patched. Locks the row FOR UPDATE, refuses a closed campaign with campaign_closed (Phase 8), validates only the patched fields, applies the diff and writes one campaign.update audit row carrying the changed field names plus before/after for every financial term. An unchanged patch is reported and not re-audited; a rate change on a rate-locked campaign returns rate_locked.';

-- ---------------------------------------------------------------------------
-- 10. admin_clip_rotate_code - Phase 3's body with the Phase 8 lock order:
--     campaign first (close locks it before touching any participation), then
--     the participation, then the closed gate. The code itself, the retry loop
--     and the audit row are unchanged from 20261001000003_clipping_participation.sql.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_rotate_code(
  p_participation_id uuid,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_participation public.clip_campaign_participants%rowtype;
  v_campaign      public.clip_campaigns%rowtype;
  v_campaign_id   uuid;
  v_old_code text;
  v_new_code text;
  v_rotated_at timestamptz;
  v_attempts int := 0;
  v_max_attempts constant int := 20;
  v_inserted boolean := false;
  v_rows int := 0;
begin
  -- Admin guard
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- PIN guard
  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Phase 8: read the campaign id without a lock first (a missing
  -- participation costs nothing), then take THE campaign lock, then the
  -- participation - the same order close and stop use, so this can never
  -- deadlock against them (deviation 1 / lock order note in the header).
  select campaign_id
    into v_campaign_id
    from public.clip_campaign_participants
   where id = p_participation_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'participation_not_found');
  end if;

  select * into v_campaign
    from public.clip_campaigns
   where id = v_campaign_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- A closed campaign is read-only everywhere (deviation 5): rotating the
  -- 6-digit code of a completed participation would break the clip_code
  -- snapshots the record is built on for no benefit.
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', false, 'error', 'campaign_closed',
      'campaign_id', v_campaign.id, 'status', 'closed'
    );
  end if;

  -- Announce the code write to clip_code_immutable_guard. Without this the
  -- trigger refuses every rotation with clip_code_immutable, because rotation
  -- is the one legitimate writer of clip_code. is_local = true keeps the flag
  -- scoped to the current transaction: it cannot leak to a later statement, and
  -- it is only ever read during the guarded update below.
  perform set_config('paypage.clip_code_write', '1', true);

  -- Lock and read participation, now under both locks
  select * into v_participation
  from public.clip_campaign_participants
  where id = p_participation_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'participation_not_found');
  end if;

  v_old_code := v_participation.clip_code;

  -- Generate new unique code
  while v_attempts < v_max_attempts loop
    v_new_code := lpad((floor(random() * 900000) + 100000)::text, 6, '0');
    begin
      update public.clip_campaign_participants
      set clip_code = v_new_code,
          code_rotated_at = now(),
          updated_at = now()
where id = p_participation_id
        and clip_code = v_old_code;
      get diagnostics v_rows = row_count;
      -- Only a row that actually changed counts as success: the row lock above
      -- guarantees the match, and a 0 here would otherwise be a silent lie.
      v_inserted := (v_rows = 1);
    exception when unique_violation then
        -- The new code is already taken in this campaign: try again.
        v_attempts := v_attempts + 1;
        continue;
    end;
    if v_inserted then exit; end if;
    -- The guarded update matched nothing. The row lock above makes that a
    -- logic error rather than a race, but it must still consume an attempt:
    -- looping on it forever would hang the transaction instead of returning the
    -- documented code_generation_failed.
    v_attempts := v_attempts + 1;
  end loop;

  if not v_inserted then
    return jsonb_build_object('ok', false, 'error', 'code_generation_failed');
  end if;

  -- Get rotated_at for response
  select code_rotated_at into v_rotated_at
  from public.clip_campaign_participants
  where id = p_participation_id;

  -- Audit: admin.clip.code_rotate with previous code in details
  perform public.admin_audit(
    'admin.clip.code_rotate',
    'clip_campaign_participants',
    p_participation_id,
    jsonb_build_object('previous_code', v_old_code, 'new_code', v_new_code)
  );

  return jsonb_build_object(
    'ok', true,
    'clip_code', v_new_code,
    'rotated_at', v_rotated_at,
    'unchanged', false
  );
end;
$$;

comment on function public.admin_clip_rotate_code(uuid, text) is
  'Admin rotates a creator''s 6-digit code. PIN-gated. Locks the campaign first, then the participation (Phase 8 lock order) and refuses a closed campaign with campaign_closed. Issues a new code (up to 20 collision retries), sets code_rotated_at, writes one admin.clip.code_rotate audit row with the previous code in details. Existing clips keep their clip_code_snapshot so history is unaffected. Idempotent per call (new code each time).';


-- ---------------------------------------------------------------------------
-- 11. admin_clip_remove_participant - Phase 3's body with the Phase 8 lock
--     order and closed gate. Removal still never touches money (Phase 3):
--     removed rewards stay locked until close unlocks them with everyone
--     else's.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_remove_participant(
  p_participation_id uuid,
  p_reason text,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_participation public.clip_campaign_participants%rowtype;
  v_campaign      public.clip_campaigns%rowtype;
  v_campaign_id   uuid;
begin
  -- Admin guard
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- PIN guard
  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Reason required
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  -- Phase 8: campaign-first lock order (see admin_clip_rotate_code above).
  select campaign_id
    into v_campaign_id
    from public.clip_campaign_participants
   where id = p_participation_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'participation_not_found');
  end if;

  select * into v_campaign
    from public.clip_campaigns
   where id = v_campaign_id
     for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- A closed campaign is read-only everywhere (deviation 5): every
  -- participation is already terminal there, so there is nothing to remove.
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', false, 'error', 'campaign_closed',
      'campaign_id', v_campaign.id, 'status', 'closed'
    );
  end if;

  -- Lock and read participation
  select * into v_participation
  from public.clip_campaign_participants
  where id = p_participation_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'participation_not_found');
  end if;

  -- Idempotent: already removed
  if v_participation.status = 'removed_by_admin' then
    return jsonb_build_object('ok', true, 'unchanged', true);
  end if;

  -- Update status
  update public.clip_campaign_participants
  set status = 'removed_by_admin',
      updated_at = now()
  where id = p_participation_id;

  -- Audit: campaign.remove_participant with reason
  perform public.admin_audit(
    'campaign.remove_participant',
    'clip_campaign_participants',
    p_participation_id,
    jsonb_build_object('reason', btrim(p_reason))
  );

  return jsonb_build_object('ok', true, 'unchanged', false);
end;
$$;

comment on function public.admin_clip_remove_participant(uuid, text, text) is
  'Admin force-removes a participant. PIN-gated. Locks the campaign first, then the participation (Phase 8 lock order) and refuses a closed campaign with campaign_closed. Sets status=removed_by_admin, audits reason. Does NOT void rewards, unlock money, or change budget_committed - a removed creator''s rewards unlock at campaign close. Re-removing returns unchanged:true. The removed creator cannot self-stop; admin close is the only route, which is exactly why close must unlock everyone''s money.';


-- ---------------------------------------------------------------------------
-- 12. admin_clip_set_views - Phase 7's body with the Phase 8 lock order:
--     campaign first, then the clip, then the closed gate. The evidence model
--     (checklist before verified views, mandatory source note, trail + audit
--     rows) is unchanged from 20261006000001_clipping_set_views.sql.
-- ---------------------------------------------------------------------------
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
  v_note  text := btrim(coalesce(p_source_note, ''));
  v_before bigint;
  v_after  bigint;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Phase 8: read the clip's campaign id without a lock (a missing clip
  -- costs nothing), take THE campaign lock, then the clip - the order approve
  -- already uses, so a set-views and an approve of the same clip serialise on
  -- the campaign row instead of racing on the clip.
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

  -- A closed campaign is read-only everywhere (deviation 5): the figures an
  -- approved clip paid on are history once the campaign is closed, even
  -- though the clip row itself stays 'approved'.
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

  -- A rejected clip's history is frozen at the judgement, and a lapsed one is
  -- closed. Only pending and approved are editable; approved stays editable
  -- precisely so a typo can be corrected after the fact (the reward row is
  -- snapshotted and is never recomputed here).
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
  -- "verified" rather than typed. Zero on a non-passing clip is still allowed,
  -- because "I watched it and it has no views" is a real observation.
  if v_clip.checklist_outcome is distinct from 'passed' and p_valid_views > 0 then
    return jsonb_build_object(
      'ok', false, 'error', 'validation_error',
      'field', 'checklist',
      'message', 'Complete the checklist and pass it before recording verified views.'
    );
  end if;

  v_before := v_clip.valid_views;
  v_after  := p_valid_views::bigint;

  update public.clips
  set valid_views = v_after
  where id = p_clip_id;

  -- The trail row. Phase 1 reserved action='set_views' for this and both trail
  -- reads already project the before/after pair, so the drawer's correction
  -- history comes from the same place as every other decision it shows.
  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action,
    valid_views_before, valid_views_after, note
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'set_views',
    v_before, v_after, v_note
  );

  -- Same transaction as the update, so an audit row can never be missing for a
  -- change that landed. reviewer_id is the admin who holds the claim, which is
  -- not necessarily the admin typing the number: the pair is what makes
  -- "who corrected whose figure" reconstructable.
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
      'checklist_outcome', v_clip.checklist_outcome
    )
  );

  -- changed:false still carries an audit row and a trail row: re-entering the
  -- same figure deliberately is an act worth recording, and the flag exists
  -- only so the UI can skip a toast that would say something happened.
  return jsonb_build_object(
    'ok', true,
    'valid_views', v_after,
    'previous_valid_views', v_before,
    'changed', v_before is distinct from v_after
  );
end;
$$;

comment on function public.admin_clip_set_views(uuid, numeric, text, text) is
  'Admin records the valid view count a platform''s own insights screen showed for a pending or approved clip. PIN-gated, last-write-wins, replaced never incremented, mandatory source note. Locks the campaign first, then the clip (Phase 8 lock order) and refuses a closed campaign with campaign_closed. Writes one clip_reviews set_views trail row and one admin.clip.set_views audit row with before/after, and creates no money of any kind. Positive views require checklist_outcome = ''passed''.';

-- ---------------------------------------------------------------------------
-- 13. admin_clip_approve_clip - Phase 7's body with exactly four deltas
--     (deviation 10):
--
--       a. dry-run gate chain answers campaign_closed first, so a drawer on a
--          clip the close lapsed says why approval is impossible rather than
--          invalid_status;
--       b. the write path gains the same campaign_closed gate, placed AFTER
--          the already_approved idempotency (a retry of a pre-close approval
--          still answers with the reward that exists) and BEFORE the status
--          gate (a lapsed clip reports campaign_closed);
--       c. the participation's status is read under the campaign lock - stop
--          takes the same lock first, so it cannot flip underneath us - and a
--          reward for a stopped participation is created already UNLOCKED
--          (unlock_reason 'stopped_before_approval', unlocked_at now()); the
--          guard's flag is not needed because clip_rewards_guard watches
--          update/delete only, and clip_rewards_lock_shape_check is satisfied
--          by the values themselves. removed_by_admin stays locked: removal
--          never touched money (Phase 3) and close unlocks it later;
--       d. the response's 'locked' booleans follow the reward's real status
--          instead of hardcoding true.
--
--     Everything else - verification eight-pack, checklist gate, view gate,
--     amount maths, budget recompute under the lock, creator advisory lock,
--     ledger-first insert order, idempotent exception handler, trail and audit
--     rows - is unchanged from 20261006000002_clipping_approve.sql.
-- ---------------------------------------------------------------------------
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
  v_part_status    text;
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
    -- This stays ahead of the campaign_closed gate: money that already landed
    -- is reported as it is, whatever happened to the campaign since.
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
    -- thing in the dialog as it would on a refused approve. Closed comes
    -- first (Phase 8 delta a): the close lapsed this clip, so campaign_closed
    -- - not invalid_status - is the truth about why approval is dead.
    if v_campaign.status = 'closed' then
      v_blocked := 'campaign_closed';
    elsif v_clip.status <> 'pending' then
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
  -- for the same clip, and it never writes a second row. Phase 8 delta d:
  -- 'locked' reports the reward's real status, so a retry after the creator
  -- stopped does not claim the money is still held.
  select * into v_existing from public.clip_rewards where clip_id = p_clip_id;
  if found then
    return jsonb_build_object(
      'ok', true,
      'already_approved', true,
      'status', 'approved',
      'locked', v_existing.status = 'locked',
      'clip_rewards_id', v_existing.id,
      'ledger_entry_id', v_existing.ledger_entry_id,
      'amount', v_existing.reward_amount,
      'valid_views', v_existing.valid_views,
      'payout_per_1k_views', v_existing.payout_per_1k_views,
      'capped', v_existing.capped,
      'credited_at', v_existing.credited_at);
  end if;

  -- Phase 8 delta b: a closed campaign is read-only. After the idempotency
  -- above (money that landed before the close is still reported as it is) and
  -- before the status gate, so the clip the close lapsed says campaign_closed
  -- rather than invalid_status (deviation 5).
  if v_campaign.status = 'closed' then
    return jsonb_build_object(
      'ok', false,
      'error', 'campaign_closed',
      'campaign_id', v_campaign.id,
      'status', 'closed');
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

  -- Phase 8 delta c: did this creator stop before the approval landed? Read
  -- under the campaign lock - stop locks the same campaign row first - so the
  -- status cannot flip between here and the reward insert. A stopped creator
  -- already released their money, so their reward is created unlocked.
  select pa.status
    into v_part_status
    from public.clip_campaign_participants pa
   where pa.id = v_clip.participation_id;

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

    -- Delta c: locked for everyone except a participation that already
    -- stopped - its unlock_reason/unlocked_at pair satisfies
    -- clip_rewards_lock_shape_check without touching the unlock flag
    -- (clip_rewards_guard watches update/delete, not insert).
    insert into public.clip_rewards (
      id, campaign_id, participation_id, clip_id, creator_id, ledger_entry_id,
      valid_views, payout_per_1k_views, reward_amount, capped, status,
      unlock_reason, unlocked_at,
      campaign_title, platform, created_by, credited_at
    ) values (
      v_reward_id, v_clip.campaign_id, v_clip.participation_id, v_clip.id, v_clip.creator_id, v_ledger_id,
      v_clip.valid_views, v_campaign.payout_per_1k_views, v_amount, v_capped,
      case when v_part_status = 'stopped' then 'unlocked' else 'locked' end,
      case when v_part_status = 'stopped' then 'stopped_before_approval' else null end,
      case when v_part_status = 'stopped' then now() else null end,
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
        'locked', v_existing.status = 'locked',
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
    'locked', v_part_status is distinct from 'stopped',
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
  'Approves one clip and creates the money for it: computes amount from views and rate, applies cap and threshold, consumes campaign budget, writes one ledger row, one reward row, the clip update, one approve trail row with the eight-point verification, and one audit row. PIN-gated, idempotent (already_approved), concurrency-safe (campaign lock then creator advisory lock), auditable, refund-proof. Phase 8: refuses a closed campaign with campaign_closed (dry run reports it as blocked_reason first) and creates the reward already unlocked with reason stopped_before_approval when the creator stopped participation before the approval landed; the response''s locked boolean always follows the reward''s real status. The only path that can create a clipping reward.';

-- ---------------------------------------------------------------------------
-- 14. admin_clip_get_campaign - Phase 3's payload with the Phase 8 additions
--     (deviation 7 / close-preview read): closed_by + closed_by_username, the
--     three maintained counter columns, stopped_participant_count, per-
--     participation earned/locked/unlocked money for the Participants tab,
--     and a top-level close_preview that exists only while the campaign can
--     still be closed - the close dialog reads its consequence list from it
--     instead of trusting client-side sums.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_get_campaign(
  p_campaign_id uuid
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_campaign public.clip_campaigns%rowtype;
  v_participants jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_campaign
  from public.clip_campaigns
  where id = p_campaign_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  select coalesce(jsonb_agg(to_jsonb(pa) order by pa.joined_at, pa.id), '[]'::jsonb)
  into v_participants
  from (
    select
      p.id,
      p.creator_id,
      p.clip_code,
      p.status,
      p.joined_at,
      p.stopped_at,
      p.stop_reason,
      p.code_rotated_at,
      coalesce(cl.clip_count, 0) as clip_count,
      rw.earned_amount,
      rw.locked_amount,
      rw.unlocked_amount,
      pr.username as creator_username,
      pr.name as creator_name,
      pr.email as creator_email,
      pr.avatar_url as creator_avatar_url
    from public.clip_campaign_participants p
    join public.profiles pr on pr.id = p.creator_id
    left join lateral (
      select count(*)::bigint as clip_count
      from public.clips cl
      where cl.participation_id = p.id
    ) cl on true
    -- Phase 8: money per participation, derived from clip_rewards at read
    -- time like every other money figure in the feature. locked is what a
    -- stop or a close would release; earned is the whole row sum.
    left join lateral (
      select
        coalesce(sum(r.reward_amount), 0)::numeric(12,2) as earned_amount,
        coalesce(sum(r.reward_amount) filter (where r.status = 'locked'), 0)::numeric(12,2) as locked_amount,
        coalesce(sum(r.reward_amount) filter (where r.status = 'unlocked'), 0)::numeric(12,2) as unlocked_amount
      from public.clip_rewards r
      where r.participation_id = p.id
    ) rw on true
    where p.campaign_id = p_campaign_id
  ) pa;

  return jsonb_build_object(
    'ok', true,
    'campaign', jsonb_build_object(
      'id', v_campaign.id,
      'title', v_campaign.title,
      'banner_url', v_campaign.banner_url,
      'description', v_campaign.description,
      'instructions', v_campaign.instructions,
      'drive_url', v_campaign.drive_url,
      'platforms', v_campaign.platforms,
      'status', v_campaign.status,
      'budget_total', v_campaign.budget_total,
      'budget_committed', v_campaign.budget_committed,
      'budget_remaining', v_campaign.budget_total - v_campaign.budget_committed,
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'rate_locked_at', v_campaign.rate_locked_at,
      'min_reward_threshold', v_campaign.min_reward_threshold,
      'max_reward_per_submission', v_campaign.max_reward_per_submission,
      'participant_limit', v_campaign.participant_limit,
      'max_clips_per_creator', v_campaign.max_clips_per_creator,
      'starts_at', v_campaign.starts_at,
      'ends_at', v_campaign.ends_at,
      'published_at', v_campaign.published_at,
      'closed_at', v_campaign.closed_at,
      'closed_by', v_campaign.closed_by,
      'closed_by_username', (select pr.username
                             from public.profiles pr
                             where pr.id = v_campaign.closed_by),
      'reward_totals', v_campaign.reward_totals,
      'views_total', v_campaign.views_total,
      'rewarded_clips_count', v_campaign.rewarded_clips_count,
      'created_by', v_campaign.created_by,
      'created_at', v_campaign.created_at,
      'updated_at', v_campaign.updated_at,
      'participant_count', (select count(*)::bigint
                            from public.clip_campaign_participants p
                            where p.campaign_id = v_campaign.id),
      'stopped_participant_count', (select count(*)::bigint
                                    from public.clip_campaign_participants p
                                    where p.campaign_id = v_campaign.id
                                      and p.status = 'stopped'),
      'clip_count', (select count(*)::bigint from public.clips cl where cl.campaign_id = v_campaign.id),
      'pending_review_count', (select count(*)::bigint
                               from public.clips cl
                               where cl.campaign_id = v_campaign.id
                                 and cl.status in ('pending','under_review'))
    ),
    'participants', v_participants,
    'budget', jsonb_build_object(
      'total', v_campaign.budget_total,
      'committed', v_campaign.budget_committed,
      'remaining', v_campaign.budget_total - v_campaign.budget_committed,
      'payout_per_1k_views', v_campaign.payout_per_1k_views,
      'rate_locked_at', v_campaign.rate_locked_at,
      'min_reward_threshold', v_campaign.min_reward_threshold,
      'max_reward_per_submission', v_campaign.max_reward_per_submission
    ),
    -- Phase 8: the close dialog's consequence list, server-computed so the
    -- client can never mis-sum it. Present only while a close is actually
    -- possible (published or paused); a draft or already-closed campaign
    -- answers null because the Stop & close dialog never opens for it.
    'close_preview',
    case
      when v_campaign.status in ('published','paused') then
        jsonb_build_object(
          'participants', (select count(*)::bigint
                           from public.clip_campaign_participants p
                           where p.campaign_id = v_campaign.id),
          'stopped_participants', (select count(*)::bigint
                                   from public.clip_campaign_participants p
                                   where p.campaign_id = v_campaign.id
                                     and p.status = 'stopped'),
          'approved_clips', (select count(*)::bigint
                             from public.clips cl
                             where cl.campaign_id = v_campaign.id
                               and cl.status = 'approved'),
          'rejected_clips', (select count(*)::bigint
                             from public.clips cl
                             where cl.campaign_id = v_campaign.id
                               and cl.status = 'rejected'),
          'lapsed_will_lapse', (select count(*)::bigint
                                from public.clips cl
                                where cl.campaign_id = v_campaign.id
                                  and cl.status in ('pending','under_review','deferred')),
          'locked_count', (select count(*)::bigint
                           from public.clip_rewards rw
                           where rw.campaign_id = v_campaign.id
                             and rw.status = 'locked'),
          'locked_amount', (select coalesce(sum(rw.reward_amount), 0)::numeric(12,2)
                            from public.clip_rewards rw
                            where rw.campaign_id = v_campaign.id
                              and rw.status = 'locked'),
          -- Recomputed from clip_rewards rather than trusted from the
          -- maintained column, the same way approve recomputes under the lock.
          'budget_outstanding', round(v_campaign.budget_total - coalesce(
            (select sum(rw.reward_amount) from public.clip_rewards rw
             where rw.campaign_id = v_campaign.id), 0), 2)
        )
      else null
    end
  );
end;
$$;

comment on function public.admin_clip_get_campaign(uuid) is
  'Admin campaign drawer payload (Phase 3 participants + Phase 8 close additions): campaign with closed_by/closed_by_username, reward_totals/views_total/rewarded_clips_count, stopped_participant_count, participants[] with per-creator clip counts and earned/locked/unlocked money, budget figures, and a close_preview (participants, stopped_participants, approved_clips, rejected_clips, lapsed_will_lapse, locked_count, locked_amount, budget_outstanding) present only while status is published or paused. Admin-only by construction. Returns campaign_not_found for an unknown id.';


-- ---------------------------------------------------------------------------
-- 15. admin_clip_get_clip - Phase 7's payload plus campaign_status, so the
--     review drawer can refuse a decision on a clip whose campaign the close
--     lapsed without a second campaign fetch.
-- ---------------------------------------------------------------------------
create or replace function public.admin_clip_get_clip(p_clip_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_actor    uuid := auth.uid();
  v_is_admin boolean;
  v_clip     jsonb;
  v_reviews  jsonb;
begin
  if v_actor is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  v_is_admin := public.is_admin() is true;

  if not v_is_admin and not exists (
    select 1 from public.clips
    where id = p_clip_id and creator_id = v_actor
  ) then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  select jsonb_build_object(
           'id', c.id,
           'campaign_id', c.campaign_id,
           'campaign_title', camp.title,
           'campaign_status', camp.status,
           'campaign_platforms', camp.platforms,
           'campaign_payout_per_1k_views', camp.payout_per_1k_views,
           'campaign_min_reward_threshold', camp.min_reward_threshold,
           'campaign_max_reward_per_submission', camp.max_reward_per_submission,
           'participation_id', c.participation_id,
           'participation_status', pa.status,
           'current_clip_code', pa.clip_code,
           'clip_code_snapshot', c.clip_code_snapshot,
           'code_rotated_at', pa.code_rotated_at,
           'stopped_at', pa.stopped_at,
           'creator_id', c.creator_id,
           'creator_username', cr.username,
           'creator_name', cr.name,
           'platform', c.platform,
           'url', c.url,
           'canonical_url', c.canonical_url,
           'status', c.status,
           'valid_views', c.valid_views,
           'reward_amount', rw.reward_amount,
           'rejection_reason', c.rejection_reason,
           'reviewer_id', c.reviewer_id,
           'reviewer_username', rev.username,
           'reviewer_name', rev.name,
           'review_started_at', c.review_started_at,
           'reviewed_by', c.reviewed_by,
           'reviewed_at', c.reviewed_at,
           'checklist', c.checklist,
           'checklist_outcome', c.checklist_outcome,
           'submitted_at', c.submitted_at,
           'created_at', c.created_at,
           'updated_at', c.updated_at
         )
    into v_clip
  from public.clips c
  join public.clip_campaigns camp on camp.id = c.campaign_id
  join public.clip_campaign_participants pa on pa.id = c.participation_id
  join public.profiles cr on cr.id = c.creator_id
  left join public.profiles rev on rev.id = c.reviewer_id
  left join public.clip_rewards rw on rw.clip_id = c.id
  where c.id = p_clip_id;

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
      prof.name     as admin_name,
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

comment on function public.admin_clip_get_clip(uuid) is
  'One clip with its full append-only trail, oldest first, plus campaign_status (Phase 8) so a post-close decision can be refused from this payload alone. Admin, or the clip''s own creator. Another creator''s clip id answers clip_not_found. Read-only: writes nothing and decides nothing.';


-- ---------------------------------------------------------------------------
-- 16. Grants. The three read helpers, the spendable balance, and the two new
--     write functions: EXECUTE for authenticated only - public and anon lose
--     everything. The recreated functions keep the grants CREATE OR REPLACE
--     preserved, so only the functions this migration creates need statements.
--     All are SECURITY DEFINER with an explicit is_admin/self-or-suspended
--     guard inside, so authenticated EXECUTE is the whole exposure model.
-- ---------------------------------------------------------------------------
revoke all on function public.current_ledger_balance(uuid) from public, anon;
grant execute on function public.current_ledger_balance(uuid) to authenticated;

revoke all on function public.creator_clipped_locked_total(uuid) from public, anon;
grant execute on function public.creator_clipped_locked_total(uuid) to authenticated;

revoke all on function public.creator_spendable_balance(uuid) from public, anon;
grant execute on function public.creator_spendable_balance(uuid) to authenticated;

revoke all on function public.creator_clipped_summary(uuid) from public, anon;
grant execute on function public.creator_clipped_summary(uuid) to authenticated;

revoke all on function public.clip_stop_campaign(uuid, text) from public, anon;
grant execute on function public.clip_stop_campaign(uuid, text) to authenticated;

revoke all on function public.admin_clip_close_campaign(uuid, text) from public, anon;
grant execute on function public.admin_clip_close_campaign(uuid, text) to authenticated;

commit;
