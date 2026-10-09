-- ============================================================================
-- PayPage - Clipping Phase 3: creator participation & the 6-digit code
--
-- Phase 1 shipped the enforced schema. Phase 2 added admin campaign management.
-- This migration adds the creator-facing participation RPCs and extends the
-- admin drawer payload with the participants array. No schema change is needed;
-- Phase 1 already provides clip_campaign_participants with its uniqueness
-- constraints and the clip_code check constraint.
--
-- WHAT THESE FUNCTIONS ARE
--   clip_browse_campaigns()        READ  - all joinable campaigns for the current creator
--   clip_join_campaign()           WRITE - issues the 6-digit code, idempotent
--   clip_my_campaigns()            READ  - every participation row + campaign snapshot + clip stats
--   admin_clip_rotate_code()       WRITE - PIN-gated new code, audits previous code
--   admin_clip_remove_participant() WRITE - PIN-gated force removal, audits reason
--   admin_clip_get_campaign()      READ  - extended with participants array
--
-- THE CODE GENERATOR (clip_join_campaign, in order)
--   1. Inline creator guard: auth.uid() non-null AND profiles row with role='creator'
--      and is_suspended = false, else not_authorized (42501). No is_creator() helper.
--   2. Lock and read campaign: status='published' AND now() >= starts_at AND
--      coalesce(ends_at,'infinity') > now(), else campaign_not_open. A paused
--      campaign fails here, which is what makes Phase 2's pause meaningful.
--   3. participant_limit reached -> campaign_full. Also budget_remaining <= 0 ->
--      campaign_full (a creator never joins something that cannot possibly pay).
--   4. Existing participation -> return {ok, unchanged:true, clip_code:<existing>}
--      and do not insert.
--   5. Generate: loop up to 20 attempts of floor(random() * 900000) + 100000
--      (100000...999999, always exactly 6 digits), each attempt insert ... on
--      conflict (campaign_id, clip_code) do nothing, with the whole loop inside
--      the one transaction so a collision simply rolls back that attempt.
--      After 20 collisions -> code_generation_failed.
--   6. Return {ok, campaign_id, clip_code, joined_at, unchanged:false}.
--   7. No admin audit row is fabricated for a creator's own join - the joined_at
--      on the participation row IS the record.
--
-- PIN DISCIPLINE
--   admin_clip_rotate_code and admin_clip_remove_participant require
--   admin_token_valid(p_pin_token) BEFORE any write. The PIN token is passed
--   as a parameter, held in React state only, never in localStorage or a URL.
--
-- IDEMPOTENCY
--   clip_join_campaign: repeat call returns unchanged:true with existing code.
--   admin_clip_rotate_code: repeat on same participation issues a new code.
--   admin_clip_remove_participant: repeat on already-removed returns unchanged:true.
--
-- AUDIT
--   admin.clip.code_rotate (with previous code in details)
--   campaign.remove_participant (with reason)
--   No admin audit row for creator's own join (the participation row IS the record).
--
-- REALTIME: deliberately none. clip_campaign_participants stays out of the
-- supabase_realtime publication until Phase 11.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ: browse joinable campaigns for the current creator
-- ----------------------------------------------------------------------------
-- Returns every PUBLISHED campaign to every creator, joined or not, with
-- can_join + reason_unavailable driving the disabled Join button. The schedule
-- is deliberately NOT filtered in SQL: an ended campaign stays 'published'
-- (§11) and its card must read "Ended — awaiting close", and a future one must
-- read "Starts on <date>". Paused/draft/closed/deleted are hidden entirely.
-- participant_count mirrors clip_join_campaign exactly (ACTIVE rows only) so
-- the card's reason can never contradict the RPC.
-- Every joinable published campaign is listed to every creator — no targeting,
-- no invite list. Budget remaining is a DERIVED figure; the client labels it as
-- such.
create or replace function public.clip_browse_campaigns()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
  v_now timestamptz := now();
