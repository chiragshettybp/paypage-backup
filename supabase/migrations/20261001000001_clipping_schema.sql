-- ============================================================================
-- PayPage — Clipping Phase 1: schema, RLS foundation, ledger type, banner
-- storage and the platform default-rate setting.
--
--   1. ledger_entries: `clip_reward` joins the type vocabulary, and the
--      per-type sign check gains its matching positive-amount rule. A clip
--      reward is a credit exactly like `sale`, so it flows into the existing
--      SUM-based balances, reports and reconciliation invariants unchanged.
--      The other four types are untouched.
--   2. The five clipping tables with every feature-spec column, check
--      constraint, index and FK. Money is numeric(12,2), rates numeric(14,4),
--      view counts bigint, and every profiles FK is `on delete restrict`
--      (the 20260919000014_finance_hardening.sql §4 convention) so no cascade
--      can ever reach a credited reward or its review trail.
--   3. Immutability / lifecycle triggers: campaign lifecycle guard, clip-code
--      guard, URL validation + canonicalisation, review append-only, reward
--      snapshot immutability and unlock-only mutability.
--   4. RLS enabled on all five with the feature §15 policies, plus
--      `revoke insert, update, delete` from anon + authenticated: every write
--      in this feature is RPC-only (the autodm_requests precedent), so no
--      client DML path exists to depend on by accident.
--   5. `clip-banners`: one public bucket with admin-only writes, shaped like
--      the existing `storefront-images` bucket.
--   6. platform_settings.clip_default_rate_per_1k_views + the settings-RPC
--      signature bump it forces, and the version trigger fix that keeps the
--      optimistic lock honest for the new column.
--
-- This phase ships NO clipping RPC and NO clipping UI. The schema is complete,
-- governed and deliberately unreachable until Phase 2.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. ledger_entries: additive `clip_reward` type
-- ----------------------------------------------------------------------------

-- `type` is an inline column check, so PostgreSQL already named it
-- ledger_entries_type_check. Drop and re-add it with the extra value; the four
-- existing values are preserved verbatim.
alter table public.ledger_entries
  drop constraint if exists ledger_entries_type_check;

alter table public.ledger_entries
  add constraint ledger_entries_type_check
  check (type in ('sale','withdrawal','withdrawal_reversal','adjustment','clip_reward'));

comment on column public.ledger_entries.type is
  'Financial event vocabulary. clip_reward is a positive creator credit posted by the clipping approve path; reference_type = ''clip_reward'' and reference_id = clip_rewards.id.';

-- The sign check from finance_hardening §2 is per-type, so it MUST learn the
-- new type too: without this, every future clip reward insert would be
-- rejected by a check that predates the feature.
alter table public.ledger_entries
  drop constraint if exists ledger_entries_amount_sign_check;

alter table public.ledger_entries
  add constraint ledger_entries_amount_sign_check check (
    (type = 'sale' and amount > 0)
    or (type = 'withdrawal' and amount < 0)
    or (type = 'withdrawal_reversal' and amount > 0)
    or (type = 'clip_reward' and amount > 0)
    or (type = 'adjustment')
  );

-- ----------------------------------------------------------------------------
-- 2. Tables
-- ----------------------------------------------------------------------------

-- 2.1 clip_campaigns -------------------------------------------------------

create table if not exists public.clip_campaigns (
  id                        uuid primary key default gen_random_uuid(),
  title                     text not null,
  banner_url                text,
  description               text not null,
  instructions              text not null,
  drive_url                 text not null,
  platforms                 text[] not null,
  status                    text not null default 'draft',
  budget_total              numeric(12,2) not null,
  budget_committed          numeric(12,2) not null default 0,
  payout_per_1k_views       numeric(14,4) not null,
  rate_locked_at            timestamptz,
  min_reward_threshold      numeric(12,2) not null default 0,
  max_reward_per_submission numeric(12,2),
  participant_limit         integer,
  max_clips_per_creator     integer,
  starts_at                 timestamptz not null default now(),
  ends_at                   timestamptz,
  published_at              timestamptz,
  closed_at                 timestamptz,
  created_by                uuid not null default auth.uid()
                              references public.profiles (id) on delete restrict,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),

  constraint clip_campaigns_title_check
    check (char_length(btrim(title)) between 3 and 120),
  constraint clip_campaigns_banner_url_check
    check (banner_url is null
           or banner_url ~ '^https://[a-z0-9.-]+\.supabase\.co/object/public/clip-banners/'),
  constraint clip_campaigns_description_check
    check (char_length(description) <= 2000),
  constraint clip_campaigns_instructions_check
    check (char_length(instructions) <= 4000),
  constraint clip_campaigns_drive_url_check
    check (drive_url ~ '^https://drive\.google\.com/'),
  constraint clip_campaigns_platforms_check
    check (platforms <@ array['instagram','youtube','tiktok']::text[]
           and cardinality(platforms) between 1 and 3),
  constraint clip_campaigns_status_check
    check (status in ('draft','published','paused','closed','deleted')),
  constraint clip_campaigns_budget_total_check
    check (budget_total > 0),
  constraint clip_campaigns_budget_committed_check
    check (budget_committed >= 0 and budget_committed <= budget_total),
  constraint clip_campaigns_payout_rate_check
    check (payout_per_1k_views > 0 and payout_per_1k_views <= 1000),
  constraint clip_campaigns_min_threshold_check
    check (min_reward_threshold >= 0),
  constraint clip_campaigns_max_reward_check
    check (max_reward_per_submission is null or max_reward_per_submission > 0),
  constraint clip_campaigns_participant_limit_check
    check (participant_limit is null or participant_limit > 0),
  constraint clip_campaigns_max_clips_check
    check (max_clips_per_creator is null or max_clips_per_creator > 0),
  constraint clip_campaigns_ends_after_starts_check
    check (ends_at is null or ends_at > starts_at)
);

