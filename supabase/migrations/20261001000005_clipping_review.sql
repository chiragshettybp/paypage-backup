-- =============================================================================
-- PHASE 5 - ADMIN CLIP REVIEW QUEUE, CLAIM AND NON-MONEY DECISIONS
-- =============================================================================
-- RESULT
--   A campaign- and status-scoped review queue over submitted clips, a clip
--   detail read, and four review actions: claim, release, defer and reject.
--
--   This phase decides nothing about money. valid_views is never written,
--   clip_rewards is never inserted, ledger_entries is never touched and
--   budget_committed never moves. Approval, view entry and reward creation are
--   Phase 6/7/8. A clip rejected here releases nothing, because nothing was ever
--   committed for it.
--
--   CHECKLIST (deviation from the phase document, deliberate)
--   The phase document said the checklist columns already existed "from Phase 1"
--   and that Phase 5 would therefore need no schema change. They do not exist.
--   Phase 1 shipped `clip_reviews.verification`, an exact eight-boolean APPROVAL
--   checklist (url_opened ... views_counted) enforced by
--   clip_reviews_verification_keys_check, and no checklist columns on `clips`
--   at all. That eight-boolean object is Phase 7's approval gate and is left
--   completely untouched here: reusing it for a triage checklist would force a
--   partial object into a column that rejects partial objects, and would force
--   approve rows to carry answers to questions only a reviewer can answer.
--
--   So the triage checklist is added additively as clips.checklist (jsonb,
--   one entry per check: 'yes' | 'no' | 'na') plus clips.checklist_outcome
--   (text). Section 1 below. Two distinct checklist objects now exist and they
--   mean different things:
--     clips.checklist           reviewer triage, this phase, may be partial
--     clip_reviews.verification approval gate, Phase 7, must be complete
--
--   REJECTION REASONS (deviation from the phase document, deliberate)
--   The phase document asked for p_reason in {metadata, content} with an
--   optional note. Neither is reachable in the shipped schema:
--     clips_rejection_reason_check
--     clip_reviews_rejection_reason_check
--   both constrain the reason to the same eleven-value vocabulary that
--   docs/clippingfeature.md 9.4 defines, and clip_reviews_reject_shape_check
--   already requires a non-blank note on every reject row. Code and feature doc
--   outrank the phase document, so this phase uses the eleven reasons and
--   requires the note. The document's `rejection_note` has no `clips` column to
--   live in; the note is stored on the clip_reviews trail row, which is where
--   the creator already reads it (ClipReviewTrail renders review.note).
--
--   DEFERRAL (deviation from the phase document, deliberate)
--   Defer here means "cannot be judged yet", which is not the same thing as the
--   `deferred` status. `deferred` is a threshold-based rule from
--   docs/clippingfeature.md 14.2 and belongs to a later phase. So a defer in
--   this phase keeps status = 'pending', writes a `defer` trail row and an
--   audit row, and clears the claim. The clip returns to the queue.
--
--   CLAIMS AND THE `under_review` STATUS
--   Phase 5 never writes status = 'under_review'. `reviewer_id` is the active
--   review signal: claiming sets it, releasing clears it. A clip being worked
--   is therefore status = 'pending' AND reviewer_id IS NOT NULL, and that is
--   exactly what the queue's `in_review` statistic counts. The status stays
--   usable by the later threshold logic that owns it.
--
--   RESPONSE SHAPE
--   {ok, data, count} for the queue (the phase document's contract, plus a
--   `stats` object for the summary tiles) and {ok, clip, reviews} for the
--   detail read, matching clip_clip_history's envelope from Phase 4. The admin
--   API layer normalises `count` and the tiles into the shared Paged<T>.
--
-- AUTHORIZATION
--   Reads:  admin_clip_list_clips is admin-only. admin_clip_get_clip is admin
--           or the clip's own creator - the owning creator already reads their
--           clip through clip_clip_history, and someone else's clip id answers
--           `clip_not_found` rather than leaking its existence.
--   Writes: admin + a valid PIN before any row is touched, on all four actions.
--           The PIN token is a parameter held in React state only. It is never
--           written to localStorage, sessionStorage or the URL.
--
-- IDEMPOTENCY
--   claim:    re-claiming your own claim returns unchanged:true and writes no
--             second trail row.
--   release:  releasing an unclaimed clip returns unchanged:true.
--   reject:   rejecting an already-rejected clip returns unchanged:true and
--             writes no second trail row or audit row.
--   defer:    repeated defers are real events and each is recorded.
--
-- AUDIT
--   admin.clip.reject, admin.clip.defer (with the reason/note).
--   No audit row for claim or release: those are work-queue bookkeeping, and
--   the clip_reviews trail already records who did what and when.
--
-- REALITY
--   No URL is fetched or scraped. The checklist is judged by a human from what
--   is on screen. No reward, view count, ledger row or budget figure is read
--   from the client or written by this phase.
-- =============================================================================

