-- ============================================================================
-- PayPage - Clipping Phase 2: admin campaign management
--
-- Phase 1 shipped the enforced schema with no write path. This migration adds
-- exactly seven functions and nothing else: no table, column, constraint, index,
-- policy, grant or publication change. Every campaign field, check constraint,
-- lifecycle guard and RLS policy already exists and is untouched here.
--
-- WHAT THESE FUNCTIONS ARE (AND ARE NOT)
--   They are the ONLY way to author a campaign. `authenticated` holds no
--   INSERT/UPDATE/DELETE grant on `clip_campaigns` (Phase 1), so direct DML is
--   structurally impossible and every write is re-authorised here.
--
--   They move NO MONEY. `budget_committed` appears in no allow-list and the
--   Phase 1 lifecycle guard rejects any change to it unless a transaction-local
--   `paypage.clip_money` flag is set - a flag only the Phase 7 approve
--   transaction sets. No `ledger_entries` row is written. Budget figures are
--   display-only until then, which is why `budget_remaining` always equals
--   `budget_total` today and still must be computed rather than assumed.
--
-- SERVER-CONTROLLED FIELDS
--   `status`, `published_at`, `budget_committed`, `rate_locked_at`,
--   `created_by` and `closed_at` are never read from a payload. They are not
--   merely ignored - an unknown key is REJECTED, so a client cannot smuggle
--   `status: 'published'` past a draft-only insert or reassign `created_by`.
--
-- THE PIN BOUNDARY (the conditional split, which is the point of this phase)
--   PIN required:   publish, pause, delete, and any update patch that touches a
--                   financial term - `budget_total`, `payout_per_1k_views`,
--                   `min_reward_threshold`, `max_reward_per_submission`,
--                   `participant_limit`, `max_clips_per_creator`.
--   PIN not needed: create (a draft commits nothing), and updates confined to
--                   the non-financial fields (title, banner, description,
--                   instructions, drive_url, platforms, starts_at, ends_at).
--   A financial-term edit without a valid token is refused; a non-financial
--   edit with no token at all succeeds. Both paths are asserted in
--   `supabase/tests/clipping_regression.sql`.
--
-- IDEMPOTENCY
--   publish on an already-published campaign returns `{ok, unchanged:true}` and
--   writes no second audit row; `published_at` is write-once and never moves,
--   not even across pause/resume. pause on a non-published campaign is refused
--   outright rather than silently succeeding. delete refuses a non-draft or
--   non-empty campaign with `campaign_not_deletable`.
--
-- AUDIT
--   One `public.admin_audit(...)` row per real change, in the same transaction,
--   with `actor = auth.uid()`: campaign.create, campaign.update (carrying the
--   changed field names, plus before/after for every financial term),
--   campaign.publish, campaign.pause, campaign.delete. An unchanged replay
--   writes nothing. Human labels for these actions land in Phase 10; until then
--   the Audit Log renders them with its existing fallback label.
--
-- RPCs
--   admin_clip_list_campaigns(p_status)              READ  - list + tallies
--   admin_clip_get_campaign(p_campaign_id)           READ  - drawer payload
--   admin_clip_create_campaign(p_payload)            WRITE - draft, no PIN
--   admin_clip_update_campaign(id, patch, token)     WRITE - PIN if financial
--   admin_clip_publish_campaign(id, token)           WRITE - PIN
--   admin_clip_pause_campaign(id, token)             WRITE - PIN
--   admin_clip_delete_campaign(id, token)            WRITE - PIN
--
-- REALTIME: deliberately none. `clip_campaigns` stays out of the
-- `supabase_realtime` publication until Phase 11.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. READ: the campaign list
--
-- Returns every campaign newest-first with the three tallies the Admin table
-- shows, computed in one pass so the list needs no second round trip:
--   budget_remaining     = budget_total - budget_committed (live, not assumed)
--   participant_count    = rows in clip_campaign_participants
--   pending_review_count = clips in (pending, under_review) - the states the
--                          Phase 5 review queue will drain
--
-- An optional status filter is supported; search, sorting and pagination are
-- deliberately client-side, so this stays a single indexed scan over
-- `clip_campaigns_created_at_idx`.
--
-- The two tallies use LATERAL aggregates rather than correlated scalar
-- subqueries so each campaign is touched at most once per table, through
-- `clip_participants_campaign_creator_key` and
-- `clips_campaign_status_submitted_idx`.
-- ----------------------------------------------------------------------------
create or replace function public.admin_clip_list_campaigns(
  p_status text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in ('draft','published','paused','closed') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'ok', true,
    'campaigns', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at desc, c.id desc)
      from (
        select
          cc.id,
          cc.title,
          cc.banner_url,
          cc.description,
          cc.instructions,
          cc.drive_url,
          cc.platforms,
          cc.status,
          cc.budget_total,
          cc.budget_committed,
          (cc.budget_total - cc.budget_committed) as budget_remaining,
          cc.payout_per_1k_views,
          cc.rate_locked_at,
          cc.min_reward_threshold,
          cc.max_reward_per_submission,
          cc.participant_limit,
          cc.max_clips_per_creator,
          cc.starts_at,
          cc.ends_at,
          cc.published_at,
          cc.closed_at,
          cc.created_by,
          cc.created_at,
          cc.updated_at,
          coalesce(pc.participant_count, 0) as participant_count,
          coalesce(cl.clip_count, 0) as clip_count,
          coalesce(cl.pending_review_count, 0) as pending_review_count
        from public.clip_campaigns cc
        left join lateral (
          select count(*)::bigint as participant_count
          from public.clip_campaign_participants p
          where p.campaign_id = cc.id
        ) pc on true
        left join lateral (
          select
            count(*)::bigint as clip_count,
            (count(*) filter (where cl.status in ('pending','under_review')))::bigint as pending_review_count
          from public.clips cl
          where cl.campaign_id = cc.id
        ) cl on true
        where v_status is null or cc.status = v_status
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_clip_list_campaigns(text) from public, anon;
grant execute on function public.admin_clip_list_campaigns(text) to authenticated;

comment on function public.admin_clip_list_campaigns(text) is
  'Admin campaign list, newest first, optionally filtered by one status. Each row carries the live budget_remaining plus participant, clip and pending-review tallies computed in the same pass. Read-only: returns no writable state and accepts no payload.';

-- ----------------------------------------------------------------------------
-- 2. READ: the campaign drawer payload
--
-- `{ok, campaign, participants[], budget}`:
--   campaign     - the same projection the list returns, so the drawer and the
--                  row it was opened from can never disagree
--   participants - one row per joined creator with their clip tally. Admin-only
--                  by construction: the creator read policy cannot reach this
--                  function. Empty until Phase 3 (creators cannot join yet).
--   budget       - the Budget tab's figures, split out so the tab never has to
--                  re-derive them from the campaign row
--
-- Returns `{ok:false, error:'campaign_not_found'}` for an unknown id, which the
-- client renders as an ErrorState with a back-to-list action.
-- ----------------------------------------------------------------------------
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
  v_camp public.clip_campaigns%rowtype;
  v_participants jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id;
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
      'id', v_camp.id,
      'title', v_camp.title,
      'banner_url', v_camp.banner_url,
      'description', v_camp.description,
      'instructions', v_camp.instructions,
      'drive_url', v_camp.drive_url,
      'platforms', v_camp.platforms,
      'status', v_camp.status,
      'budget_total', v_camp.budget_total,
      'budget_committed', v_camp.budget_committed,
      'budget_remaining', v_camp.budget_total - v_camp.budget_committed,
      'payout_per_1k_views', v_camp.payout_per_1k_views,
      'rate_locked_at', v_camp.rate_locked_at,
      'min_reward_threshold', v_camp.min_reward_threshold,
      'max_reward_per_submission', v_camp.max_reward_per_submission,
      'participant_limit', v_camp.participant_limit,
      'max_clips_per_creator', v_camp.max_clips_per_creator,
      'starts_at', v_camp.starts_at,
      'ends_at', v_camp.ends_at,
      'published_at', v_camp.published_at,
      'closed_at', v_camp.closed_at,
      'created_by', v_camp.created_by,
      'created_at', v_camp.created_at,
      'updated_at', v_camp.updated_at,
      'participant_count', (select count(*)::bigint
                            from public.clip_campaign_participants p
                            where p.campaign_id = v_camp.id),
      'clip_count', (select count(*)::bigint from public.clips cl where cl.campaign_id = v_camp.id),
      'pending_review_count', (select count(*)::bigint
                               from public.clips cl
                               where cl.campaign_id = v_camp.id
                                 and cl.status in ('pending','under_review'))
    ),
    'participants', v_participants,
    'budget', jsonb_build_object(
      'total', v_camp.budget_total,
      'committed', v_camp.budget_committed,
      'remaining', v_camp.budget_total - v_camp.budget_committed,
      'payout_per_1k_views', v_camp.payout_per_1k_views,
      'rate_locked_at', v_camp.rate_locked_at,
      'min_reward_threshold', v_camp.min_reward_threshold,
      'max_reward_per_submission', v_camp.max_reward_per_submission
    )
  );