begin
  -- Creator guard: must be a non-suspended creator.
  if v_creator is null
     or not exists (
       select 1 from public.profiles
       where id = v_creator
         and role = 'creator'
         and is_suspended = false
     ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'ok', true,
    'campaigns', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.starts_at, c.id)
      from (
        select
          cc.id,
          cc.title,
          cc.banner_url,
          cc.description,
          cc.instructions,
          cc.drive_url,
          cc.platforms,
          cc.budget_total,
          (cc.budget_total - cc.budget_committed) as budget_remaining,
          cc.payout_per_1k_views,
          cc.min_reward_threshold,
          cc.max_reward_per_submission,
          cc.participant_limit,
          cc.max_clips_per_creator,
          cc.starts_at,
          cc.ends_at,
          cc.published_at,
          coalesce(pc.participant_count, 0) as participant_count,
          -- can_join logic, mirroring clip_join_campaign exactly:
          --   already joined          -> false
          --   not yet started         -> false
          --   ended                   -> false
          --   under participant_limit (ACTIVE rows only, as the RPC counts)
          --   budget_remaining > 0
          --   creator is not suspended (guarded above)
          -- already_joined is tested FIRST so a creator who joined a campaign
          -- that has since filled up still reads "Joined", not "Full".
          case
            when exists (
              select 1 from public.clip_campaign_participants p
              where p.campaign_id = cc.id and p.creator_id = v_creator
            ) then false
            when v_now < cc.starts_at then false
            when cc.ends_at is not null and v_now > cc.ends_at then false
            when cc.participant_limit is not null
                 and pc.participant_count >= cc.participant_limit then false
            when (cc.budget_total - cc.budget_committed) <= 0 then false
            else true
          end as can_join,
          -- reason_unavailable for the UI, same precedence as can_join.
          -- 'not_published' is deliberately absent: this RPC only ever returns
          -- published campaigns, and draft/paused/closed/deleted stay hidden.
          case
            when exists (
              select 1 from public.clip_campaign_participants p
              where p.campaign_id = cc.id and p.creator_id = v_creator
            ) then 'already_joined'
            when v_now < cc.starts_at then 'starts_on'
            when cc.ends_at is not null and v_now > cc.ends_at then 'ended'
            when cc.participant_limit is not null
                 and pc.participant_count >= cc.participant_limit then 'campaign_full'
            when (cc.budget_total - cc.budget_committed) <= 0 then 'campaign_full'
            else null
          end as reason_unavailable
        from public.clip_campaigns cc
        left join lateral (
          select count(*)::bigint as participant_count
          from public.clip_campaign_participants p
          where p.campaign_id = cc.id
            and p.status = 'active'
        ) pc on true
        where cc.status = 'published'
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.clip_browse_campaigns() from public, anon;
grant execute on function public.clip_browse_campaigns() to authenticated;

comment on function public.clip_browse_campaigns() is
  'Creator browse: every PUBLISHED campaign with can_join + reason_unavailable so the UI disables Join with the right copy. Future campaigns return starts_on and ended campaigns return ended (nothing auto-transitions, so an ended campaign stays published until Phase 8 closes it); draft/paused/closed/deleted are never returned. participant_count counts ACTIVE participations only, matching clip_join_campaign. Every published campaign is listed to every creator - no targeting, no audience, no invite list. budget_remaining is a DERIVED figure. Stable: reads only.';


-- ----------------------------------------------------------------------------
-- 2. WRITE: join a campaign - issues the 6-digit code
-- ----------------------------------------------------------------------------
-- The code generator, in order:
--   1. Creator guard (role='creator', is_suspended=false).
--   2. Lock campaign: must be published, within schedule, not closed.
--   3. participant_limit check -> campaign_full.
--   4. budget_remaining <= 0 -> campaign_full.
--   5. Existing participation -> return unchanged:true with existing code.
--   6. Generate 6-digit code: loop up to 20 attempts, insert on conflict do nothing.
--   7. Return {ok, campaign_id, clip_code, joined_at, unchanged:false}.
-- No admin audit row for a creator's own join - joined_at on the row IS the record.
create or replace function public.clip_join_campaign(
  p_campaign_id uuid,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
  v_now timestamptz := now();
  v_campaign public.clip_campaigns%rowtype;
  v_existing_part public.clip_campaign_participants%rowtype;
  v_code text;
  v_joined_at timestamptz;
  v_attempts int := 0;
  v_max_attempts constant int := 20;
  v_inserted boolean := false;
begin
  -- 1. Creator guard
  if v_creator is null
     or not exists (
       select 1 from public.profiles
       where id = v_creator
         and role = 'creator'
         and is_suspended = false
     ) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- 2. Lock and read campaign
  select * into v_campaign
  from public.clip_campaigns
  where id = p_campaign_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  if v_campaign.status <> 'published'
     or v_now < v_campaign.starts_at
     or (v_campaign.ends_at is not null and v_now > v_campaign.ends_at) then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_open');
  end if;

  -- 3. Participant limit
  if v_campaign.participant_limit is not null then
    if (
      select count(*) from public.clip_campaign_participants
      where campaign_id = p_campaign_id and status = 'active'
    ) >= v_campaign.participant_limit then
      return jsonb_build_object('ok', false, 'error', 'campaign_full');
    end if;
  end if;

  -- Budget remaining check
  if (v_campaign.budget_total - v_campaign.budget_committed) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'campaign_full');
  end if;

  -- 4. Existing participation -> idempotent return
  select * into v_existing_part
  from public.clip_campaign_participants
  where campaign_id = p_campaign_id and creator_id = auth.uid();

  if found then
    return jsonb_build_object(
      'ok', true,
      'campaign_id', p_campaign_id,
      'clip_code', v_existing_part.clip_code,
      'joined_at', v_existing_part.joined_at,
      'unchanged', true
    );
  end if;

  -- 5. Generate unique 6-digit code (100000..999999)
  -- The cast MUST wrap the addition, not the literal: `a + 100000::text`
  -- parses as numeric + text and errors. Parenthesised, this is always
  -- exactly six digits in 100000..999999.
  --
  -- p_notes is part of the documented signature but Phase 1 ships no notes
  -- column and Phase 3 adds no schema, so it is accepted and intentionally not
  -- stored. Kept in the signature so the RPC arity matches docs §4.
  while v_attempts < v_max_attempts loop
    v_code := lpad((floor(random() * 900000) + 100000)::text, 6, '0');
    begin
      insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
      values (p_campaign_id, auth.uid(), v_code);
      v_inserted := true;
      exception when unique_violation then
        -- Collision on (campaign_id, clip_code) - try again
        v_attempts := v_attempts + 1;
        continue;
    end;
    if v_inserted then exit; end if;
  end loop;

  if not v_inserted then
    return jsonb_build_object('ok', false, 'error', 'code_generation_failed');
  end if;

  -- Fetch joined_at for response
  select joined_at into v_joined_at
  from public.clip_campaign_participants
  where campaign_id = p_campaign_id and creator_id = auth.uid();

  -- No admin audit row for creator's own join - joined_at IS the record
  return jsonb_build_object(
    'ok', true,
    'campaign_id', p_campaign_id,
    'clip_code', v_code,
    'joined_at', v_joined_at,
    'unchanged', false
  );
end;
$$;

revoke all on function public.clip_join_campaign(uuid, text) from public, anon;
grant execute on function public.clip_join_campaign(uuid, text) to authenticated;

comment on function public.clip_join_campaign(uuid, text) is
  'Creator joins a published, in-schedule campaign. Issues a unique 6-digit code (100000..999999) with up to 20 collision retries inside the transaction. Idempotent: a second call returns unchanged:true with the existing code. Refuses if campaign not published/outside schedule/at participant limit/budget exhausted/creator suspended/not a creator. No admin audit row for the creator''s own action; joined_at on the row is the record.';


-- ----------------------------------------------------------------------------
-- 3. READ: my campaigns - every participation with campaign snapshot + stats
-- ----------------------------------------------------------------------------
create or replace function public.clip_my_campaigns()
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_creator uuid := auth.uid();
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

  return jsonb_build_object(
    'ok', true,
    'campaigns', coalesce((
      -- Newest join first. The tie-break is participation_id, not id: the
      -- subquery exposes the participation row's id under its own name, so
      -- ordering by c.id would be a parse error and the whole RPC would fail
      -- for every creator who has ever joined anything.
      select jsonb_agg(to_jsonb(c) order by c.joined_at desc, c.participation_id desc)
      from (
        select
          p.id as participation_id,
          p.campaign_id,
          p.clip_code,
          p.status as participation_status,
          p.joined_at,
          p.stopped_at,
          p.stop_reason,
          p.code_rotated_at,
          cc.title,
          cc.banner_url,
          cc.description,
          cc.platforms,
          cc.budget_total,
          cc.budget_committed,
          (cc.budget_total - cc.budget_committed) as budget_remaining,
          cc.payout_per_1k_views,
          cc.min_reward_threshold,
          cc.max_reward_per_submission,
          cc.participant_limit,
          cc.max_clips_per_creator,
          cc.starts_at,
          cc.ends_at,
          cc.status as campaign_status,
          cc.published_at,
          cc.closed_at,
          coalesce(cl.clip_count, 0) as clip_count,
          coalesce(cl.pending_clips, 0) as pending_clips,
          coalesce(cl.under_review_clips, 0) as under_review_clips,
          coalesce(cl.deferred_clips, 0) as deferred_clips,
          coalesce(cl.approved_clips, 0) as approved_clips,
          coalesce(cl.rejected_clips, 0) as rejected_clips,
          coalesce(cl.lapsed_clips, 0) as lapsed_clips
        from public.clip_campaign_participants p
        join public.clip_campaigns cc on cc.id = p.campaign_id
        left join lateral (
          select
            count(*)::bigint as clip_count,
            count(*) filter (where cl.status = 'pending')::bigint     as pending_clips,
            count(*) filter (where cl.status = 'under_review')::bigint as under_review_clips,
            count(*) filter (where cl.status = 'deferred')::bigint    as deferred_clips,
            count(*) filter (where cl.status = 'approved')::bigint    as approved_clips,
            count(*) filter (where cl.status = 'rejected')::bigint    as rejected_clips,
            count(*) filter (where cl.status = 'lapsed')::bigint      as lapsed_clips
          from public.clips cl
          where cl.participation_id = p.id
        ) cl on true
        where p.creator_id = v_creator
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.clip_my_campaigns() from public, anon;
grant execute on function public.clip_my_campaigns() to authenticated;

comment on function public.clip_my_campaigns() is
  'Creator my campaigns: every participation row with its campaign snapshot and clip stats by status. Stable: reads only.';


-- ----------------------------------------------------------------------------
-- 4. ADMIN WRITE: rotate a creator's code
-- ----------------------------------------------------------------------------
-- PIN-gated. Issues a new 6-digit code, sets code_rotated_at, writes one
-- admin.clip.code_rotate audit row carrying the previous code. Existing clips
-- keep their clip_code_snapshot so history survives rotation.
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

  -- Announce the code write to clip_code_immutable_guard. Without this the
  -- trigger refuses every rotation with clip_code_immutable, because rotation
  -- is the one legitimate writer of clip_code. is_local = true keeps the flag
  -- scoped to the current transaction: it cannot leak to a later statement, and
  -- it is only ever read during the guarded update below.
  perform set_config('paypage.clip_code_write', '1', true);

  -- Lock and read participation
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

revoke all on function public.admin_clip_rotate_code(uuid, text) from public, anon;
grant execute on function public.admin_clip_rotate_code(uuid, text) to authenticated;

comment on function public.admin_clip_rotate_code(uuid, text) is
  'Admin rotates a creator''s 6-digit code. PIN-gated. Issues a new code (up to 20 collision retries), sets code_rotated_at, writes one admin.clip.code_rotate audit row with the previous code in details. Existing clips keep their clip_code_snapshot so history is unaffected. Idempotent per call (new code each time).';


-- ----------------------------------------------------------------------------
-- 5. ADMIN WRITE: force-remove a participant
-- ----------------------------------------------------------------------------
-- PIN-gated. Sets removed_by_admin, writes one campaign.remove_participant
-- audit row with the reason. Does NOT void rewards, change lock state, or
-- touch budget_committed. Re-removing an already-removed participant returns
-- unchanged:true.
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

revoke all on function public.admin_clip_remove_participant(uuid, text, text) from public, anon;
grant execute on function public.admin_clip_remove_participant(uuid, text, text) to authenticated;

comment on function public.admin_clip_remove_participant(uuid, text, text) is
  'Admin force-removes a participant. PIN-gated. Sets status=removed_by_admin, audits reason. Does NOT void rewards, unlock money, or change budget_committed. Re-removing returns unchanged:true. The removed creator cannot self-stop; their rewards unlock at campaign close.';


-- ----------------------------------------------------------------------------
-- 6. READ: extend admin_clip_get_campaign with participants array
-- ----------------------------------------------------------------------------
-- The Phase 2 function already exists; we replace it to include the
-- participants array the Participants tab needs. This is the same projection
-- the list returns, plus participants with per-creator clip counts.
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
      'created_by', v_campaign.created_by,
      'created_at', v_campaign.created_at,
      'updated_at', v_campaign.updated_at,
      'participant_count', (select count(*)::bigint
                            from public.clip_campaign_participants p
                            where p.campaign_id = v_campaign.id),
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
    )
  );
end;
$$;

revoke all on function public.admin_clip_get_campaign(uuid) from public, anon;
grant execute on function public.admin_clip_get_campaign(uuid) to authenticated;

comment on function public.admin_clip_get_campaign(uuid) is
  'Admin campaign drawer payload (Phase 3 extended): campaign + participants[] with per-creator clip counts + budget figures. Admin-only by construction - the creator RLS policy cannot reach this function. Returns campaign_not_found for an unknown id.';


commit;