-- ----------------------------------------------------------------------------
-- 1. SCHEMA: per-clip triage checklist
-- ----------------------------------------------------------------------------
-- Added to `clips` rather than `clip_reviews` because a checklist describes the
-- state of the clip under review, and the drawer re-opens on it after the
-- trail has moved on. The outcome is a derived summary kept alongside it so the
-- queue can filter on it without evaluating the object on every row.

alter table public.clips
  add column if not exists checklist jsonb,
  add column if not exists checklist_outcome text
    constraint clips_checklist_outcome_check
    check (checklist_outcome is null
           or checklist_outcome in ('not_reviewed','failed','passed','partial'));

comment on column public.clips.checklist is
  'Phase 5 reviewer triage checklist: one entry per check with value ''yes''|''no''|''na''. May be partial. Distinct from clip_reviews.verification, the complete eight-boolean approval gate.';

comment on column public.clips.checklist_outcome is
  'Server-derived summary of clips.checklist. Never accepted from a client: clip_checklist_outcome() computes it from the object and the campaign''s platforms.';

-- ----------------------------------------------------------------------------
-- 2. CHECKLIST HELPERS
-- ----------------------------------------------------------------------------
-- The expected item set is the four platform-independent checks plus one per
-- platform the campaign accepts, so a campaign running on Instagram and TikTok
-- is checked against those two and nothing else. Item ids are fixed strings so
-- both the client and the server name the same checks:
--
--   no_watermark, code_in_caption, publicly_visible, content_quality
--   platform_instagram, platform_youtube, platform_tiktok
--
-- Outcome rules, in order:
--   not_reviewed  nothing recorded, or an empty object
--   failed        at least one 'no'  (any hard failure dominates)
--   passed        every expected item answered, and at least one answer that is
--                 not 'na'
--   partial       anything else

create or replace function public.clip_checklist_is_valid(
  p_checklist jsonb,
  p_platforms text[]
)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_expected text[];
  v_key text;
  v_value text;
begin
  -- A caller that sends no checklist is not making a claim about one.
  if p_checklist is null then
    return true;
  end if;

  if jsonb_typeof(p_checklist) is distinct from 'object' then
    return false;
  end if;

  v_expected := array['no_watermark','code_in_caption','publicly_visible','content_quality']
    || array(select 'platform_' || platform
             from unnest(coalesce(p_platforms, '{}'::text[])) platform
             where platform is not null);

  for v_key, v_value in
    select e.key, e.value from jsonb_each_text(p_checklist) e
  loop
    if v_value not in ('yes','no','na') then
      return false;
    end if;
    if not (v_key = any (v_expected)) then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