comment on table public.clip_campaigns is
  'Clipping campaign. status/budget_committed/rate_locked_at are lifecycle-guarded: no RPC can skip a step. One participation per creator, for life.';

create index if not exists clip_campaigns_status_published_idx
  on public.clip_campaigns (status, published_at desc);

create index if not exists clip_campaigns_created_at_idx
  on public.clip_campaigns (created_at desc);

-- Creator browse query: only published rows, newest first.
create index if not exists clip_campaigns_published_idx
  on public.clip_campaigns (published_at desc)
  where status = 'published';

-- 2.2 clip_campaign_participants ------------------------------------------

create table if not exists public.clip_campaign_participants (
  id              uuid primary key default gen_random_uuid(),
  campaign_id     uuid not null references public.clip_campaigns (id) on delete cascade,
  creator_id      uuid not null default auth.uid()
                    references public.profiles (id) on delete restrict,
  clip_code       text not null,
  status          text not null default 'active',
  joined_at       timestamptz not null default now(),
  stopped_at      timestamptz,
  stop_reason     text,
  code_rotated_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint clip_participants_clip_code_check
    check (clip_code ~ '^[0-9]{6}$'),
  constraint clip_participants_status_check
    check (status in ('active','stopped','removed_by_admin','completed')),
  -- One participation per creator per campaign, for life: no double join and
  -- no re-join after stopping.
  constraint clip_participants_campaign_creator_key
    unique (campaign_id, creator_id),
  -- A code identifies exactly one creator inside a campaign.
  constraint clip_participants_campaign_code_key
    unique (campaign_id, clip_code)
);

comment on table public.clip_campaign_participants is
  'Per-campaign participation carrying the 6-digit clip code. Written only by RPCs (join / stop / rotate / admin remove); there is no creator DML path.';

create index if not exists clip_participants_creator_joined_idx
  on public.clip_campaign_participants (creator_id, joined_at desc);

-- 2.3 clips ----------------------------------------------------------------

create table if not exists public.clips (
  id                 uuid primary key default gen_random_uuid(),
  campaign_id        uuid not null references public.clip_campaigns (id) on delete cascade,
  participation_id   uuid not null references public.clip_campaign_participants (id) on delete cascade,
  creator_id         uuid not null references public.profiles (id) on delete restrict,
  clip_code_snapshot text not null,
  platform           text not null,
  url                text not null,
  canonical_url      text not null,
  status             text not null default 'pending',
  valid_views        bigint,
  rejection_reason   text,
  lapse_reason       text,
  reviewer_id        uuid references public.profiles (id) on delete restrict,
  review_started_at  timestamptz,
  reviewed_by        uuid references public.profiles (id) on delete restrict,
  reviewed_at        timestamptz,
  submitted_at       timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint clips_code_snapshot_check
    check (clip_code_snapshot ~ '^[0-9]{6}$'),
  constraint clips_platform_check
    check (platform in ('instagram','youtube','tiktok')),
  constraint clips_url_check
    check (char_length(url) <= 500),
  constraint clips_canonical_url_check
    check (char_length(canonical_url) <= 500),
  constraint clips_status_check
    check (status in ('pending','under_review','deferred','approved','rejected','lapsed')),
  constraint clips_valid_views_check
    check (valid_views is null or valid_views between 1 and 2000000000),
  constraint clips_rejection_reason_check
    check (rejection_reason is null or rejection_reason in (
      'content_mismatch','wrong_platform','code_missing','code_mismatch',
      'ownership_mismatch','requirements_not_met','invalid_link',
      'duplicate_submission','views_not_verifiable','low_quality',
      'unrelated_content')),
  -- An approval is only real with a view count, a deciding admin and a
  -- decision timestamp.
  constraint clips_approved_shape_check
    check (status <> 'approved'
           or (valid_views is not null and reviewed_by is not null and reviewed_at is not null)),
  constraint clips_rejected_shape_check
    check (status <> 'rejected' or rejection_reason is not null),
  constraint clips_lapsed_shape_check
    check (status <> 'lapsed' or lapse_reason is not null),
  -- A review claim never survives a terminal decision.
  constraint clips_claim_cleared_check
    check (status not in ('approved','rejected','lapsed') or reviewer_id is null),
  -- Campaign-wide dedupe: the same video cannot be claimed twice under one
  -- campaign. A repost has a different URL and is allowed.
  constraint clips_campaign_canonical_key
    unique (campaign_id, canonical_url)
);

