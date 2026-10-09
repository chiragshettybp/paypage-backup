-- ============================================================================
-- Phase 4 - creator clip submission & URL/platform validation
--   docs/clippingphase.md  §6 PHASE 4 (lines 1233-1551)
--   docs/clippingfeature.md §4, §5, §6, §7, §15
--
-- Three public RPCs:
--   clip_submit_clip(p_participation_id, p_platform, p_url, p_note)
--   clip_my_clips(p_campaign_id, p_status)
--   clip_clip_history(p_clip_id)
--
-- No schema change (Phase 4 §6). Two corrections to Phase 1:
--   1. clip_canonicalize_url now strips a leading "www." (feature §5 line 467),
--      which makes canonicalisation idempotent by construction.
--   2. clip_campaigns_brief_read is tightened so it cannot widen a creator's
--      read of `clips` beyond their own rows (Phase 4 §8). The policy NAME and
--      count are unchanged, so §15's 11-policy set still holds.
--
-- Money: nothing in this migration moves money. No clip_rewards row, no
-- ledger_entries row, no budget_committed change. budget is consumed by
-- approval, not by intent (feature §11.1).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. Canonicalisation - strip "www."
-- ----------------------------------------------------------------------------
-- Phase 1 accepted both `instagram.com` and `www.instagram.com` and returned
-- whichever the creator typed, so two links to the same video could produce two
-- different canonical_url values and slip past unique (campaign_id,
-- canonical_url). Folding `www.` away before the host allow-list check fixes the
-- dedupe key and makes canonicalise(canonicalise(x)) == canonicalise(x).
--
-- Everything else is byte-for-byte the Phase 1 behaviour: https only, length
-- capped at 500, credentials and ports refused, fragment and query stripped,
-- trailing slash stripped, and path case preserved because Instagram and
-- YouTube identifiers are case-sensitive.