-- The 'na' rule is the fiddly one. 'na' is a legitimate answer - a campaign on
-- TikTok has no caption to put a code in - so 'na' COUNTS as having answered its
-- item, otherwise a reviewer who correctly answered 'na' would be told they were
-- part-way through forever. But a checklist answered 'na' throughout has verified
-- nothing at all, so it cannot be 'passed' either. Hence two counts: entries
-- present, and entries that are not 'na'.
create or replace function public.clip_checklist_outcome(
  p_checklist jsonb,
  p_platforms text[]
)
returns text
language sql
immutable
set search_path = public
as $$
  with answered as (
    select
      count(*) as total,
      count(*) filter (where e.value <> 'na') as substantive
    from jsonb_each_text(p_checklist) e
  )
  select case
    when p_checklist is null
         or jsonb_typeof(p_checklist) is distinct from 'object'
         or p_checklist = '{}'::jsonb
      then 'not_reviewed'
    when exists (
      select 1 from jsonb_each_text(p_checklist) e where e.value = 'no'
    )
      then 'failed'
    when answered.total >= 4 + coalesce(cardinality(p_platforms), 0)
         and answered.substantive > 0
      then 'passed'
    else 'partial'
  end
  from answered;
$$;

comment on function public.clip_checklist_is_valid(jsonb, text[]) is
  'True when the triage checklist is an object whose every key is an expected item for the campaign''s platforms and whose every value is ''yes''|''no''|''na''. A null checklist is valid (nothing claimed).';

comment on function public.clip_checklist_outcome(jsonb, text[]) is
  'Derives ''not_reviewed''|''failed''|''passed''|''partial'' from a triage checklist and the campaign''s platforms. Pure and deterministic, so the outcome is never client-supplied.';

-- Persist a submitted checklist with its derived outcome. Called by every action
-- that can carry one, so validation and derivation cannot drift apart.
create or replace function public.clip_apply_checklist(
  p_clip_id uuid,
  p_checklist jsonb,
  p_platforms text[]
)
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_outcome text;
begin
  -- No checklist submitted: leave whatever is already stored alone.
  if p_checklist is null then
    select c.checklist_outcome into v_outcome
    from public.clips c where c.id = p_clip_id;
    return v_outcome;
  end if;

  if not public.clip_checklist_is_valid(p_checklist, p_platforms) then
    raise exception 'invalid_checklist' using errcode = '22023';
  end if;

  v_outcome := public.clip_checklist_outcome(p_checklist, p_platforms);

  update public.clips
  set checklist = p_checklist,
      checklist_outcome = v_outcome,
      updated_at = now()
  where id = p_clip_id;

  return v_outcome;
end;
$$;

comment on function public.clip_apply_checklist(uuid, jsonb, text[]) is
  'Validates a submitted triage checklist, derives its outcome and stores both on the clip. A null checklist leaves the stored one untouched. Returns the resulting outcome.';

-- ----------------------------------------------------------------------------
-- 3. READ: the review queue
-- ----------------------------------------------------------------------------
-- Ordering is the whole point of a work queue: everything still awaiting a
-- decision first, oldest submission at the top of it, id breaking ties so that
-- paging cannot show or skip a row between two reads. Reviewed clips keep
-- submitted_at order behind the pending block rather than being buried.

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
  v_limit   integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset  integer := greatest(coalesce(p_offset, 0), 0);
  v_search  text    := btrim(coalesce(p_search, ''));
  v_pattern text;
  v_rows    jsonb;
  v_stats   jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Every filter is validated against its closed vocabulary rather than being
  -- passed through, so a hand-edited value is rejected instead of silently
  -- matching nothing.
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

  -- LIKE metacharacters in a search box are typed by users, so they are escaped
  -- rather than interpreted: searching for "50%" must not become a wildcard.
  if v_search <> '' then
    v_pattern := '%'
      || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_')
      || '%';
  end if;

  -- Summary tiles are counted over the campaign scope only. Applying the status
  -- or platform filter to them would make every tile show the number the admin
  -- had already filtered down to, which is not what a tile is for.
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
  'Admin review queue over submitted clips. Filters by campaign, status, platform, checklist outcome, claim and free-text search; pending clips sort first, oldest first. Returns {ok, data, count, stats} where stats counts the campaign scope for the summary tiles. Never reads or writes money.';

