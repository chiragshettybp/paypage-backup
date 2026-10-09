-- ============================================================================
-- Clipping: repair the campaign banner URL pattern (defect shipped in Phases 1-2)
--
-- The failure
-- -----------
-- Three places validate a campaign banner against
--
--     ^https://[a-z0-9.-]+\.supabase\.co/object/public/clip-banners/
--
-- which is not the URL Supabase Storage hands out. `getPublicUrl` returns
--
--     https://<ref>.supabase.co/storage/v1/object/public/<bucket>/<path>
--
-- and `publicPathFromUrl()` in src/lib/api.ts splits on that same
-- `/storage/v1/object/public/<bucket>/` marker. ClipBannerUploader uploads into
-- the `clip-banners` bucket and hands the returned URL to the form, so every
-- uploaded banner was rejected by the client-side mirror as "not uploaded from
-- this app" - and had it reached the server, `admin_clip_create_campaign` would
-- have answered `invalid_banner_url` and the table constraint would have
-- refused the row. A campaign with a banner could not be created at all.
--
-- The repair
-- ----------
-- Correct the pattern to include `/storage/v1/`, in the places that are still
-- authoritative on the deployed database: the table constraint, plus the two
-- campaign write RPCs (the pattern is embedded in their bodies, so they are
-- re-created verbatim with only that token changed).
--
-- Migrations 20261001000001 and 20261001000002 are NOT edited. Both are
-- already recorded in `supabase_migrations.schema_migrations`, so changing them
-- would alter the files without altering the deployed database and would make
-- the next reader trust a file that never ran. The corrected pattern is also
-- what `src/lib/constants.ts` (CLIP_LIMITS.bannerUrlPattern) mirrors.
--
-- Idempotent: safe to run repeatedly.
-- ============================================================================

alter table public.clip_campaigns
  drop constraint if exists clip_campaigns_banner_url_check;

alter table public.clip_campaigns
  add constraint clip_campaigns_banner_url_check
    check (banner_url is null
           or banner_url ~ '^https://[a-z0-9.-]+\.supabase\.co/storage/v1/object/public/clip-banners/');

comment on constraint clip_campaigns_banner_url_check on public.clip_campaigns is
  'banner_url must be a public URL of this project''s clip-banners storage bucket: https://<ref>.supabase.co/storage/v1/object/public/clip-banners/<path>, which is the exact shape getPublicUrl() returns.';

-- ----------------------------------------------------------------------------
-- admin_clip_create_campaign - identical body, corrected banner pattern only.
-- Re-creating rather than patching: the pattern is embedded in the function,
-- and CREATE OR REPLACE keeps the existing grants (same signature, same OID).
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
       !~ '^https://[a-z0-9.-]+\.supabase\.co/storage/v1/object/public/clip-banners/' then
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

-- ----------------------------------------------------------------------------
-- admin_clip_update_campaign - identical body, corrected banner pattern only.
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

-- The client mirror of this pattern is CLIP_LIMITS.bannerUrlPattern in
-- src/lib/constants.ts, and docs/clippingfeature.md documents the same shape.
-- Keep the three in step: a banner accepted by the app must be accepted here.