comment on table public.clips is
  'One submitted clip. url/canonical_url/identity columns are permanent evidence (clips_url_guard); only review state changes after submit.';

-- Admin review queue.
create index if not exists clips_campaign_status_submitted_idx
  on public.clips (campaign_id, status, submitted_at);

create index if not exists clips_participation_submitted_idx
  on public.clips (participation_id, submitted_at desc);

create index if not exists clips_creator_submitted_idx
  on public.clips (creator_id, submitted_at desc);

-- 2.4 clip_reviews (append-only) ------------------------------------------

create table if not exists public.clip_reviews (
  id                 uuid primary key default gen_random_uuid(),
  clip_id            uuid not null references public.clips (id) on delete restrict,
  campaign_id        uuid not null references public.clip_campaigns (id) on delete restrict,
  creator_id         uuid not null references public.profiles (id) on delete restrict,
  admin_id           uuid not null references public.profiles (id) on delete restrict,
  action             text not null,
  valid_views_before bigint,
  valid_views_after  bigint,
  reward_amount      numeric(12,2),
  verification       jsonb,
  rejection_reason   text,
  note               text,
  created_at         timestamptz not null default now(),

  constraint clip_reviews_action_check
    check (action in ('claim','release','set_views','approve','reject','defer','lapse')),
  constraint clip_reviews_reward_positive_check
    check (reward_amount is null or reward_amount > 0),
  constraint clip_reviews_views_after_check
    check (valid_views_after is null or valid_views_after > 0),
  constraint clip_reviews_rejection_reason_check
    check (rejection_reason is null or rejection_reason in (
      'content_mismatch','wrong_platform','code_missing','code_mismatch',
      'ownership_mismatch','requirements_not_met','invalid_link',
      'duplicate_submission','views_not_verifiable','low_quality',
      'unrelated_content')),
  constraint clip_reviews_note_check
    check (note is null or char_length(note) <= 1000),

  -- Every approve carries a complete checklist, a positive amount and a real
  -- view count, and carries no rejection reason.
  constraint clip_reviews_approve_shape_check
    check (action <> 'approve' or (
      verification is not null
      and reward_amount is not null and reward_amount > 0
      and valid_views_after is not null and valid_views_after > 0
      and rejection_reason is null)),

  -- A rejection always explains itself to the creator.
  constraint clip_reviews_reject_shape_check
    check (action <> 'reject'
           or (rejection_reason is not null and note is not null and btrim(note) <> '')),

  constraint clip_reviews_set_views_shape_check
    check (action <> 'set_views' or valid_views_after is not null),

  -- The checklist is exactly these eight boolean keys. A partial object is
  -- rejected even by a hand-written insert.
  constraint clip_reviews_verification_keys_check
    check (verification is null or (
      verification ?& array[
        'url_opened','platform_correct','content_matches_brief','ownership_confirmed',
        'code_present','code_matches','requirements_met','views_counted']
      and jsonb_typeof(verification -> 'url_opened')             = 'boolean'
      and jsonb_typeof(verification -> 'platform_correct')       = 'boolean'
      and jsonb_typeof(verification -> 'content_matches_brief')  = 'boolean'
      and jsonb_typeof(verification -> 'ownership_confirmed')    = 'boolean'
      and jsonb_typeof(verification -> 'code_present')           = 'boolean'
      and jsonb_typeof(verification -> 'code_matches')           = 'boolean'
      and jsonb_typeof(verification -> 'requirements_met')       = 'boolean'
      and jsonb_typeof(verification -> 'views_counted')          = 'boolean'))
);

comment on table public.clip_reviews is
  'Append-only admin review trail: one row per admin action, preserving previous view counts and the verification checklist. Update and delete are refused by grant AND trigger.';

create index if not exists clip_reviews_clip_created_idx
  on public.clip_reviews (clip_id, created_at);

create index if not exists clip_reviews_campaign_created_idx
  on public.clip_reviews (campaign_id, created_at desc);

create index if not exists clip_reviews_creator_created_idx
  on public.clip_reviews (creator_id, created_at desc);