-- ----------------------------------------------------------------------------
-- 4. READ: one clip with its trail
-- ----------------------------------------------------------------------------
-- Admin-or-own. The creator branch returns nothing the owning creator cannot
-- already read through clip_clip_history, and another creator's clip id answers
-- `clip_not_found` so this entry point cannot be used to probe for ids.
--
-- The trail comes back oldest first, which is both the order it was written in
-- and the order clip_clip_history uses. An admin view that wants recency
-- reverses it; the database does not pick for them.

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
  'One clip with its full append-only trail, oldest first. Admin, or the clip''s own creator. Another creator''s clip id answers clip_not_found. Read-only: writes nothing and decides nothing.';

-- ----------------------------------------------------------------------------
-- 5. CLAIM
-- ----------------------------------------------------------------------------
-- A claim is a soft, advisory lock. It is a reviewer_id on the row plus one
-- trail row, so it survives a refresh and is visible to the other admins, and it
-- costs nothing when the admin walks away. There is no admin audit row: the
-- trail row already says who claimed it and when, and a claim is not a decision.

create or replace function public.admin_clip_claim_clip(
  p_clip_id uuid,
  p_pin_token text,
  p_checklist jsonb default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip public.clips%rowtype;
  v_platforms text[];
  v_outcome text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- The row lock is taken before the claim state is read, so two admins hitting
  -- claim at the same moment serialise here instead of both believing they won.
  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  if v_clip.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  if v_clip.reviewer_id is not null and v_clip.reviewer_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'already_claimed');
  end if;

  select platforms into v_platforms
  from public.clip_campaigns where id = v_clip.campaign_id;

  v_outcome := public.clip_apply_checklist(p_clip_id, p_checklist, v_platforms);

  -- Already mine: unchanged, and no second trail row for the same claim.
  if v_clip.reviewer_id = auth.uid() then
    return jsonb_build_object(
      'ok', true,
      'claimed', true,
      'unchanged', true,
      'review_started_at', v_clip.review_started_at,
      'checklist_outcome', v_outcome
    );
  end if;

  -- status stays 'pending'. reviewer_id is the active-review signal; see the
  -- header note on why this phase never writes 'under_review'.
  update public.clips
  set reviewer_id = auth.uid(),
      review_started_at = coalesce(review_started_at, now()),
      updated_at = now()
  where id = p_clip_id;

  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'claim'
  );

  return jsonb_build_object(
    'ok', true,
    'claimed', true,
    'unchanged', false,
    'review_started_at', coalesce(v_clip.review_started_at, now()),
    'checklist_outcome', v_outcome
  );
end;
$$;

comment on function public.admin_clip_claim_clip(uuid, text, jsonb) is
  'Admin soft-claims a pending clip for review. PIN-gated. Sets reviewer_id, leaves status=pending, writes one claim trail row and no audit row. Re-claiming your own claim returns unchanged:true.';

-- ----------------------------------------------------------------------------
-- 6. RELEASE
-- ----------------------------------------------------------------------------
-- Lets another admin pick the clip up. Like claim, it is trail-only: a release
-- changes nothing about the clip's fate and would drown the audit log.

create or replace function public.admin_clip_release_clip(
  p_clip_id uuid,
  p_pin_token text,
  p_checklist jsonb default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip public.clips%rowtype;
  v_platforms text[];
  v_outcome text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- A clip past its decision has nothing left to release. Rejecting is the
  -- point where the claim stops being about work in progress.
  if v_clip.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  if v_clip.reviewer_id is null then
    return jsonb_build_object('ok', true, 'unchanged', true);
  end if;

  if v_clip.reviewer_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'already_claimed');
  end if;

  select platforms into v_platforms
  from public.clip_campaigns where id = v_clip.campaign_id;

  v_outcome := public.clip_apply_checklist(p_clip_id, p_checklist, v_platforms);

  -- review_started_at is deliberately kept: it records when this round of
  -- review began, which is still true history once the claim is dropped.
  update public.clips
  set reviewer_id = null,
      updated_at = now()
  where id = p_clip_id;

  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'release'
  );

  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'checklist_outcome', v_outcome
  );
