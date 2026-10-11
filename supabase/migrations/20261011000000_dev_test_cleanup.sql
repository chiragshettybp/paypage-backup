-- ============================================================================
-- PayPage — DEV-ONLY one-off test-data cleanup (2026-10-11)
--
-- Context : prior service_role-REST cleanup removed all wasteyuse commerce
--   (products/sessions/slots/orders/bookings/payments/events/access/
--   withdrawals/storefront/testimonials/faq/autodm + sweeps) and the
--   ichiragshetty + e2e-admin identities. The remainder below is
--   architecturally unreachable from REST: clip tables have no service_role
--   DML grants, and clip_reviews / clip_rewards carry BEFORE DELETE guard
--   triggers (append-only / immutable by design), which in turn pin the
--   wasteyuse ledger rows (clip_rewards.ledger_entry_id RESTRICT) and the
--   wasteyuse profile (ledger/withdrawals RESTRICT).
--
-- Scope   : deletes ONLY test rows. Protected accounts
--   1c98be45-128b-4add-8f54-f32c7b194972 (iamchiragbp@gmail.com, admin) and
--   4fde96f4-9495-418d-9658-84d05a2de131 (mailnandhu.dev@gmail.com, creator)
--   are asserted present with unchanged roles, and the migration aborts
--   otherwise. No schema, policy, function, trigger, bucket, or setting is
--   altered permanently: the two guard triggers are dropped and recreated
--   VERBATIM (current definitions) within this same transaction.
--
-- Safety  : full JSON backup taken 2026-10-10 (pp-backup-20261010) before any
--   delete. Never contact Razorpay; no refunds/payouts. Storage files and the
--   two clip-banners/test prefixes are removed via the Storage API after
--   this migration lands, not here (SQL deletes would orphan file bytes).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 0. Protected-account allowlist gate. Abort on any mismatch.
-- ----------------------------------------------------------------------------
do $allowlist$
begin
  if not exists (
    select 1 from public.profiles
    where id = '1c98be45-128b-4add-8f54-f32c7b194972'
      and email = 'iamchiragbp@gmail.com'
      and role = 'admin'
      and is_suspended = false
  ) then
    raise exception 'cleanup_aborted: protected admin iamchiragbp@gmail.com missing or altered';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = '4fde96f4-9495-418d-9658-84d05a2de131'
      and email = 'mailnandhu.dev@gmail.com'
      and role = 'creator'
      and is_suspended = false
  ) then
    raise exception 'cleanup_aborted: protected creator mailnandhu.dev@gmail.com missing or altered';
  end if;
end $allowlist$;

-- ----------------------------------------------------------------------------
-- 1. Blocker pre-checks. Append-only audit and the theme library must not
--    reference the test user; if they do, abort loudly instead of half-applying.
-- ----------------------------------------------------------------------------
do $blockers$
declare
  v_audit integer;
  v_themes integer;
begin
  select count(*) into v_audit from public.admin_audit_log
    where actor_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_audit > 0 then
    raise exception 'cleanup_aborted: % admin_audit_log rows reference test user (append-only, cannot delete)', v_audit;
  end if;

  select count(*) into v_themes from public.storefront_themes
    where created_by = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_themes > 0 then
    raise exception 'cleanup_aborted: % storefront_themes rows reference test user (library must be reassigned first)', v_themes;
  end if;
end $blockers$;

-- ----------------------------------------------------------------------------
-- 2. Drop the two DELETE-blocking guards (recreated verbatim in §4).
-- ----------------------------------------------------------------------------
drop trigger if exists clip_rewards_guard on public.clip_rewards;
drop trigger if exists clip_reviews_guard on public.clip_reviews;

-- ----------------------------------------------------------------------------
-- 3. Dependency-ordered deletes (children before parents; RESTRICT-safe).
--    All predicates are pinned to the verified test user / test campaigns.
-- ----------------------------------------------------------------------------
delete from public.clip_rewards
  where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from public.clip_reviews
  where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from public.clips
  where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from public.clip_campaign_participants
  where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from public.clip_campaigns
  where id in (
    '5ca3f2ed-1a0e-4e81-a548-0cda40e3474f',
    'fb78db79-43b9-490e-bba2-9d8502ed3f44'
  );

delete from public.ledger_entries
  where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from public.profiles
  where id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

delete from auth.users
  where id = '724e281e-3b5a-4e10-84e1-90371bf597bd';

-- ----------------------------------------------------------------------------
-- 4. Recreate the guards VERBATIM (current definitions: reviews guard from
--    20261001000001_clipping_schema.sql; rewards guard from
--    20261009000000_clipping_views_recalc.sql).
-- ----------------------------------------------------------------------------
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

drop trigger if exists clip_rewards_guard on public.clip_rewards;
create trigger clip_rewards_guard
  before update or delete on public.clip_rewards
  for each row execute function public.clip_rewards_guard();

-- ----------------------------------------------------------------------------
-- 5. Post-asserts: test user fully gone, protected accounts intact, guards live.
-- ----------------------------------------------------------------------------
do $asserts$
declare
  v_left integer;
begin
  select count(*) into v_left from public.clip_rewards
    where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: % clip_rewards rows remain', v_left; end if;

  select count(*) into v_left from public.clip_reviews
    where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: % clip_reviews rows remain', v_left; end if;

  select count(*) into v_left from public.clips
    where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: % clips rows remain', v_left; end if;

  select count(*) into v_left from public.clip_campaign_participants
    where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: % clip participants remain', v_left; end if;

  select count(*) into v_left from public.clip_campaigns
    where id in ('5ca3f2ed-1a0e-4e81-a548-0cda40e3474f', 'fb78db79-43b9-490e-bba2-9d8502ed3f44');
  if v_left > 0 then raise exception 'cleanup_failed: % test campaigns remain', v_left; end if;

  select count(*) into v_left from public.ledger_entries
    where creator_id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: % ledger rows remain', v_left; end if;

  select count(*) into v_left from public.profiles
    where id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: test profile remains'; end if;

  select count(*) into v_left from auth.users
    where id = '724e281e-3b5a-4e10-84e1-90371bf597bd';
  if v_left > 0 then raise exception 'cleanup_failed: test auth user remains'; end if;

  if not exists (select 1 from pg_trigger where tgname = 'clip_rewards_guard') then
    raise exception 'cleanup_failed: clip_rewards_guard trigger not restored';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'clip_reviews_guard') then
    raise exception 'cleanup_failed: clip_reviews_guard trigger not restored';
  end if;

  if (select count(*) from public.profiles) <> 2 then
    raise exception 'cleanup_failed: expected exactly 2 profiles after cleanup';
  end if;
end $asserts$;

commit;