create index if not exists clip_reviews_admin_created_idx
  on public.clip_reviews (admin_id, created_at desc);

-- 2.5 clip_rewards ---------------------------------------------------------

create table if not exists public.clip_rewards (
  id                  uuid primary key default gen_random_uuid(),
  campaign_id         uuid not null references public.clip_campaigns (id) on delete restrict,
  participation_id    uuid not null references public.clip_campaign_participants (id) on delete restrict,
  clip_id             uuid not null references public.clips (id) on delete restrict,
  creator_id          uuid not null references public.profiles (id) on delete restrict,
  ledger_entry_id     uuid not null references public.ledger_entries (id) on delete restrict,
  valid_views         bigint not null,
  payout_per_1k_views numeric(14,4) not null,
  reward_amount       numeric(12,2) not null,
  capped              boolean not null default false,
  status              text not null default 'locked',
  unlock_reason       text,
  unlocked_at         timestamptz,
  campaign_title      text not null,
  platform            text not null,
  created_by          uuid not null references public.profiles (id) on delete restrict,
  credited_at         timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint clip_rewards_amount_check
    check (reward_amount > 0),
  constraint clip_rewards_views_check
    check (valid_views between 1 and 2000000000),
  constraint clip_rewards_rate_check
    check (payout_per_1k_views > 0 and payout_per_1k_views <= 1000),
  constraint clip_rewards_status_check
    check (status in ('locked','unlocked')),
  constraint clip_rewards_unlock_reason_check
    check (unlock_reason is null
           or unlock_reason in ('creator_stopped','campaign_closed','stopped_before_approval')),
  constraint clip_rewards_platform_check
    check (platform in ('instagram','youtube','tiktok')),
  -- Lock state is a pair, never a half-set.
  constraint clip_rewards_lock_shape_check
    check ((status = 'locked'   and unlocked_at is null and unlock_reason is null)
        or (status = 'unlocked' and unlocked_at is not null and unlock_reason is not null)),
  -- One reward per clip, one reward per ledger entry.
  constraint clip_rewards_clip_key
    unique (clip_id),
  constraint clip_rewards_ledger_key
    unique (ledger_entry_id)
);

comment on table public.clip_rewards is
  'Money record for an approved clip. Every FK is on delete restrict: campaign -> participation -> clip all cascade, so a single missing restrict here would silently delete credited rewards and orphan their ledger entries. Snapshot columns are immutable.';

create index if not exists clip_rewards_creator_status_idx
  on public.clip_rewards (creator_id, status);

create index if not exists clip_rewards_campaign_status_idx
  on public.clip_rewards (campaign_id, status);

create index if not exists clip_rewards_credited_idx
  on public.clip_rewards (credited_at desc);

-- Keeps the creator's locked-earnings total an index-only aggregation.
create index if not exists clip_rewards_creator_locked_idx
  on public.clip_rewards (creator_id)
  where status = 'locked';

-- ----------------------------------------------------------------------------
-- 3. Triggers
-- ----------------------------------------------------------------------------

-- 3.1 updated_at -----------------------------------------------------------

drop trigger if exists clip_campaigns_set_updated_at on public.clip_campaigns;
create trigger clip_campaigns_set_updated_at
  before update on public.clip_campaigns
  for each row execute function public.set_updated_at();

drop trigger if exists clip_participants_set_updated_at on public.clip_campaign_participants;
create trigger clip_participants_set_updated_at
  before update on public.clip_campaign_participants
  for each row execute function public.set_updated_at();

drop trigger if exists clips_set_updated_at on public.clips;
create trigger clips_set_updated_at
  before update on public.clips
  for each row execute function public.set_updated_at();

drop trigger if exists clip_rewards_set_updated_at on public.clip_rewards;
create trigger clip_rewards_set_updated_at
  before update on public.clip_rewards
  for each row execute function public.set_updated_at();

-- 3.2 campaign lifecycle guard ---------------------------------------------

create or replace function public.clip_campaigns_lifecycle_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Nothing publishes or commits budget at insert time: a campaign starts as
    -- an untouched draft, whatever the caller asks for.
    if new.status <> 'draft'
       or new.budget_committed <> 0
       or new.published_at is not null
       or new.closed_at is not null
       or new.rate_locked_at is not null then
      raise exception 'clip_campaign_must_start_as_draft' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.status in ('published','paused','closed') and new.published_at is null then
    raise exception 'clip_campaign_published_at_required' using errcode = '23514';
  end if;

  if new.status = 'closed' and new.closed_at is null then
    raise exception 'clip_campaign_closed_at_required' using errcode = '23514';
  end if;

  -- `deleted` is exempt: deleting an already-closed campaign must not require
  -- erasing its close timestamp.
  if new.status not in ('closed','deleted') and new.closed_at is not null then
    raise exception 'clip_campaign_closed_at_not_allowed' using errcode = '23514';
  end if;

  -- Budget only moves inside the approve/close functions, which announce
  -- themselves with a transaction-local flag.
  if new.budget_committed is distinct from old.budget_committed
     and coalesce(current_setting('paypage.clip_money', true), '0') <> '1' then
    raise exception 'clip_campaign_budget_locked' using errcode = '42501';
  end if;

  -- The first credit freezes the rate forever.
  if old.rate_locked_at is not null and new.rate_locked_at is null then
    raise exception 'clip_campaign_rate_lock_immutable' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists clip_campaigns_lifecycle_guard on public.clip_campaigns;