end;
$$;

comment on function public.admin_clip_release_clip(uuid, text, jsonb) is
  'Admin drops their own claim on a pending clip so someone else can take it. PIN-gated. Clears reviewer_id, writes one release trail row and no audit row. Releasing an unclaimed clip returns unchanged:true.';

-- ----------------------------------------------------------------------------
-- 7. DEFER
-- ----------------------------------------------------------------------------
-- "Cannot judge this yet" - no code, or the video is not viewable yet, or the
-- brief is ambiguous. status stays 'pending' and the clip goes back in the queue;
-- the trail and the audit row are what makes the delay explainable later.
-- The note is required because a deferral with no stated reason is not
-- something the next admin can act on.
--
-- reviewed_by / reviewed_at are left null: nothing was decided.

create or replace function public.admin_clip_defer_clip(
  p_clip_id uuid,
  p_note text,
  p_pin_token text,
  p_checklist jsonb default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip public.clips%rowtype;
  v_platforms text[];
  v_note text := btrim(coalesce(p_note, ''));
  v_outcome text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_note = '' or char_length(v_note) > 1000 then
    raise exception 'invalid_note' using errcode = '22023';
  end if;

  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  if v_clip.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  select platforms into v_platforms
  from public.clip_campaigns where id = v_clip.campaign_id;

  v_outcome := public.clip_apply_checklist(p_clip_id, p_checklist, v_platforms);

  update public.clips
  set reviewer_id = null,
      updated_at = now()
  where id = p_clip_id;

  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action, note
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'defer', v_note
  );

  perform public.admin_audit(
    'admin.clip.defer',
    'clips',
    p_clip_id,
    jsonb_build_object(
      'campaign_id', v_clip.campaign_id,
      'note', v_note,
      'checklist_outcome', v_outcome
    )
  );

  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'status', 'pending',
    'checklist_outcome', v_outcome
  );
end;
$$;

comment on function public.admin_clip_defer_clip(uuid, text, text, jsonb) is
  'Admin defers a pending clip as not-yet-judgeable. PIN-gated. Keeps status=pending, clears the claim, writes a defer trail row and an admin.clip.defer audit row with a required note. Never approves and never writes money.';

-- ----------------------------------------------------------------------------
-- 8. REJECT
-- ----------------------------------------------------------------------------
-- The one terminal decision this phase can reach. Rejection releases nothing
-- because this phase never committed anything: no clip_rewards row exists, no
-- ledger entry was made and budget_committed never moved. The creator sees the
-- reason and the note on their clip immediately, because the trail is what they
-- read.
--
-- The reason vocabulary and the mandatory note come from the shipped
-- constraints and docs/clippingfeature.md 9.4, not from this phase's document -
-- see the header note.