create or replace function public.clip_canonicalize_url(p_platform text, p_url text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_rest      text;
  v_authority text;
  v_host      text;
  v_path      text;
begin
  if p_platform is null or p_platform not in ('instagram','youtube','tiktok') then
    raise exception 'invalid_platform' using errcode = '22023';
  end if;

  if p_url is null or char_length(p_url) > 500 then
    raise exception 'invalid_url' using errcode = '22023';
  end if;

  if p_url !~* '^https://' then
    raise exception 'invalid_url' using errcode = '22023';
  end if;

  v_rest := regexp_replace(p_url, '^https://', '', 'i');

  -- Authority is everything before the first slash.
  v_authority := split_part(v_rest, '/', 1);

  -- Credentials and ports in the authority are refused outright. This also
  -- rejects lookalike hosts such as `user@instagram.com.evil.tiktok.club`,
  -- because the host is matched exactly against the allow-list below and never
  -- by suffix.
  if v_authority like '%@%' or v_authority like '%:%' then
    raise exception 'invalid_url' using errcode = '22023';
  end if;

  -- Host case is irrelevant to the dedupe key, and a leading `www.` is not part
  -- of the identity of the video either, so both are folded away here.
  v_host := lower(v_authority);
  if v_host like 'www.%' then
    v_host := substr(v_host, 5);
  end if;

  v_path := substr(v_rest, length(v_authority) + 1);
  -- Drop fragment first, then query.
  v_path := split_part(split_part(v_path, '#', 1), '?', 1);
  -- Keep the path case: lowercasing an Instagram or YouTube identifier would
  -- produce a dead link.
  v_path := regexp_replace(v_path, '/+$', '');

  -- Exact-match allow-list, never a suffix match. `www.` is already gone, so a
  -- host like `www.instagram.com.evil.tld` still cannot pass: it does not equal
  -- any entry here.
  if p_platform = 'instagram' then
    if v_host <> 'instagram.com'
       or v_path !~ '^/(reel|reels|p|tv)/[A-Za-z0-9_-]{5,}$' then
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  elsif p_platform = 'youtube' then
    if v_host = 'youtu.be' then
      if v_path !~ '^/[A-Za-z0-9_-]{5,}$' then
        raise exception 'invalid_url' using errcode = '22023';
      end if;
    elsif v_host = 'youtube.com' or v_host = 'm.youtube.com' then
      if v_path !~ '^/shorts/[A-Za-z0-9_-]{5,}$' then
        raise exception 'invalid_url' using errcode = '22023';
      end if;
    else
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  else -- tiktok
    if v_host <> 'tiktok.com'
       or v_path !~ '^/@[A-Za-z0-9_.]+/video/[0-9]+$' then
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  end if;

  return 'https://' || v_host || v_path;
end;
$$;

comment on function public.clip_canonicalize_url(text, text) is
  'Validates a submitted clip URL against its platform''s exact host/path pattern and returns the canonical form (scheme+host lowercased, www. stripped, fragment/query/trailing slash stripped, path case preserved). Deterministic and offline: no fetch, no scrape, no platform API. Raises invalid_platform / invalid_url.';


-- ----------------------------------------------------------------------------
-- 2. RLS - clip_campaigns_brief_read must not widen creator reads
-- ----------------------------------------------------------------------------
-- Phase 1 created this policy ON public.clips with a campaign-membership
-- predicate. Because RLS policies are permissive and OR-ed together, that made
-- any participant in a campaign able to SELECT every one of its peers' clip rows
-- - url, canonical_url, clip_code_snapshot, valid_views, rejection_reason and
-- lapse_reason included.
--
-- Phase 4 §8 is explicit: "A creator sees only their own clips and cannot
-- enumerate others'." The policy name and its presence in §15's 11-policy set
-- are preserved; only the predicate is corrected, so the Phase 1 regression
-- assertion on policy names still holds.
--
-- Note for a later reader: the "campaign brief" this policy is named after is
-- already reachable through clip_campaigns_creator_read, whose own comment
-- records that its participation clause exists precisely to keep a creator's
-- closed-campaign history readable.

drop policy if exists "clip_campaigns_brief_read" on public.clips;
create policy "clip_campaigns_brief_read"
  on public.clips for select to authenticated
  using (
    exists (
      select 1 from public.clip_campaign_participants p
      where p.campaign_id = clips.campaign_id
        and p.creator_id = auth.uid()
    )
    and clips.creator_id = auth.uid()
  );


-- ----------------------------------------------------------------------------
-- 3. clip_submit_clip - the whole validation chain
-- ----------------------------------------------------------------------------
-- Every refusal returns a specific code; there is no generic path (Phase 4 §7).
-- The chain runs in the documented order so the copy a creator sees names the
-- first thing that is actually wrong:
--
--   1 not_authorized           no creator role, or suspended
--   2 not_participant          no such participation, or it is someone else's
--   3 not_participant          the participation is stopped / removed / completed
--   4 campaign_not_open        draft, paused or closed, or outside the schedule
--   5 invalid_platform         not one of the three platforms
--   6 platform_not_in_campaign a valid platform this campaign does not accept
--   7 invalid_url              https/host/path pattern failure, or > 500 chars
--   8 clip_limit_reached       max_clips_per_creator exhausted
--   9 duplicate_clip           canonical URL already submitted to this campaign
--
-- campaign_id and creator_id are derived from the locked participation and are
-- never accepted as parameters, which removes the whole class of cross-campaign
-- mismatches. clip_code_snapshot is copied server-side so a creator cannot
-- spoof the value an admin compares against in Phase 5.

create or replace function public.clip_submit_clip(
  p_participation_id uuid,
  p_platform text,
  p_url text,
  p_note text default null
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
  v_part public.clip_campaign_participants%rowtype;
  v_campaign public.clip_campaigns%rowtype;
  v_canonical text;
  v_clip_id uuid;
  v_count int;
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

  if p_participation_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  -- The note is validated and then deliberately discarded: `clips` has no note
  -- column, and writing one to clip_reviews is forbidden at submission time so
  -- the trail holds exactly one row per real admin act. The parameter stays in
  -- the signature because §6 fixes it there.
  if p_note is not null and char_length(p_note) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  -- 2. Lock the participation FOR UPDATE. This serialises the cap check in step
  --    8 and is why two rapid submissions cannot both pass it.
  select * into v_part
  from public.clip_campaign_participants
  where id = p_participation_id
    and creator_id = v_creator
  for update;

  -- Not found and "belongs to another creator" are the same answer on purpose:
  -- distinguishing them would confirm that somebody else's participation id
  -- exists.
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_participant');
  end if;

  -- 3. Only an active participation may submit (feature §17.1 #2)
  if v_part.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'not_participant');
  end if;

  select * into v_campaign
  from public.clip_campaigns
  where id = v_part.campaign_id;

  -- 4. Campaign must be published and inside its schedule. A paused campaign is
  --    not 'published', so Phase 2's pause takes effect right here.
  if v_campaign.status <> 'published'
     or v_now < v_campaign.starts_at
     or (v_campaign.ends_at is not null and v_now > v_campaign.ends_at) then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_open');
  end if;

  -- 5. Platform must be one of the three the schema allows
  if p_platform is null or p_platform not in ('instagram','youtube','tiktok') then
    return jsonb_build_object('ok', false, 'error', 'invalid_platform');
  end if;

  -- 6. Platform must be one this campaign actually accepts
  if not (p_platform = any (v_campaign.platforms)) then
    return jsonb_build_object('ok', false, 'error', 'platform_not_in_campaign');
  end if;

  -- 7. Structural URL validation. Pure pattern matching - the URL is never
  --    fetched, so a hostile URL cannot reach internal infrastructure.
  begin
    v_canonical := public.clip_canonicalize_url(p_platform, p_url);
  exception when others then
    if sqlerrm = 'invalid_platform' then
      return jsonb_build_object('ok', false, 'error', 'invalid_platform');
    end if;
    return jsonb_build_object('ok', false, 'error', 'invalid_url');
  end;

  -- 8. Optional per-creator cap. NULL means unlimited.
  if v_campaign.max_clips_per_creator is not null then
    select count(*) into v_count
    from public.clips
    where participation_id = p_participation_id;

    if v_count >= v_campaign.max_clips_per_creator then
      return jsonb_build_object('ok', false, 'error', 'clip_limit_reached');
    end if;
  end if;

  -- 9. Dedupe is per campaign, not global. The same video may go to two
  --    different campaigns but never twice to this one. This pre-check gives a
  --    clean code; the unique index below is the authority that closes the race.
  if exists (
    select 1 from public.clips
    where campaign_id = v_part.campaign_id
      and canonical_url = v_canonical
  ) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_clip');
  end if;

  -- 10. Insert. campaign_id, creator_id and the code snapshot are all derived
  --     here; status is the column default 'pending'; canonical_url is the
  --     trigger's to set, and this value is what it will compute.
  begin
    insert into public.clips (
      campaign_id,
      participation_id,
      creator_id,
      clip_code_snapshot,
      platform,
      url,
      canonical_url,
      status,
      submitted_at
    )
    values (
      v_part.campaign_id,
      v_part.id,
      v_creator,
      v_part.clip_code,
      p_platform,
      p_url,
      v_canonical,
      'pending',
      v_now
    )
    returning id into v_clip_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'duplicate_clip');
  end;

  -- No clip_reviews row is written here. The trail starts with the admin's
  -- first action, so a creator's history never contains a fabricated entry.
  return jsonb_build_object(
    'ok', true,
    'clip_id', v_clip_id,
    'status', 'pending',
    'submitted_at', v_now,
    'code_snapshot', v_part.clip_code
  );
end;
$$;

comment on function public.clip_submit_clip(uuid, text, text, text) is
  'Phase 4 submission. Validates creator role, own active participation, campaign open and in schedule, platform in enum and in campaign targets, URL pattern, per-creator clip cap and per-campaign canonical dedupe - each with its own refusal code. campaign_id, creator_id and clip_code_snapshot are derived server-side; nothing money-bearing or decision-bearing is client-supplied. Writes no clip_reviews row and no money.';


-- ----------------------------------------------------------------------------
-- 4. clip_my_clips - the creator's own clips
-- ----------------------------------------------------------------------------
-- Stable read. It is SECURITY DEFINER only so it can project the creator's own
-- rows without depending on the caller's RLS evaluation order; it filters on
-- creator_id = auth.uid() explicitly, which is the access control.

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
      -- documented preview without inventing a rate. They are read-only inputs to
      -- a display calculation and never a persisted reward.
      camp.payout_per_1k_views,
      camp.max_reward_per_submission,
      camp.min_reward_threshold,
      -- Phase 7 writes these; until then both are null and the UI shows the
      -- "pending review" preview rather than a number.
      r.reward_amount,
      r.capped as reward_capped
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
  'Phase 4 creator read. Returns the caller''s own clips, newest first, with the campaign rate fields needed for the documented reward PREVIEW and the reward row when Phase 7 has written one. Never returns another creator''s clip.';


-- ----------------------------------------------------------------------------
-- 5. clip_clip_history - one clip plus its review trail
-- ----------------------------------------------------------------------------
-- The creator's own read of the verification record (Phase 4 §4). The trail is
-- still empty in Phase 4 because nothing has written a clip_reviews row yet;
-- the shape is fixed here so Phase 5 needs no migration.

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

  select to_jsonb(c) into v_clip
  from public.clips c
  where c.id = p_clip_id
    and c.creator_id = v_creator;

  -- Someone else's clip id answers exactly like a clip that does not exist.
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
  'Phase 4 creator read of one of their own clips and its clip_reviews trail, oldest first. Answers clip_not_found for another creator''s clip id so existence is not leaked.';


-- ----------------------------------------------------------------------------
-- 6. Grants
-- ----------------------------------------------------------------------------
-- Nothing is executable by anon, and authenticated keeps exactly the three
-- Phase 4 entry points. There is still no creator DML path on `clips`: the
-- Phase 1 revokes stand and submission is this RPC alone.

-- clip_canonicalize_url keeps whatever grants Phase 1 gave it: it is pure,
-- side-effect free and reads no table, so tightening it here would be an
-- out-of-scope change to a Phase 1 object.

revoke all on function public.clip_submit_clip(uuid, text, text, text) from public, anon;
revoke all on function public.clip_my_clips(uuid, text) from public, anon;
revoke all on function public.clip_clip_history(uuid) from public, anon;

grant execute on function public.clip_submit_clip(uuid, text, text, text) to authenticated;
grant execute on function public.clip_my_clips(uuid, text) to authenticated;
grant execute on function public.clip_clip_history(uuid) to authenticated;