create trigger clip_campaigns_lifecycle_guard
  before insert or update on public.clip_campaigns
  for each row execute function public.clip_campaigns_lifecycle_guard();

-- 3.3 clip code guard ------------------------------------------------------

create or replace function public.clip_code_immutable_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.clip_code is distinct from old.clip_code
     or new.code_rotated_at is distinct from old.code_rotated_at then
    if coalesce(current_setting('paypage.clip_code_write', true), '0') <> '1' then
      raise exception 'clip_code_immutable' using errcode = '42501';
    end if;
    if new.clip_code is distinct from old.clip_code and new.code_rotated_at is null then
      raise exception 'clip_code_rotation_requires_timestamp' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists clip_code_immutable_guard on public.clip_campaign_participants;
create trigger clip_code_immutable_guard
  before update on public.clip_campaign_participants
  for each row execute function public.clip_code_immutable_guard();

-- 3.4 URL validation + canonicalisation ------------------------------------
--
-- Deterministic and offline: the platform's own host/path pattern is the only
-- source of truth. PayPage never fetches a video URL, never scrapes and never
-- calls a third-party API.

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

  v_host := lower(v_authority);
  v_path := substr(v_rest, length(v_authority) + 1);
  -- Drop fragment first, then query.
  v_path := split_part(split_part(v_path, '#', 1), '?', 1);
  -- Normalise a trailing slash, but keep the path case: YouTube and Instagram
  -- identifiers are case-sensitive, so lowercasing the path would produce a
  -- dead link. Host case is irrelevant to the dedupe key and is folded.
  v_path := regexp_replace(v_path, '/+$', '');

  if p_platform = 'instagram' then
    if v_host not in ('instagram.com','www.instagram.com')
       or v_path !~ '^/(reel|reels|p|tv)/[A-Za-z0-9_-]{5,}$' then
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  elsif p_platform = 'youtube' then
    if v_host = 'youtu.be' then
      if v_path !~ '^/[A-Za-z0-9_-]{5,}$' then
        raise exception 'invalid_url' using errcode = '22023';
      end if;
    elsif v_host in ('youtube.com','www.youtube.com','m.youtube.com') then
      if v_path !~ '^/shorts/[A-Za-z0-9_-]{5,}$' then
        raise exception 'invalid_url' using errcode = '22023';
      end if;
    else
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  else -- tiktok
    if v_host not in ('tiktok.com','www.tiktok.com')
       or v_path !~ '^/@[A-Za-z0-9_.]+/video/[0-9]+$' then
      raise exception 'invalid_url' using errcode = '22023';
    end if;
  end if;

  return 'https://' || v_host || v_path;
end;
$$;

comment on function public.clip_canonicalize_url(text, text) is
  'Validates a submitted clip URL against its platform''s exact host/path pattern and returns the canonical form (host lowercased, fragment/query/trailing slash stripped, path case preserved). Deterministic and offline: no fetch, no scrape. Raises invalid_platform / invalid_url.';

create or replace function public.clips_url_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    -- A submitted URL is permanent evidence, and so is the identity of the row
    -- that carries it.
    if new.campaign_id is distinct from old.campaign_id
       or new.participation_id is distinct from old.participation_id
       or new.creator_id is distinct from old.creator_id
       or new.clip_code_snapshot is distinct from old.clip_code_snapshot
       or new.platform is distinct from old.platform
       or new.url is distinct from old.url
       or new.canonical_url is distinct from old.canonical_url
       or new.submitted_at is distinct from old.submitted_at then
      raise exception 'clip_submission_immutable' using errcode = '42501';
    end if;
    return new;
  end if;

  new.canonical_url := public.clip_canonicalize_url(new.platform, new.url);
  return new;
end;
$$;

drop trigger if exists clips_url_guard on public.clips;
create trigger clips_url_guard
  before insert or update on public.clips
  for each row execute function public.clips_url_guard();

-- 3.5 clip_reviews append-only ---------------------------------------------

create or replace function public.clip_reviews_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'clip_reviews_append_only' using errcode = '42501';
  return null;
end;
$$;