create or replace function public.admin_clip_reject_clip(
  p_clip_id uuid,
  p_reason text,
  p_note text,
  p_pin_token text,
  p_checklist jsonb default null
)
returns jsonb
language plpgsql
security definer
volatile
set search_path = public
as $$
declare
  v_clip public.clips%rowtype;
  v_platforms text[];
  v_reason text := btrim(coalesce(p_reason, ''));
  v_note text := btrim(coalesce(p_note, ''));
  v_outcome text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if not public.admin_token_valid(p_pin_token) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_reason not in (
       'content_mismatch','wrong_platform','code_missing','code_mismatch',
       'ownership_mismatch','requirements_not_met','invalid_link',
       'duplicate_submission','views_not_verifiable','low_quality',
       'unrelated_content'
     ) then
    raise exception 'invalid_rejection_reason' using errcode = '22023';
  end if;

  -- clip_reviews_reject_shape_check already refuses a blank note; catching it
  -- here turns an opaque constraint violation into a named validation error.
  if v_note = '' or char_length(v_note) > 1000 then
    raise exception 'invalid_note' using errcode = '22023';
  end if;

  select * into v_clip
  from public.clips
  where id = p_clip_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'clip_not_found');
  end if;

  -- Re-rejecting a rejected clip is a no-op, not a second verdict: the trail
  -- must keep exactly one reject row per rejection so it stays readable as a
  -- history of what actually happened.
  if v_clip.status = 'rejected' then
    return jsonb_build_object(
      'ok', true,
      'unchanged', true,
      'status', 'rejected',
      'rejection_reason', v_clip.rejection_reason,
      'checklist_outcome', v_clip.checklist_outcome
    );
  end if;

  if v_clip.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  select platforms into v_platforms
  from public.clip_campaigns where id = v_clip.campaign_id;

  v_outcome := public.clip_apply_checklist(p_clip_id, p_checklist, v_platforms);

  -- reviewer_id must be cleared: clips_claim_cleared_check forbids a claim
  -- surviving a terminal decision, and a rejected clip is terminal.
  update public.clips
  set status = 'rejected',
      rejection_reason = v_reason,
      reviewer_id = null,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  where id = p_clip_id;

  insert into public.clip_reviews (
    clip_id, campaign_id, creator_id, admin_id, action, rejection_reason, note
  ) values (
    p_clip_id, v_clip.campaign_id, v_clip.creator_id, auth.uid(), 'reject', v_reason, v_note
  );

  perform public.admin_audit(
    'admin.clip.reject',
    'clips',
    p_clip_id,
    jsonb_build_object(
      'campaign_id', v_clip.campaign_id,
      'reason', v_reason,
      'note', v_note,
      'checklist_outcome', v_outcome
    )
  );

  return jsonb_build_object(
    'ok', true,
    'unchanged', false,
    'status', 'rejected',
    'rejection_reason', v_reason,
    'checklist_outcome', v_outcome
  );
end;
$$;

comment on function public.admin_clip_reject_clip(uuid, text, text, text, jsonb) is
  'Admin rejects a pending clip with one of the eleven documented reasons and a required note. PIN-gated. Sets status=rejected, clears the claim, writes a reject trail row and an admin.clip.reject audit row. Releases no money because none was committed.';

-- ----------------------------------------------------------------------------
-- 9. GRANTS
-- ----------------------------------------------------------------------------
-- Nothing here is executable by anon. The queue is admin-only; the detail read
-- is additionally reachable by the clip's own creator, and it returns only what
-- clip_clip_history already returns for that creator.
--
-- The checklist helpers stay internal: they exist so validation and derivation
-- cannot drift between the four write paths, and no client needs to call them.
-- clip_checklist_outcome is pure and immutable, but it is not granted because
-- nothing should be deriving outcomes outside the database.

revoke all on function public.clip_checklist_is_valid(jsonb, text[]) from public, anon;
revoke all on function public.clip_checklist_outcome(jsonb, text[]) from public, anon;
revoke all on function public.clip_apply_checklist(uuid, jsonb, text[]) from public, anon;

revoke all on function public.admin_clip_list_clips(uuid, text, text, text, text, text, integer, integer) from public, anon;
revoke all on function public.admin_clip_get_clip(uuid) from public, anon;
revoke all on function public.admin_clip_claim_clip(uuid, text, jsonb) from public, anon;
revoke all on function public.admin_clip_release_clip(uuid, text, jsonb) from public, anon;
revoke all on function public.admin_clip_defer_clip(uuid, text, text, jsonb) from public, anon;
revoke all on function public.admin_clip_reject_clip(uuid, text, text, text, jsonb) from public, anon;

grant execute on function public.admin_clip_list_clips(uuid, text, text, text, text, text, integer, integer) to authenticated;
grant execute on function public.admin_clip_get_clip(uuid) to authenticated;
grant execute on function public.admin_clip_claim_clip(uuid, text, jsonb) to authenticated;
grant execute on function public.admin_clip_release_clip(uuid, text, jsonb) to authenticated;
grant execute on function public.admin_clip_defer_clip(uuid, text, text, jsonb) to authenticated;
grant execute on function public.admin_clip_reject_clip(uuid, text, text, text, jsonb) to authenticated;