end;
$$;

revoke all on function public.admin_clip_get_campaign(uuid) from public, anon;
grant execute on function public.admin_clip_get_campaign(uuid) to authenticated;

comment on function public.admin_clip_get_campaign(uuid) is
  'Admin campaign drawer payload: the campaign (identical projection to the list row, with live tallies), its participants with per-creator clip counts, and the Budget tab figures. Admin-only by construction - the creator RLS policy cannot reach this function. Returns campaign_not_found for an unknown id.';

-- ----------------------------------------------------------------------------
-- 3. WRITE: create a campaign (no PIN)
--
-- A draft commits nothing and exposes nothing, so no PIN is required; creating
-- one is not a money movement. The row is always written as `draft` with
-- `budget_committed = 0` and no timestamps - the Phase 1 lifecycle guard
-- enforces that too, so even a future caller cannot smuggle a live campaign in
-- through this function.
--
-- Validation mirrors the Phase 1 check constraints explicitly, returning a
-- specific `invalid_*` code instead of letting a constraint violation surface
-- as a raw 23514 message.
--
-- Unknown payload keys are REJECTED (invalid_payload), not ignored.
-- ----------------------------------------------------------------------------
create or replace function public.admin_clip_create_campaign(
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp_id uuid;
  v_platforms text[];
  v_starts_at timestamptz;
  v_ends_at timestamptz;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  -- Allow-list. `status`, `published_at`, `budget_committed`, `rate_locked_at`,
  -- `created_by` and `closed_at` are absent by design, so a caller cannot set
  -- them - and an attempt to does not pass silently.
  if exists (
    select 1
    from jsonb_object_keys(p_payload) k
    where k not in (
      'title', 'banner_url', 'description', 'instructions', 'drive_url',
      'platforms', 'budget_total', 'payout_per_1k_views',
      'min_reward_threshold', 'max_reward_per_submission',
      'participant_limit', 'max_clips_per_creator', 'starts_at', 'ends_at'
    )
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  if char_length(btrim(coalesce(p_payload ->> 'title', ''))) not between 3 and 120 then
    return jsonb_build_object('ok', false, 'error', 'invalid_title');
  end if;

  -- Type guards before any cast: a client that sends "abc" for a number gets
  -- the field's own invalid_* code instead of a raw 22P02 from the cast.
  if p_payload ? 'budget_total' and jsonb_typeof(p_payload -> 'budget_total') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_budget');
  end if;
  if p_payload ? 'payout_per_1k_views' and jsonb_typeof(p_payload -> 'payout_per_1k_views') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_payout_rate');
  end if;
  if p_payload ? 'min_reward_threshold' and jsonb_typeof(p_payload -> 'min_reward_threshold') <> 'number' then
    return jsonb_build_object('ok', false, 'error', 'invalid_min_reward_threshold');
  end if;
  if p_payload ? 'max_reward_per_submission'
     and jsonb_typeof(p_payload -> 'max_reward_per_submission') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_reward');
  end if;
  if p_payload ? 'participant_limit' and jsonb_typeof(p_payload -> 'participant_limit') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_participant_limit');
  end if;
  if p_payload ? 'max_clips_per_creator' and jsonb_typeof(p_payload -> 'max_clips_per_creator') not in ('number','null') then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_clips');
  end if;
  if (p_payload ? 'starts_at' and jsonb_typeof(p_payload -> 'starts_at') <> 'string')
     or (p_payload ? 'ends_at' and jsonb_typeof(p_payload -> 'ends_at') not in ('string','null')) then
    return jsonb_build_object('ok', false, 'error', 'invalid_schedule');
  end if;

  if char_length(coalesce(p_payload ->> 'description', '')) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_description');
  end if;

  if char_length(coalesce(p_payload ->> 'instructions', '')) not between 1 and 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_instructions');
  end if;

  if coalesce(p_payload ->> 'drive_url', '') !~ '^https://drive\.google\.com/' then
    return jsonb_build_object('ok', false, 'error', 'invalid_drive_url');
  end if;

  if p_payload -> 'banner_url' is not null
     and jsonb_typeof(p_payload -> 'banner_url') <> 'null'
     and coalesce(p_payload ->> 'banner_url', '')
       !~ '^https://[a-z0-9.-]+\.supabase\.co/object/public/clip-banners/' then
    return jsonb_build_object('ok', false, 'error', 'invalid_banner_url');
  end if;

  -- A non-array `platforms` is refused rather than allowed to raise inside
  -- jsonb_array_elements_text, so a malformed client gets a code not a 500.
  if p_payload ? 'platforms'
     and p_payload -> 'platforms' is not null
     and jsonb_typeof(p_payload -> 'platforms') <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'invalid_platforms');
  end if;

  select array_agg(s.value order by s.value)
  into v_platforms
  from (
    select distinct elem::text as value
    from jsonb_array_elements_text(coalesce(p_payload -> 'platforms', '[]'::jsonb)) as elem
  ) s;

  if v_platforms is null
     or cardinality(v_platforms) not between 1 and 3
     or v_platforms <@ array['instagram','youtube','tiktok']::text[] is not true then
    return jsonb_build_object('ok', false, 'error', 'invalid_platforms');
  end if;

  if coalesce((p_payload ->> 'budget_total')::numeric, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_budget');
  end if;

  if coalesce((p_payload ->> 'payout_per_1k_views')::numeric, 0) <= 0
     or coalesce((p_payload ->> 'payout_per_1k_views')::numeric, 0) > 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payout_rate');
  end if;

  if coalesce((p_payload ->> 'min_reward_threshold')::numeric, 0) < 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_min_reward_threshold');
  end if;

  if p_payload ? 'max_reward_per_submission'
     and p_payload -> 'max_reward_per_submission' is not null
     and jsonb_typeof(p_payload -> 'max_reward_per_submission') <> 'null'
     and coalesce((p_payload ->> 'max_reward_per_submission')::numeric, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_reward');
  end if;

  if p_payload ? 'participant_limit'
     and p_payload -> 'participant_limit' is not null
     and jsonb_typeof(p_payload -> 'participant_limit') <> 'null'
     and coalesce((p_payload ->> 'participant_limit')::integer, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_participant_limit');
  end if;

  if p_payload ? 'max_clips_per_creator'
     and p_payload -> 'max_clips_per_creator' is not null
     and jsonb_typeof(p_payload -> 'max_clips_per_creator') <> 'null'
     and coalesce((p_payload ->> 'max_clips_per_creator')::integer, 0) <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_max_clips');
  end if;

  v_starts_at := coalesce((p_payload ->> 'starts_at')::timestamptz, now());
  v_ends_at := case
    when p_payload ? 'ends_at'
      and p_payload -> 'ends_at' is not null
      and jsonb_typeof(p_payload -> 'ends_at') <> 'null'
    then (p_payload ->> 'ends_at')::timestamptz
    else null
  end;

  if v_ends_at is not null and v_ends_at <= v_starts_at then
    return jsonb_build_object('ok', false, 'error', 'invalid_schedule');
  end if;

  insert into public.clip_campaigns (
    title, banner_url, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, min_reward_threshold,
    max_reward_per_submission, participant_limit, max_clips_per_creator,
    starts_at, ends_at
  )
  values (
    btrim(p_payload ->> 'title'),
    nullif(btrim(coalesce(p_payload ->> 'banner_url', '')), ''),
    p_payload ->> 'description',
    p_payload ->> 'instructions',
    btrim(p_payload ->> 'drive_url'),
    v_platforms,
    (p_payload ->> 'budget_total')::numeric,
    (p_payload ->> 'payout_per_1k_views')::numeric,
    coalesce((p_payload ->> 'min_reward_threshold')::numeric, 0),
    case when p_payload ? 'max_reward_per_submission'
          and p_payload -> 'max_reward_per_submission' is not null
          and jsonb_typeof(p_payload -> 'max_reward_per_submission') <> 'null'
      then (p_payload ->> 'max_reward_per_submission')::numeric
      else null end,
    case when p_payload ? 'participant_limit'
          and p_payload -> 'participant_limit' is not null
          and jsonb_typeof(p_payload -> 'participant_limit') <> 'null'
      then (p_payload ->> 'participant_limit')::integer
      else null end,
    case when p_payload ? 'max_clips_per_creator'
          and p_payload -> 'max_clips_per_creator' is not null
          and jsonb_typeof(p_payload -> 'max_clips_per_creator') <> 'null'
      then (p_payload ->> 'max_clips_per_creator')::integer
      else null end,
    v_starts_at,
    v_ends_at
  )
  returning id into v_camp_id;

  perform public.admin_audit(
    'campaign.create',
    'clip_campaign',
    v_camp_id,
    jsonb_build_object(
      'title', btrim(p_payload ->> 'title'),
      'status', 'draft',
      'platforms', to_jsonb(v_platforms),
      'budget_total', round((p_payload ->> 'budget_total')::numeric, 2),
      'payout_per_1k_views', (p_payload ->> 'payout_per_1k_views')::numeric,
      'starts_at', v_starts_at,
      'ends_at', v_ends_at
    )
  );

  return jsonb_build_object('ok', true, 'campaign_id', v_camp_id, 'changed', true);
end;
$$;

revoke all on function public.admin_clip_create_campaign(jsonb) from public, anon;
grant execute on function public.admin_clip_create_campaign(jsonb) to authenticated;

comment on function public.admin_clip_create_campaign(jsonb) is
  'Create a campaign as a draft (no PIN: a draft commits nothing and is invisible to creators). Accepts ONLY the 14 configuration keys - status, published_at, budget_committed, rate_locked_at, created_by and closed_at are not in the allow-list and an unknown key is rejected, not ignored. Validates every Phase 1 check constraint explicitly for a specific invalid_* code, writes the row as draft with zero committed budget, and appends one campaign.create audit row in the same transaction.';

-- ----------------------------------------------------------------------------
-- 4. WRITE: update a campaign (PIN only for financial terms)
--
-- The conditional gate, in order:
--   1. is_admin() + auth.uid()
--   2. unknown keys rejected (so status / published_at / budget_committed /
--      created_by cannot be patched - no self-escalation)
--   3. the patch must contain at least one allow-listed key
--   4. if ANY present key is a financial term, require a valid PIN token
--   5. lock the row FOR UPDATE, compute the real diff, validate each changed
--      value, apply, audit
--
-- `p_patch` is a partial document: only the keys present are considered, and a
-- key explicitly set to JSON null clears the nullable fields (banner, end date,
-- max per submission, and both caps). An update whose result equals the stored
-- row is reported `{ok, unchanged:true}` and writes no audit row.
-- ----------------------------------------------------------------------------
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
     and v_new_banner !~ '^https://[a-z0-9.-]+\.supabase\.co/object/public/clip-banners/' then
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

revoke all on function public.admin_clip_update_campaign(uuid, jsonb, text) from public, anon;
grant execute on function public.admin_clip_update_campaign(uuid, jsonb, text) to authenticated;

comment on function public.admin_clip_update_campaign(uuid, jsonb, text) is
  'Partial campaign update with a CONDITIONAL PIN gate: a patch naming any financial term (budget_total, payout_per_1k_views, min_reward_threshold, max_reward_per_submission, participant_limit, max_clips_per_creator) requires a valid admin_token_valid(p_pin_token); a patch confined to the non-financial fields does not. Unknown keys are rejected, so status, published_at, budget_committed, created_by and closed_at cannot be patched. Locks the row FOR UPDATE, validates only the patched fields, applies the diff and writes one campaign.update audit row carrying the changed field names plus before/after for every financial term. An unchanged patch is reported and not re-audited; a rate change on a rate-locked campaign returns rate_locked.';

-- ----------------------------------------------------------------------------
-- 5. WRITE: publish (PIN)
--
-- Also the resume path: a `paused` campaign is re-published by calling this, and
-- `published_at` is never moved, so a campaign keeps its original go-live
-- timestamp across every pause/resume cycle.
--
-- Preconditions (§4.3) are re-checked here rather than trusted from the form,
-- so an incomplete campaign can never go live by calling the RPC directly.
-- ----------------------------------------------------------------------------
create or replace function public.admin_clip_publish_campaign(
  p_campaign_id uuid,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.clip_campaigns%rowtype;
  v_published_at timestamptz;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  -- Idempotent: publishing a live campaign is a no-op with no second audit row.
  if v_camp.status = 'published' then
    return jsonb_build_object(
      'ok', true,
      'campaign_id', v_camp.id,
      'status', 'published',
      'published_at', v_camp.published_at,
      'changed', false,
      'unchanged', true
    );
  end if;

  if v_camp.status = 'closed' then
    return jsonb_build_object('ok', false, 'error', 'campaign_closed');
  end if;

  -- Publish preconditions, each with its own code so the form can attach the
  -- message to the offending field.
  if char_length(btrim(v_camp.title)) not between 3 and 120 then
    return jsonb_build_object('ok', false, 'error', 'invalid_title');
  end if;
  if char_length(coalesce(v_camp.description, '')) not between 1 and 2000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_description');
  end if;
  if char_length(coalesce(v_camp.instructions, '')) not between 1 and 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_instructions');
  end if;
  if coalesce(v_camp.drive_url, '') !~ '^https://drive\.google\.com/' then
    return jsonb_build_object('ok', false, 'error', 'invalid_drive_url');
  end if;
  if v_camp.platforms is null or cardinality(v_camp.platforms) < 1 then
    return jsonb_build_object('ok', false, 'error', 'invalid_platforms');
  end if;
  if v_camp.budget_total <= 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_budget');
  end if;
  if v_camp.payout_per_1k_views <= 0 or v_camp.payout_per_1k_views > 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payout_rate');
  end if;
  if v_camp.ends_at is not null and v_camp.ends_at <= v_camp.starts_at then
    return jsonb_build_object('ok', false, 'error', 'invalid_schedule');
  end if;

  -- Write-once: a resume keeps the original timestamp.
  v_published_at := coalesce(v_camp.published_at, now());

  update public.clip_campaigns
  set status = 'published', published_at = v_published_at
  where id = v_camp.id;

  perform public.admin_audit(
    'campaign.publish',
    'clip_campaign',
    v_camp.id,
    jsonb_build_object(
      'from_status', v_camp.status,
      'status', 'published',
      'resumed', v_camp.status = 'paused',
      'published_at', v_published_at,
      'title', v_camp.title
    )
  );

  return jsonb_build_object(
    'ok', true,
    'campaign_id', v_camp.id,
    'status', 'published',
    'published_at', v_published_at,
    'changed', true
  );
end;
$$;

revoke all on function public.admin_clip_publish_campaign(uuid, text) from public, anon;
grant execute on function public.admin_clip_publish_campaign(uuid, text) to authenticated;

comment on function public.admin_clip_publish_campaign(uuid, text) is
  'PIN-gated publish, and the only resume path (a paused campaign is resumed by publishing it again). Re-checks every Phase 1 completeness precondition server-side with a specific invalid_* code, sets published_at exactly once and never moves it across pause/resume cycles, and appends one campaign.publish audit row in the same transaction. Publishing an already-published campaign is idempotent: {ok, unchanged:true} with no second audit row. Refuses a closed campaign.';

-- ----------------------------------------------------------------------------
-- 6. WRITE: pause (PIN)
--
-- State only and fully reversible: `published` -> `paused`, then back via
-- publish. Unlocks nothing and touches no money. Its effect on joins and
-- submissions lands with those functions in Phases 3 and 4.
-- ----------------------------------------------------------------------------
create or replace function public.admin_clip_pause_campaign(
  p_campaign_id uuid,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.clip_campaigns%rowtype;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  if v_camp.status = 'closed' then
    return jsonb_build_object('ok', false, 'error', 'campaign_closed');
  end if;

  -- Pausing a draft is a mistake, not a no-op: refuse it rather than silently
  -- succeeding, so the client can say what is wrong.
  if v_camp.status <> 'published' then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_published');
  end if;

  update public.clip_campaigns set status = 'paused' where id = v_camp.id;

  perform public.admin_audit(
    'campaign.pause',
    'clip_campaign',
    v_camp.id,
    jsonb_build_object(
      'from_status', v_camp.status,
      'status', 'paused',
      'title', v_camp.title
    )
  );

  return jsonb_build_object(
    'ok', true,
    'campaign_id', v_camp.id,
    'status', 'paused',
    'changed', true
  );
end;
$$;

revoke all on function public.admin_clip_pause_campaign(uuid, text) from public, anon;
grant execute on function public.admin_clip_pause_campaign(uuid, text) to authenticated;

comment on function public.admin_clip_pause_campaign(uuid, text) is
  'PIN-gated pause: published -> paused, reversible by publishing again. State only - unlocks nothing, moves no money and leaves published_at untouched. Appends one campaign.pause audit row in the same transaction. Refuses a non-published campaign with campaign_not_published and a closed campaign with campaign_closed.';

-- ----------------------------------------------------------------------------
-- 7. WRITE: delete (PIN)
--
-- Draft-only and empty-only, and a HARD delete - irreversible, which is why the
-- client uses the typed-input ConfirmDialog. Two independent reasons are
-- reported distinctly so the message can name the actual blocker:
--   non-draft status      -> campaign_not_deletable
--   any participation row -> campaign_not_deletable (has_participants)
--
-- The audit row is written BEFORE the delete, because after it the entity row
-- is gone; the audit log keeps the record, which is the whole point of auditing
-- a destructive action.
-- ----------------------------------------------------------------------------
create or replace function public.admin_clip_delete_campaign(
  p_campaign_id uuid,
  p_pin_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.clip_campaigns%rowtype;
  v_participants bigint;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select * into v_camp from public.clip_campaigns where id = p_campaign_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'campaign_not_found');
  end if;

  if v_camp.status <> 'draft' then
    return jsonb_build_object(
      'ok', false,
      'error', 'campaign_not_deletable',
      'reason', 'not_draft',
      'status', v_camp.status
    );
  end if;

  select count(*) into v_participants
  from public.clip_campaign_participants
  where campaign_id = p_campaign_id;

  if v_participants > 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'campaign_not_deletable',
      'reason', 'has_participants',
      'participant_count', v_participants
    );
  end if;

  -- Audit first: once the row is gone the title and budget only survive here.
  perform public.admin_audit(
    'campaign.delete',
    'clip_campaign',
    v_camp.id,
    jsonb_build_object(
      'title', v_camp.title,
      'status', v_camp.status,
      'budget_total', v_camp.budget_total,
      'payout_per_1k_views', v_camp.payout_per_1k_views,
      'created_at', v_camp.created_at
    )
  );

  delete from public.clip_campaigns where id = p_campaign_id;

  return jsonb_build_object('ok', true, 'campaign_id', p_campaign_id, 'changed', true);
end;
$$;

revoke all on function public.admin_clip_delete_campaign(uuid, text) from public, anon;
grant execute on function public.admin_clip_delete_campaign(uuid, text) to authenticated;

comment on function public.admin_clip_delete_campaign(uuid, text) is
  'PIN-gated hard delete of an EMPTY DRAFT campaign - irreversible, which is why the client requires a typed confirmation. Refuses a non-draft status and any participation, both as campaign_not_deletable with a distinct reason (not_draft / has_participants) so the message can name the blocker. Writes the campaign.delete audit row BEFORE the delete, since afterwards the title and budget survive only in the audit log.';

commit;