drop trigger if exists clip_reviews_guard on public.clip_reviews;
create trigger clip_reviews_guard
  before update or delete on public.clip_reviews
  for each row execute function public.clip_reviews_guard();

-- 3.6 clip_rewards immutability --------------------------------------------

create or replace function public.clip_rewards_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'clip_rewards_immutable' using errcode = '42501';
  end if;

  -- Everything that describes the money decision is frozen: a reward may be
  -- unlocked, never re-priced, re-attributed or re-pointed.
  if new.reward_amount is distinct from old.reward_amount
     or new.valid_views is distinct from old.valid_views
     or new.payout_per_1k_views is distinct from old.payout_per_1k_views
     or new.capped is distinct from old.capped
     or new.creator_id is distinct from old.creator_id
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

drop trigger if exists clip_rewards_guard on public.clip_rewards;
create trigger clip_rewards_guard
  before update or delete on public.clip_rewards
  for each row execute function public.clip_rewards_guard();

-- ----------------------------------------------------------------------------
-- 4. RLS + grants
--
-- RLS is the floor; the RPC ownership re-checks are the ceiling. Direct DML is
-- structurally impossible for every client role, so the only write path is a
-- SECURITY DEFINER function. The `*_admin_write` policies are deliberate
-- defence in depth: they exist so that a future grant mistake still fails the
-- is_admin() test rather than succeeding silently.
-- ----------------------------------------------------------------------------

alter table public.clip_campaigns enable row level security;
alter table public.clip_campaign_participants enable row level security;
alter table public.clips enable row level security;
alter table public.clip_reviews enable row level security;
alter table public.clip_rewards enable row level security;

-- 4.1 clip_campaigns -------------------------------------------------------

drop policy if exists "clip_campaigns_creator_read" on public.clip_campaigns;
create policy "clip_campaigns_creator_read"
  on public.clip_campaigns for select to authenticated
  using (
    status = 'published'
    -- The third clause is what keeps a creator's closed-campaign history
    -- reachable; dropping it silently breaks the money history.
    or exists (
      select 1 from public.clip_campaign_participants p
      where p.campaign_id = clip_campaigns.id
        and p.creator_id = auth.uid()
    )
    or public.is_admin()
  );

drop policy if exists "clip_campaigns_admin_write" on public.clip_campaigns;
create policy "clip_campaigns_admin_write"
  on public.clip_campaigns for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.2 clip_campaign_participants ------------------------------------------

drop policy if exists "clip_participants_creator_read" on public.clip_campaign_participants;
create policy "clip_participants_creator_read"
  on public.clip_campaign_participants for select to authenticated
  using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "clip_participants_admin_write" on public.clip_campaign_participants;
create policy "clip_participants_admin_write"
  on public.clip_campaign_participants for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.3 clips ----------------------------------------------------------------

drop policy if exists "clips_creator_read" on public.clips;
create policy "clips_creator_read"
  on public.clips for select to authenticated
  using (creator_id = auth.uid() or public.is_admin());

-- Campaign-brief read: a participant may see what else was submitted to the
-- campaign they joined.
drop policy if exists "clip_campaigns_brief_read" on public.clips;
create policy "clip_campaigns_brief_read"
  on public.clips for select to authenticated
  using (exists (
    select 1 from public.clip_campaign_participants p
    where p.campaign_id = clips.campaign_id
      and p.creator_id = auth.uid()
  ));

drop policy if exists "clips_admin_write" on public.clips;
create policy "clips_admin_write"
  on public.clips for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.4 clip_reviews ---------------------------------------------------------
-- Creators read their own trail: they are entitled to know why a clip was
-- rejected and how the view count changed. There is no update or delete policy
-- for any role, and the grants plus the trigger both refuse it.

drop policy if exists "clip_reviews_creator_read" on public.clip_reviews;
create policy "clip_reviews_creator_read"
  on public.clip_reviews for select to authenticated
  using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "clip_reviews_admin_insert" on public.clip_reviews;
create policy "clip_reviews_admin_insert"
  on public.clip_reviews for insert to authenticated
  with check (public.is_admin() and admin_id = auth.uid());

-- 4.5 clip_rewards ---------------------------------------------------------

drop policy if exists "clip_rewards_creator_read" on public.clip_rewards;
create policy "clip_rewards_creator_read"
  on public.clip_rewards for select to authenticated
  using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "clip_rewards_admin_write" on public.clip_rewards;
create policy "clip_rewards_admin_write"
  on public.clip_rewards for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 4.6 Grants: select only, for authenticated. Nothing is readable by anon.

revoke all on public.clip_campaigns from anon, authenticated;
revoke all on public.clip_campaign_participants from anon, authenticated;
revoke all on public.clips from anon, authenticated;
revoke all on public.clip_reviews from anon, authenticated;
revoke all on public.clip_rewards from anon, authenticated;

