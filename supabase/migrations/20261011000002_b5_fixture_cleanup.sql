-- ============================================================================
-- PayPage — DEV-ONLY one-off Batch 5 regression fixture cleanup (2026-10-11)
--
-- Context : Batch 5 (`docs/regressiontest.md`) created disposable clip
--   campaigns/clips/reviews/rewards plus ledger rows for the regression
--   creator. The clip tables are deliberately RPC-only (no client DML, and
--   `clip_reviews` / `clip_rewards` carry BEFORE DELETE guard triggers), so
--   REST/service-role cleanup cannot remove them — the same constraint the
--   20261011000000_dev_test_cleanup migration handled.
--
-- Scope   : deletes ONLY rows created by the Batch 5 run:
--     * clip_rewards / clip_reviews / clips / clip_campaign_participants /
--       clip_campaigns for campaigns whose title starts with 'REG-B5'
--     * the ledger rows those rewards created for the regression creator
--     * leftover test orders/payments/payment_events/ledger rows that belong
--       to the regression creator (pre-existing account rows are untouched)
--   Nothing else is modified: schema, triggers (recreated verbatim), policies,
--   grants, platform settings, themes, profiles and the four accounts stay
--   exactly as they are.
-- ============================================================================

begin;

do $allowlist$
declare
  v_creator uuid := '84d869ea-c7a2-45e6-96f4-ede45d595886'; -- regression-creator
begin
  -- Safety: the two protected accounts must be present and unchanged.
  if not exists (select 1 from public.profiles where email = 'iamchiragbp@gmail.com' and role = 'admin') then
    raise exception 'cleanup_aborted: protected admin missing';
  end if;
  if not exists (select 1 from public.profiles where email = 'mailnandhu.dev@gmail.com' and role = 'creator') then
    raise exception 'cleanup_aborted: protected creator missing';
  end if;
  if not exists (select 1 from public.profiles where id = v_creator and email = 'regression-creator@paypage.test') then
    raise exception 'cleanup_aborted: regression creator missing';
  end if;
end $allowlist$;

-- 1. Drop the append-only / immutable DELETE guards (recreated verbatim in §5).
drop trigger if exists clip_reviews_guard on public.clip_reviews;
drop trigger if exists clip_rewards_guard on public.clip_rewards;

-- 2. Clip chain, children first. Only REG-B5 campaigns are touched.
delete from public.clip_rewards
 where campaign_id in (select id from public.clip_campaigns where title like 'REG-B5%');

delete from public.clip_reviews
 where campaign_id in (select id from public.clip_campaigns where title like 'REG-B5%');

delete from public.clips
 where campaign_id in (select id from public.clip_campaigns where title like 'REG-B5%');

delete from public.clip_campaign_participants
 where campaign_id in (select id from public.clip_campaigns where title like 'REG-B5%');

delete from public.clip_campaigns
 where title like 'REG-B5%';

-- 3. Ledger rows the approved clip rewards posted for the regression creator.
--    (Its own sale/withdrawal history was already removed by the API scripts.)
delete from public.ledger_entries
 where creator_id = '84d869ea-c7a2-45e6-96f4-ede45d595886';

-- 4. Leftover test commerce rows for the regression creator.
delete from public.product_access
 where creator_id = '84d869ea-c7a2-45e6-96f4-ede45d595886';

delete from public.payments
 where seller_creator_id = '84d869ea-c7a2-45e6-96f4-ede45d595886';

delete from public.orders
 where seller_creator_id = '84d869ea-c7a2-45e6-96f4-ede45d595886';

delete from public.payment_events;

-- 5. Recreate the guards VERBATIM (20260919000001 / 20261009000000 definitions).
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

-- 6. Post-asserts.
do $asserts$
begin
  if exists (select 1 from public.clip_campaigns where title like 'REG-B5%') then
    raise exception 'cleanup_failed: REG-B5 campaigns remain';
  end if;
  if exists (select 1 from public.clips where campaign_id not in (select id from public.clip_campaigns)) then
    raise exception 'cleanup_failed: orphan clips remain';
  end if;
  if exists (select 1 from public.ledger_entries where creator_id = '84d869ea-c7a2-45e6-96f4-ede45d595886') then
    raise exception 'cleanup_failed: regression ledger rows remain';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'clip_reviews_guard') then
    raise exception 'cleanup_failed: clip_reviews_guard not restored';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'clip_rewards_guard') then
    raise exception 'cleanup_failed: clip_rewards_guard not restored';
  end if;
  if (select count(*) from public.profiles) <> 4 then
    raise exception 'cleanup_failed: expected 4 profiles';
  end if;
end $asserts$;

commit;