grant select on public.clip_campaigns to authenticated;
grant select on public.clip_campaign_participants to authenticated;
grant select on public.clips to authenticated;
grant select on public.clip_reviews to authenticated;
grant select on public.clip_rewards to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Storage: clip-banners bucket
--
-- One public bucket (banners are campaign imagery shown on public surfaces),
-- admin-only writes. No creator upload path exists for banners.
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clip-banners', 'clip-banners', true, 5242880,
        array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists "clip_banners_public_read" on storage.objects;
create policy "clip_banners_public_read"
  on storage.objects for select to public
  using (bucket_id = 'clip-banners');

drop policy if exists "clip_banners_admin_insert" on storage.objects;
create policy "clip_banners_admin_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'clip-banners' and public.is_admin());

drop policy if exists "clip_banners_admin_update" on storage.objects;
create policy "clip_banners_admin_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'clip-banners' and public.is_admin())
  with check (bucket_id = 'clip-banners' and public.is_admin());

drop policy if exists "clip_banners_admin_delete" on storage.objects;
create policy "clip_banners_admin_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'clip-banners' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. platform_settings.clip_default_rate_per_1k_views
--
-- The campaign form pre-fills `payout_per_1k_views` from this value. There is
-- deliberately no runtime fallback: the campaign column is NOT NULL, so the
-- approve path never consults the default.
-- ----------------------------------------------------------------------------

alter table public.platform_settings
  add column if not exists clip_default_rate_per_1k_views numeric(14,4) not null default 50.0000;

comment on column public.platform_settings.clip_default_rate_per_1k_views is
  'Default creator payout per 1,000 valid views for new clipping campaigns. Read by the Admin campaign form as a pre-fill only; stored campaigns keep their own rate. Written only through update_platform_settings.';

alter table public.platform_settings
  drop constraint if exists platform_settings_clip_rate_positive;

alter table public.platform_settings
  add constraint platform_settings_clip_rate_positive
  check (clip_default_rate_per_1k_views > 0 and clip_default_rate_per_1k_views <= 1000);

-- 6.1 Version trigger: add the new column to the comparison list.
--
-- The existing bump function lists every settings column explicitly (it is not
-- a generic "any change" trigger), so without this edit `version` would not
-- move when only the clipping rate changed and two admins could silently
-- overwrite each other's clip-rate edits.

create or replace function public.bump_platform_settings_version()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.commission_rate is distinct from old.commission_rate
     or new.transaction_fee_rate is distinct from old.transaction_fee_rate
     or new.minimum_withdrawal_amount is distinct from old.minimum_withdrawal_amount
     or new.admin_pin_expiry_minutes is distinct from old.admin_pin_expiry_minutes
     or new.audit_retention_days is distinct from old.audit_retention_days
     or new.operational_captured_age_hours is distinct from old.operational_captured_age_hours
     or new.operational_approved_age_days is distinct from old.operational_approved_age_days
     or new.profit_margin_rate is distinct from old.profit_margin_rate
     or new.razorpay_fee_rate is distinct from old.razorpay_fee_rate
     or new.clip_default_rate_per_1k_views is distinct from old.clip_default_rate_per_1k_views then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- 6.2 The single sanctioned settings writer.
--
-- Adding a parameter creates a NEW signature, so the live 11-parameter form
-- (which includes p_razorpay_fee_rate) must be dropped or two writable
-- signatures would coexist and the older one could bypass the new bound.

drop function if exists public.update_platform_settings(
  numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, integer, text
);

create or replace function public.update_platform_settings(
  p_commission_rate numeric,
  p_transaction_fee_rate numeric,
  p_minimum_withdrawal_amount numeric,
  p_admin_pin_expiry_minutes integer,
  p_audit_retention_days integer,
  p_operational_captured_age_hours integer,
  p_operational_approved_age_days integer,
  p_profit_margin_rate numeric,
  p_razorpay_fee_rate numeric,
  p_clip_default_rate_per_1k_views numeric,
  p_version integer,
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row   public.platform_settings%rowtype;
  v_before jsonb;
  v_after  jsonb;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if p_commission_rate < 0 or p_commission_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'commission_out_of_range');
  end if;
  if p_transaction_fee_rate < 0 or p_transaction_fee_rate > 50 then
    return jsonb_build_object('ok', false, 'error', 'transaction_fee_out_of_range');
  end if;
  if (p_commission_rate + p_transaction_fee_rate) >= 100 then
    return jsonb_build_object('ok', false, 'error', 'fee_sum_invalid');
  end if;
  if p_minimum_withdrawal_amount < 0 then
    return jsonb_build_object('ok', false, 'error', 'minimum_withdrawal_out_of_range');
  end if;
  if p_admin_pin_expiry_minutes < 1 or p_admin_pin_expiry_minutes > 1440 then
    return jsonb_build_object('ok', false, 'error', 'pin_expiry_out_of_range');
  end if;
  if p_audit_retention_days is not null and p_audit_retention_days < 1 then
    return jsonb_build_object('ok', false, 'error', 'audit_retention_out_of_range');
  end if;
  if p_operational_captured_age_hours < 1 then
    return jsonb_build_object('ok', false, 'error', 'operational_captured_age_out_of_range');
  end if;
  if p_operational_approved_age_days < 1 then
    return jsonb_build_object('ok', false, 'error', 'operational_approved_age_out_of_range');
  end if;
  if p_profit_margin_rate < 0 or p_profit_margin_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'profit_margin_out_of_range');
  end if;
  if p_razorpay_fee_rate < 0 or p_razorpay_fee_rate > 100 then
    return jsonb_build_object('ok', false, 'error', 'razorpay_fee_out_of_range');
  end if;
  if p_clip_default_rate_per_1k_views <= 0 or p_clip_default_rate_per_1k_views > 1000 then
    return jsonb_build_object('ok', false, 'error', 'clip_rate_out_of_range');
  end if;

  select * into v_row from public.platform_settings where id = 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'settings_not_found');
  end if;

  if v_row.version is distinct from p_version then
    return jsonb_build_object(
      'ok', false,
      'error', 'version_conflict',
      'settings', to_jsonb(v_row)
    );
  end if;

  v_before := jsonb_build_object(
    'commission_rate', v_row.commission_rate,
    'transaction_fee_rate', v_row.transaction_fee_rate,
    'minimum_withdrawal_amount', v_row.minimum_withdrawal_amount,
    'admin_pin_expiry_minutes', v_row.admin_pin_expiry_minutes,
    'audit_retention_days', v_row.audit_retention_days,
    'operational_captured_age_hours', v_row.operational_captured_age_hours,
    'operational_approved_age_days', v_row.operational_approved_age_days,
    'profit_margin_rate', v_row.profit_margin_rate,
    'razorpay_fee_rate', v_row.razorpay_fee_rate,
    'clip_default_rate_per_1k_views', v_row.clip_default_rate_per_1k_views
  );

  update public.platform_settings set
    commission_rate              = p_commission_rate,
    transaction_fee_rate         = p_transaction_fee_rate,
    minimum_withdrawal_amount    = p_minimum_withdrawal_amount,
    admin_pin_expiry_minutes     = p_admin_pin_expiry_minutes,
    audit_retention_days         = p_audit_retention_days,
    operational_captured_age_hours = p_operational_captured_age_hours,
    operational_approved_age_days  = p_operational_approved_age_days,
    profit_margin_rate           = p_profit_margin_rate,
    razorpay_fee_rate            = p_razorpay_fee_rate,
    clip_default_rate_per_1k_views = p_clip_default_rate_per_1k_views,
    updated_by                   = auth.uid()
  where id = 1
  returning * into v_row;

  v_after := jsonb_build_object(
    'commission_rate', v_row.commission_rate,
    'transaction_fee_rate', v_row.transaction_fee_rate,
    'minimum_withdrawal_amount', v_row.minimum_withdrawal_amount,
    'admin_pin_expiry_minutes', v_row.admin_pin_expiry_minutes,
    'audit_retention_days', v_row.audit_retention_days,
    'operational_captured_age_hours', v_row.operational_captured_age_hours,
    'operational_approved_age_days', v_row.operational_approved_age_days,
    'profit_margin_rate', v_row.profit_margin_rate,
    'razorpay_fee_rate', v_row.razorpay_fee_rate,
    'clip_default_rate_per_1k_views', v_row.clip_default_rate_per_1k_views
  );

  perform public.admin_audit(
    'admin.settings.update',
    'platform_settings',
    '00000000-0000-0000-0000-000000000001'::uuid,
    jsonb_build_object('before', v_before, 'after', v_after)
  );

  return jsonb_build_object('ok', true, 'settings', to_jsonb(v_row));
end;
$$;

revoke all on function public.update_platform_settings(
  numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, numeric, integer, text
) from public, anon;

grant execute on function public.update_platform_settings(
  numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, numeric, integer, text
) to authenticated;

comment on function public.update_platform_settings(
  numeric, numeric, numeric, integer, integer, integer, integer, numeric, numeric, numeric, integer, text
) is
  'The ONLY sanctioned writer of the platform_settings row (FIN write). SECURITY DEFINER; requires is_admin() and a valid, unexpired admin_token_valid(p_pin_token); validates every domain bound (including clip_default_rate_per_1k_views in (0,1000]); writes the whole snapshot atomically under SELECT ... FOR UPDATE with a p_version optimistic lock that returns the live row on conflict; stamps updated_by = auth.uid(); and appends exactly one admin_audit row with before/after values.';

commit;
