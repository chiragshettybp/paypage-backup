-- ============================================================================
-- PayPage — Clipping Phase 1 regression suite (schema + constraint integrity)
--
-- HOW TO RUN: `node supabase/tests/run-regression.mjs supabase/tests/clipping_regression.sql`
-- (pasting it into the Supabase Dashboard SQL editor also works — it runs as
-- postgres). Everything runs inside ONE transaction and ends with ROLLBACK, so
-- no test data ever persists. Read the RAISE NOTICE output, or the runner's
-- `TOTAL <rows>  FAILS <n>` summary, for PASS/FAIL.
--
-- Verifies the Phase 1 completion gate (docs/clippingphase.md §18 + Phase
-- Completion Gate). This phase ships no RPC and no UI, so the suite proves the
-- schema is complete, governed and unreachable:
--  (1) Schema group — all 5 tables exist with RLS enabled and the exact §15
--      policies; `anon` holds no grants and `authenticated` holds no direct
--      DML; the guard triggers exist; `ledger_entries.type` accepts
--      `clip_reward` and its sign check accepts a positive clip credit while
--      refusing a negative one; the `clip-banners` bucket and its 4 policies
--      exist; `platform_settings.clip_default_rate_per_1k_views` exists and is
--      bounded; `update_platform_settings` carries the new parameter, is the
--      only remaining signature, and the version trigger still fires for the
--      new column.
--  (2) Constraint integrity group — proven by ATTEMPTED DML, never by reading
--      the migration: clip_reviews is append-only (update and delete both
--      raise), clip_rewards refuses delete, re-pricing and out-of-RPC unlock,
--      every unique key rejects a duplicate, the clips identity columns are
--      immutable, the 8-key verification check rejects a partial or
--      non-boolean checklist, the rejection enum and mandatory note hold, and
--      `on delete restrict` actually blocks deleting a parent row.
--  (3) URL group — the canonicaliser is deterministic and offline: each
--      platform's accepted shape passes and preserves identifier case; http://,
--      a lookalike host, credentials in the authority, a wrong-platform URL and
--      a malformed path are all refused.
--  (4) RLS group — anon is structurally shut out; a creator reads only their own
--      rows; a draft campaign is visible to its participant (which is what keeps
--      closed-campaign history reachable) and to nobody else; authenticated
--      cannot insert, update or delete.
--
-- Everything is self-seeded and depends on no other suite's data. The only
-- external requirement is one existing profiles row: any profile is used as the
-- acting admin, promoted for the duration of this transaction and rolled back.
-- ============================================================================

begin;

create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated, anon;

create function pg_temp.ok(p_name text, p_ok boolean, p_detail text default '')
returns void language plpgsql as $ok_fn$
begin
  insert into pg_temp.t_results values (p_name, coalesce(p_ok, false), coalesce(p_detail, ''));
  if p_ok then raise notice 'PASS: % %', p_name, p_detail;
  else raise notice 'FAIL: % %', p_name, p_detail; end if;
end;
$ok_fn$;

create function pg_temp.impersonate(p_user uuid)
returns void language sql as $imp_fn$
  select set_config('request.jwt.claim.sub', p_user::text, true);
$imp_fn$;

create temp table pg_temp.test_ids (
  admin_uuid uuid,
  creator_a uuid,
  creator_b uuid,
  campaign uuid,
  participation uuid,
  clip uuid,
  review uuid,
  ledger uuid,
  reward uuid
) on commit drop;
grant select on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): one admin, two creators, and the whole fixture chain
-- campaign -> participation -> clip -> review + ledger -> reward.
-- Ids are resolved here, as postgres, and shared through the granted temp
-- table, because profiles RLS hides rows from an authenticated session.
-- ---------------------------------------------------------------------------
do $setup$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_campaign uuid;
  v_part uuid;
  v_clip uuid;
  v_review uuid;
  v_ledger uuid;
  v_reward uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Clipping Phase 1 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  -- The shared test admin is the oldest admin in the database, which may already
  -- carry a committed PIN from earlier manual or e2e use. A pre-existing PIN
  -- turns admin_set_pin into a step-up write that needs a token this suite does
  -- not have, so every PIN-gated group (T9 rotate, the T21 claim/release lock,
  -- the Phase 7 approve path, and the Phase 8 stop/close path) silently
  -- self-skips. Clearing the PIN here, as postgres, inside the transaction that
  -- ends in rollback restores the bootstrap path so T9 can mint the known PIN
  -- deterministically; the real admin's committed PIN is untouched afterwards.
  update public.profiles
     set admin_pin_hash = null,
         admin_pin_last_changed_at = null
   where id = v_admin;
  delete from public.admin_pin_history where admin_id = v_admin;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p1-creator-a@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatora"}'::jsonb,
    now() - interval '3 days', now() - interval '3 days'
  )
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p1-creator-b@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorb"}'::jsonb,
    now() - interval '2 days', now() - interval '2 days'
  )
  returning id into v_b;

  update public.profiles set name = 'Clip P1 Creator A' where id = v_a;
  update public.profiles set name = 'Clip P1 Creator B' where id = v_b;

  -- The lifecycle guard only accepts a draft with no committed budget.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values (
    'Phase 1 Foundation Campaign',
    'Schema-only fixture for the Clipping Phase 1 regression suite.',
    'Post one reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p1-fixture',
    array['instagram','youtube','tiktok'],
    10000.00, 50.0000, v_admin)
  returning id into v_campaign;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_campaign, v_a, '123456')
  returning id into v_part;

  -- The clips trigger canonicalises the URL on insert.
  insert into public.clips (
    campaign_id, participation_id, creator_id, clip_code_snapshot, platform, url)
  values (
    v_campaign, v_part, v_a, '123456',
    'instagram', 'https://www.instagram.com/reel/AbC123Xyz/?utm_source=share')
  returning id into v_clip;

  insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action, note)
  values (v_clip, v_campaign, v_a, v_admin, 'claim', 'claimed by the Phase 1 suite')
  returning id into v_review;

  insert into public.ledger_entries (
    creator_id, type, amount, reference_type, reference_id, balance_before, balance_after)
  values (v_a, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 0, 500.00)
  returning id into v_ledger;

  insert into public.clip_rewards (
    campaign_id, participation_id, clip_id, creator_id, ledger_entry_id,
    valid_views, payout_per_1k_views, reward_amount, campaign_title, platform, created_by)
  values (
    v_campaign, v_part, v_clip, v_a, v_ledger,
    10000, 50.0000, 500.00, 'Phase 1 Foundation Campaign', 'instagram', v_admin)
  returning id into v_reward;

  insert into pg_temp.test_ids
  values (v_admin, v_a, v_b, v_campaign, v_part, v_clip, v_review, v_ledger, v_reward);
end $setup$;

-- ===========================================================================
-- T1: SCHEMA — objects exist, RLS is on, grants are read-only
-- ===========================================================================
do $t1$
begin
  if not exists (select 1 from pg_temp.test_ids where campaign is not null) then
    raise notice 'SKIP: fixtures unavailable.';
    return;
  end if;

  -- 1.1 The five tables exist and RLS is enabled on every one.
  perform pg_temp.ok('clipping: 5 tables exist',
    (select count(*) = 5 from information_schema.tables
      where table_schema = 'public'
        and table_name in ('clip_campaigns','clip_campaign_participants','clips',
                           'clip_reviews','clip_rewards')),
    (select string_agg(table_name, ',' order by table_name) from information_schema.tables
      where table_schema = 'public'
        and table_name in ('clip_campaigns','clip_campaign_participants','clips',
                           'clip_reviews','clip_rewards')));

  perform pg_temp.ok('clipping: RLS enabled on all 5 tables',
    (select count(*) = 5 from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('clip_campaigns','clip_campaign_participants','clips',
                          'clip_reviews','clip_rewards')
        and c.relrowsecurity),
    (select string_agg(c.relname || '=' || c.relrowsecurity::text, ',' order by c.relname)
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('clip_campaigns','clip_campaign_participants','clips',
                          'clip_reviews','clip_rewards')));

  -- 1.2 The §15 policies, by exact name (2 + 2 + 3 + 2 + 2 = 11).
  perform pg_temp.ok('clipping: all 11 named policies exist',
    (select count(*) = 11 from pg_policies
      where schemaname = 'public'
        and policyname in (
          'clip_campaigns_creator_read','clip_campaigns_admin_write',
          'clip_participants_creator_read','clip_participants_admin_write',
          'clips_creator_read','clip_campaigns_brief_read','clips_admin_write',
          'clip_reviews_creator_read','clip_reviews_admin_insert',
          'clip_rewards_creator_read','clip_rewards_admin_write')),
    (select string_agg(policyname, ',' order by policyname) from pg_policies
      where schemaname = 'public'
        and tablename in ('clip_campaigns','clip_campaign_participants','clips',
                          'clip_reviews','clip_rewards')));

  perform pg_temp.ok('clipping: no update/delete/ALL policy on clip_reviews',
    not exists (select 1 from pg_policies
                 where schemaname = 'public' and tablename = 'clip_reviews'
                   and cmd in ('UPDATE','DELETE','ALL')));

  -- 1.3 No anon grants at all; authenticated is select-only.
  perform pg_temp.ok('clipping: anon holds no privileges on any clipping table',
    not exists (
      select 1 from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       cross join lateral (values ('clip_campaigns'),('clip_campaign_participants'),
                                 ('clips'),('clip_reviews'),('clip_rewards')) as t(tbl)
      where n.nspname = 'public' and c.relname = t.tbl
        and has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE')));

  perform pg_temp.ok('clipping: authenticated holds no direct DML on any clipping table',
    not exists (
      select 1 from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
       cross join lateral (values ('clip_campaigns'),('clip_campaign_participants'),
                                 ('clips'),('clip_reviews'),('clip_rewards')) as t(tbl)
      where n.nspname = 'public' and c.relname = t.tbl
        and has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE')));

  perform pg_temp.ok('clipping: authenticated can still SELECT all 5',
    (select count(*) = 5 from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('clip_campaigns','clip_campaign_participants','clips',
                          'clip_reviews','clip_rewards')
        and has_table_privilege('authenticated', c.oid, 'SELECT')));

  -- 1.4 Ledger: the new type is in the vocabulary AND carries a positive-amount
  --     rule, proven by inserting both a credit and a debit.
  perform pg_temp.ok('ledger_entries_type_check accepts clip_reward',
    exists (select 1 from pg_constraint
             where conrelid = 'public.ledger_entries'::regclass
               and conname = 'ledger_entries_type_check'
               and pg_get_constraintdef(oid) like '%clip_reward%'));

  perform pg_temp.ok('ledger_entries_amount_sign_check knows clip_reward',
    exists (select 1 from pg_constraint
             where conrelid = 'public.ledger_entries'::regclass
               and conname = 'ledger_entries_amount_sign_check'
               and pg_get_constraintdef(oid) like '%clip_reward%'));

  begin
    insert into public.ledger_entries (creator_id, type, amount, balance_before, balance_after)
    values ((select creator_a from pg_temp.test_ids), 'clip_reward', -5.00, 0, -5.00);
    perform pg_temp.ok('ledger: a negative clip_reward is refused', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('ledger: a negative clip_reward is refused', true);
  end;

  begin
    insert into public.ledger_entries (creator_id, type, amount, balance_before, balance_after)
    values ((select creator_a from pg_temp.test_ids), 'clip_reward', 5.00, 0, 5.00);
    perform pg_temp.ok('ledger: a positive clip_reward is accepted', true);
  exception when others then
    perform pg_temp.ok('ledger: a positive clip_reward is accepted', false, sqlerrm);
  end;

  -- 1.5 Guard triggers, and the shared updated_at wiring.
  perform pg_temp.ok('clipping: all 5 guard triggers present',
    (select count(*) = 5 from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
        and t.tgname in ('clip_campaigns_lifecycle_guard','clip_code_immutable_guard',
                         'clips_url_guard','clip_reviews_guard','clip_rewards_guard')),
    (select string_agg(t.tgname, ',' order by t.tgname) from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
        and (t.tgname like '%clip%' or t.tgname like '%clips%')));

  perform pg_temp.ok('clipping: set_updated_at wired on the 4 mutable tables',
    (select count(*) = 4 from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
        and t.tgname in ('clip_campaigns_set_updated_at','clip_participants_set_updated_at',
                         'clips_set_updated_at','clip_rewards_set_updated_at')));

  -- 1.6 Storage.
  perform pg_temp.ok('clip-banners bucket exists (public, 5 MB, 4 mime types)',
    exists (select 1 from storage.buckets
             where id = 'clip-banners' and public
               and file_size_limit = 5242880
               and allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif']));

  perform pg_temp.ok('clip-banners has exactly its 4 policies',
    (select count(*) = 4 from pg_policies
      where schemaname = 'storage' and policyname in (
        'clip_banners_public_read','clip_banners_admin_insert',
        'clip_banners_admin_update','clip_banners_admin_delete')),
    (select string_agg(policyname, ',' order by policyname) from pg_policies
      where schemaname = 'storage' and policyname like 'clip_banners%'));

  -- 1.7 The setting, its constraint, and the settings writer.
  perform pg_temp.ok('platform_settings.clip_default_rate_per_1k_views exists (numeric(14,4), NOT NULL, default 50)',
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'platform_settings'
               and column_name = 'clip_default_rate_per_1k_views'
               and data_type = 'numeric'
               and numeric_precision = 14 and numeric_scale = 4
               and is_nullable = 'NO'
               and column_default like '%50%'));

  perform pg_temp.ok('platform_settings_clip_rate_positive constraint present',
    exists (select 1 from pg_constraint
             where conrelid = 'public.platform_settings'::regclass
               and conname = 'platform_settings_clip_rate_positive'));

  perform pg_temp.ok('update_platform_settings carries p_clip_default_rate_per_1k_views',
    exists (select 1 from pg_proc
             where oid = 'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)'::regprocedure));

  perform pg_temp.ok('the old 11-argument settings signature is gone',
    not exists (select 1 from pg_proc p
                 join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public'
                  and p.proname = 'update_platform_settings'
                  and p.pronargs = 11));

  perform pg_temp.ok('update_platform_settings has exactly ONE remaining overload',
    (select count(*) = 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'update_platform_settings'));

  perform pg_temp.ok('update_platform_settings is SECURITY DEFINER, authenticated-only',
    (select prosecdef from pg_proc
      where oid = 'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)'::regprocedure)
    and has_function_privilege('authenticated',
      'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)', 'execute')
    and not has_function_privilege('anon',
      'public.update_platform_settings(numeric,numeric,numeric,integer,integer,integer,integer,numeric,numeric,numeric,integer,text)', 'execute'));

  -- 1.8 The version trigger must know the new column, otherwise the optimistic
  --     lock silently stops protecting clip-rate edits.
  perform pg_temp.ok('bump_platform_settings_version compares the clip rate column',
    exists (select 1 from pg_proc
             where proname = 'bump_platform_settings_version'
               and pg_get_functiondef(oid) like '%clip_default_rate_per_1k_views%'));
end $t1$;

do $t1b$
declare
  v_before int;
  v_after  int;
begin
  if not exists (select 1 from pg_temp.test_ids where campaign is not null) then
    return;
  end if;

  select version into v_before from public.platform_settings where id = 1;
  update public.platform_settings
     set clip_default_rate_per_1k_views = clip_default_rate_per_1k_views + 1
   where id = 1;
  select version into v_after from public.platform_settings where id = 1;
  perform pg_temp.ok('version bumps when only the clip rate changes',
    v_after = v_before + 1, 'before=' || v_before || ' after=' || v_after);
end $t1b$;

-- ===========================================================================
-- T2: CONSTRAINT INTEGRITY — proven by attempted DML
-- ===========================================================================
do $t2$
declare
  v_campaign uuid;
  v_part uuid;
  v_clip uuid;
  v_review uuid;
  v_ledger uuid;
  v_reward uuid;
  v_a uuid;
  v_b uuid;
  v_admin uuid;
begin
  select campaign, participation, clip, review, ledger, reward, creator_a, creator_b, admin_uuid
    into v_campaign, v_part, v_clip, v_review, v_ledger, v_reward, v_a, v_b, v_admin
  from pg_temp.test_ids;
  if v_campaign is null then return; end if;

  -- 2.1 clip_reviews is append-only.
  begin
    update public.clip_reviews set note = 'tampered' where id = v_review;
    perform pg_temp.ok('clip_reviews UPDATE raises', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clip_reviews UPDATE raises', sqlerrm = 'clip_reviews_append_only', sqlerrm);
  end;

  begin
    delete from public.clip_reviews where id = v_review;
    perform pg_temp.ok('clip_reviews DELETE raises', false, 'delete succeeded');
  exception when others then
    perform pg_temp.ok('clip_reviews DELETE raises', sqlerrm = 'clip_reviews_append_only', sqlerrm);
  end;

  perform pg_temp.ok('the clip_reviews row survived both attempts',
    exists (select 1 from public.clip_reviews where id = v_review));

  -- 2.2 clip_rewards cannot be deleted, re-priced, or unlocked outside the RPC.
  begin
    delete from public.clip_rewards where id = v_reward;
    perform pg_temp.ok('clip_rewards DELETE raises', false, 'delete succeeded');
  exception when others then
    perform pg_temp.ok('clip_rewards DELETE raises', sqlerrm = 'clip_rewards_immutable', sqlerrm);
  end;

  begin
    update public.clip_rewards set reward_amount = 999.00 where id = v_reward;
    perform pg_temp.ok('clip_rewards.reward_amount mutation raises', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clip_rewards.reward_amount mutation raises',
      sqlerrm = 'clip_rewards_snapshot_immutable', sqlerrm);
  end;

  begin
    update public.clip_rewards set valid_views = 999999 where id = v_reward;
    perform pg_temp.ok('clip_rewards.valid_views mutation raises', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clip_rewards.valid_views mutation raises',
      sqlerrm = 'clip_rewards_snapshot_immutable', sqlerrm);
  end;

  begin
    update public.clip_rewards set status = 'unlocked' where id = v_reward;
    perform pg_temp.ok('clip_rewards unlock outside the RPC raises', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clip_rewards unlock outside the RPC raises',
      sqlerrm = 'clip_rewards_unlock_requires_rpc', sqlerrm);
  end;

  perform pg_temp.ok('the clip_rewards row survived all four attempts',
    exists (select 1 from public.clip_rewards
             where id = v_reward and reward_amount = 500.00 and status = 'locked'));

  -- 2.3 Unique keys.
  begin
    insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
    values (v_campaign, v_b, '123456');
    perform pg_temp.ok('unique (campaign_id, clip_code) rejects a duplicate code', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('unique (campaign_id, clip_code) rejects a duplicate code', true);
  end;

  begin
    insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
    values (v_campaign, v_a, '654321');
    perform pg_temp.ok('unique (campaign_id, creator_id) rejects a second participation', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('unique (campaign_id, creator_id) rejects a second participation', true);
  end;

  begin
    insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
                              platform, url)
    values (v_campaign, v_part, v_a, '123456', 'instagram',
            'https://www.instagram.com/reel/AbC123Xyz');
    perform pg_temp.ok('unique (campaign_id, canonical_url) rejects the same video twice', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('unique (campaign_id, canonical_url) rejects the same video twice', true);
  end;

  begin
    insert into public.clip_rewards (
      campaign_id, participation_id, clip_id, creator_id, ledger_entry_id,
      valid_views, payout_per_1k_views, reward_amount, campaign_title, platform, created_by)
    values (v_campaign, v_part, v_clip, v_a, gen_random_uuid(),
            20000, 50.0000, 1000.00, 'Phase 1 Foundation Campaign', 'instagram', v_admin);
    perform pg_temp.ok('unique (clip_id) rejects a second reward for one clip', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('unique (clip_id) rejects a second reward for one clip', true);
  end;

  begin
    insert into public.clip_rewards (
      campaign_id, participation_id, clip_id, creator_id, ledger_entry_id,
      valid_views, payout_per_1k_views, reward_amount, campaign_title, platform, created_by)
    values (v_campaign, v_part, gen_random_uuid(), v_a, v_ledger,
            20000, 50.0000, 1000.00, 'Phase 1 Foundation Campaign', 'instagram', v_admin);
    perform pg_temp.ok('unique (ledger_entry_id) rejects a re-used ledger row', false, 'insert succeeded');
  exception when unique_violation then
    perform pg_temp.ok('unique (ledger_entry_id) rejects a re-used ledger row', true);
  end;

  -- 2.4 A submitted clip is permanent evidence.
  begin
    update public.clips set campaign_id = gen_random_uuid() where id = v_clip;
    perform pg_temp.ok('clips.campaign_id is immutable', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clips.campaign_id is immutable', sqlerrm = 'clip_submission_immutable', sqlerrm);
  end;

  begin
    update public.clips set creator_id = v_b where id = v_clip;
    perform pg_temp.ok('clips.creator_id is immutable', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clips.creator_id is immutable', sqlerrm = 'clip_submission_immutable', sqlerrm);
  end;

  begin
    update public.clips set clip_code_snapshot = '999999' where id = v_clip;
    perform pg_temp.ok('clips.clip_code_snapshot is immutable', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clips.clip_code_snapshot is immutable', sqlerrm = 'clip_submission_immutable', sqlerrm);
  end;

  begin
    update public.clips set url = 'https://www.instagram.com/reel/Zzz999Xyz' where id = v_clip;
    perform pg_temp.ok('clips.url is immutable', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clips.url is immutable', sqlerrm = 'clip_submission_immutable', sqlerrm);
  end;

  begin
    update public.clip_campaign_participants set clip_code = '999999' where id = v_part;
    perform pg_temp.ok('clip_code cannot be edited in place', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('clip_code cannot be edited in place', sqlerrm = 'clip_code_immutable', sqlerrm);
  end;

  -- 2.5 The verification checklist is all eight boolean keys or nothing.
  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action,
                                    reward_amount, valid_views_after, verification)
    values (v_clip, v_campaign, v_a, v_admin, 'approve', 500.00, 10000,
            '{"url_opened":true,"platform_correct":true,"content_matches_brief":true,
              "ownership_confirmed":true,"code_present":true,"code_matches":true,
              "requirements_met":true}'::jsonb);
    perform pg_temp.ok('a 7-key verification object is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('a 7-key verification object is rejected', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action,
                                    reward_amount, valid_views_after, verification)
    values (v_clip, v_campaign, v_a, v_admin, 'approve', 500.00, 10000,
            '{"url_opened":true,"platform_correct":true,"content_matches_brief":true,
              "ownership_confirmed":true,"code_present":true,"code_matches":true,
              "requirements_met":true,"views_counted":"yes"}'::jsonb);
    perform pg_temp.ok('a non-boolean checklist value is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('a non-boolean checklist value is rejected', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action,
                                    reward_amount, valid_views_after)
    values (v_clip, v_campaign, v_a, v_admin, 'approve', 500.00, 10000);
    perform pg_temp.ok('an approve without a checklist is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('an approve without a checklist is rejected', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action,
                                    rejection_reason, note)
    values (v_clip, v_campaign, v_a, v_admin, 'reject', 'because_i_said_so', 'no reason code');
    perform pg_temp.ok('a rejection outside the enum is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('a rejection outside the enum is rejected', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action,
                                    rejection_reason, note)
    values (v_clip, v_campaign, v_a, v_admin, 'reject', 'low_quality', '   ');
    perform pg_temp.ok('a blank rejection note is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('a blank rejection note is rejected', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action)
    values (v_clip, v_campaign, v_a, v_admin, 'made_up_action');
    perform pg_temp.ok('an action outside the vocabulary is rejected', false, 'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('an action outside the vocabulary is rejected', true);
  end;

  -- 2.6 Money FKs are `on delete restrict`: no cascade may reach a reward.
  begin
    delete from public.ledger_entries where id = v_ledger;
    perform pg_temp.ok('deleting the ledger row behind a reward is blocked', false, 'delete succeeded');
  exception when foreign_key_violation then
    perform pg_temp.ok('deleting the ledger row behind a reward is blocked', true);
  end;

  begin
    delete from public.profiles where id = v_a;
    perform pg_temp.ok('deleting a creator with reward history is blocked', false, 'delete succeeded');
  exception when foreign_key_violation then
    perform pg_temp.ok('deleting a creator with reward history is blocked', true);
  end;

  -- 2.7 Budget is not client-writable and no lifecycle step can be skipped.
  begin
    update public.clip_campaigns set budget_committed = 1.00 where id = v_campaign;
    perform pg_temp.ok('budget_committed cannot move outside the money RPCs', false, 'update succeeded');
  exception when others then
    perform pg_temp.ok('budget_committed cannot move outside the money RPCs',
      sqlerrm = 'clip_campaign_budget_locked', sqlerrm);
  end;

  begin
    update public.clip_campaigns set status = 'published' where id = v_campaign;
    perform pg_temp.ok('publishing without published_at is refused', false, 'update succeeded');
  exception when check_violation then
    perform pg_temp.ok('publishing without published_at is refused', true);
  end;

  begin
    update public.clip_campaigns set status = 'closed' where id = v_campaign;
    perform pg_temp.ok('closing without closed_at is refused', false, 'update succeeded');
  exception when check_violation then
    perform pg_temp.ok('closing without closed_at is refused', true);
  end;

  -- The canonical URL the trigger stored, read back.
  -- Phase 4 changed this expectation: feature §5 and Phase 4 §11 both require a
  -- leading `www.` to be stripped, so the dedupe key folds
  -- https://www.instagram.com/... and https://instagram.com/... onto one value.
  perform pg_temp.ok('canonicalisation stripped query + trailing slash + www. on insert',
    (select canonical_url from public.clips where id = v_clip)
      = 'https://instagram.com/reel/AbC123Xyz',
    (select canonical_url from public.clips where id = v_clip));
end $t2$;

-- ===========================================================================
-- T3: URL RULES — the canonicaliser is deterministic and offline
-- ===========================================================================
do $t3$
begin
  perform pg_temp.ok('an instagram reel canonicalises (query + trailing slash + www. stripped)',
    public.clip_canonicalize_url('instagram', 'https://www.instagram.com/reel/AbC123Xyz/?utm_source=share')
      = 'https://instagram.com/reel/AbC123Xyz');

  perform pg_temp.ok('identifier case is preserved (ids are case-sensitive)',
    public.clip_canonicalize_url('youtube', 'https://www.youtube.com/shorts/dQw4w9WgXcQ')
      = 'https://youtube.com/shorts/dQw4w9WgXcQ');

  perform pg_temp.ok('a youtu.be short canonicalises',
    public.clip_canonicalize_url('youtube', 'https://youtu.be/dQw4w9WgXcQ?si=abc')
      = 'https://youtu.be/dQw4w9WgXcQ');

  perform pg_temp.ok('a tiktok video canonicalises',
    public.clip_canonicalize_url('tiktok', 'https://www.tiktok.com/@creator.name/video/7403012345678901234')
      = 'https://tiktok.com/@creator.name/video/7403012345678901234');

  perform pg_temp.ok('canonicalisation is idempotent',
    public.clip_canonicalize_url('instagram',
      public.clip_canonicalize_url('instagram', 'https://www.instagram.com/p/Zz98765/?x=1'))
      = 'https://instagram.com/p/Zz98765');

  begin
    perform public.clip_canonicalize_url('instagram', 'http://www.instagram.com/reel/AbC123Xyz');
    perform pg_temp.ok('http:// is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('http:// is refused', sqlerrm = 'invalid_url', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('instagram', 'https://instagram.com.evil.tiktok.club/reel/AbC123Xyz');
    perform pg_temp.ok('a lookalike host is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('a lookalike host is refused', sqlerrm = 'invalid_url', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('instagram', 'https://user@instagram.com/reel/AbC123Xyz');
    perform pg_temp.ok('credentials in the authority are refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('credentials in the authority are refused', sqlerrm = 'invalid_url', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    perform pg_temp.ok('a non-Short youtube URL is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('a non-Short youtube URL is refused', sqlerrm = 'invalid_url', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('tiktok', 'https://www.instagram.com/reel/AbC123Xyz');
    perform pg_temp.ok('a wrong-platform URL is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('a wrong-platform URL is refused', sqlerrm = 'invalid_url', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('myspace', 'https://www.instagram.com/reel/AbC123Xyz');
    perform pg_temp.ok('an unknown platform is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('an unknown platform is refused', sqlerrm = 'invalid_platform', sqlerrm);
  end;

  begin
    perform public.clip_canonicalize_url('instagram', 'https://www.instagram.com/reel/ab');
    perform pg_temp.ok('a too-short identifier is refused', false, 'call succeeded');
  exception when others then
    perform pg_temp.ok('a too-short identifier is refused', sqlerrm = 'invalid_url', sqlerrm);
  end;
end $t3$;

-- ===========================================================================
-- T4: RLS — anon is structurally shut out; a creator sees only their own rows
-- ===========================================================================
set role anon;
do $t4a$
declare
  v_seen bigint;
begin
  begin
    select count(*) into v_seen from public.clip_campaigns;
    perform pg_temp.ok('anon cannot read clip_campaigns', false, 'select succeeded: ' || v_seen::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('anon cannot read clip_campaigns', true);
  end;
end $t4a$;
reset role;

set role authenticated;
do $t4b$
declare
  v_a uuid;
  v_b uuid;
  v_campaign uuid;
  v_clips bigint;
  v_parts bigint;
  v_reviews bigint;
  v_rewards bigint;
begin
  select creator_a, creator_b, campaign into v_a, v_b, v_campaign from pg_temp.test_ids;
  if v_a is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select count(*) into v_clips from public.clips where creator_id = v_a;
  select count(*) into v_parts from public.clip_campaign_participants where creator_id = v_a;
  select count(*) into v_reviews from public.clip_reviews where creator_id = v_a;
  select count(*) into v_rewards from public.clip_rewards where creator_id = v_a;
  perform pg_temp.ok('creator A reads their own clips / participation / reviews / rewards',
    v_clips = 1 and v_parts = 1 and v_reviews = 1 and v_rewards = 1,
    'clips=' || v_clips || ' parts=' || v_parts || ' reviews=' || v_reviews || ' rewards=' || v_rewards);

  -- Creator B must see none of it.
  perform pg_temp.impersonate(v_b);
  select count(*) into v_clips from public.clips where creator_id = v_a;
  select count(*) into v_parts from public.clip_campaign_participants where creator_id = v_a;
  select count(*) into v_reviews from public.clip_reviews where creator_id = v_a;
  select count(*) into v_rewards from public.clip_rewards where creator_id = v_a;
  perform pg_temp.ok('creator B cannot read creator A''s clips / participation / reviews / rewards',
    v_clips = 0 and v_parts = 0 and v_reviews = 0 and v_rewards = 0,
    'clips=' || v_clips || ' parts=' || v_parts || ' reviews=' || v_reviews || ' rewards=' || v_rewards);

  -- The draft campaign is invisible to a non-participant...
  select count(*) into v_clips from public.clip_campaigns where id = v_campaign;
  perform pg_temp.ok('a draft campaign is invisible to a non-participant creator',
    v_clips = 0, v_clips::text);

  -- ...and visible to its own participant, which is exactly what keeps
  -- closed-campaign history reachable.
  perform pg_temp.impersonate(v_a);
  select count(*) into v_clips from public.clip_campaigns where id = v_campaign;
  perform pg_temp.ok('a participant can still read their own campaign', v_clips = 1, v_clips::text);

  -- Direct DML is structurally impossible for an authenticated client.
  begin
    insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
    values (v_campaign, v_b, '777777');
    perform pg_temp.ok('authenticated cannot INSERT a participation', false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('authenticated cannot INSERT a participation', true);
  end;

  begin
    update public.clips set valid_views = 1 where creator_id = v_a;
    perform pg_temp.ok('authenticated cannot UPDATE a clip', false, 'update succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('authenticated cannot UPDATE a clip', true);
  end;

  begin
    delete from public.clip_campaigns where id = v_campaign;
    perform pg_temp.ok('authenticated cannot DELETE a campaign', false, 'delete succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('authenticated cannot DELETE a campaign', true);
  end;

  begin
    insert into public.clip_reviews (clip_id, campaign_id, creator_id, admin_id, action)
    values ((select clip from pg_temp.test_ids), v_campaign, v_a,
            (select admin_uuid from pg_temp.test_ids), 'claim');
    perform pg_temp.ok('authenticated cannot INSERT a review directly', false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('authenticated cannot INSERT a review directly', true);
  end;
end $t4b$;
reset role;
-- ===========================================================================
-- T5: PHASE 3 FUNCTION SURFACE - signatures, grants, no schema, no DML
-- ===========================================================================

-- Phase 3 needs its own id table: the Phase 1 test_ids table is fixed at nine
-- columns and is shared with T1-T4, so Phase 3 fixtures get their own.
create temp table pg_temp.p3_ids (
  admin_uuid uuid,
  creator_a uuid,
  creator_b uuid,
  p3_open uuid,
  p3_future uuid,
  p3_ended uuid,
  p3_full uuid,
  p3_paused uuid,
  p3_drained uuid,
  pin_token text
) on commit drop;
grant select, insert, update on pg_temp.p3_ids to authenticated;

do $t5$
declare
  v_missing text;
  v_code_writers name[];
begin
  -- Every Phase 3 RPC exists with the exact documented signature.
  -- to_regprocedure resolves a typed signature and returns NULL when it is
  -- absent; pg_get_function_identity_arguments would include parameter NAMES,
  -- which is not the documented signature.
  select string_agg(sig, ', ' order by sig) into v_missing
  from unnest(array[
    'clip_browse_campaigns()',
    'clip_join_campaign(uuid,text)',
    'clip_my_campaigns()',
    'admin_clip_rotate_code(uuid,text)',
    'admin_clip_remove_participant(uuid,text,text)',
    'admin_clip_get_campaign(uuid)']) as sig
  where to_regprocedure('public.' || sig) is null;

  perform pg_temp.ok('clipping p3: all 6 RPC signatures exist',
    v_missing is null,
    coalesce('missing: ' || v_missing, 'all 6 resolve'));

  -- authenticated can execute all 6; anon holds none.
  perform pg_temp.ok('clipping p3: authenticated may execute all 6 RPCs',
    has_function_privilege('authenticated','public.clip_browse_campaigns()','execute')
    and has_function_privilege('authenticated','public.clip_join_campaign(uuid,text)','execute')
    and has_function_privilege('authenticated','public.clip_my_campaigns()','execute')
    and has_function_privilege('authenticated','public.admin_clip_rotate_code(uuid,text)','execute')
    and has_function_privilege('authenticated','public.admin_clip_remove_participant(uuid,text,text)','execute')
    and has_function_privilege('authenticated','public.admin_clip_get_campaign(uuid)','execute'));

  perform pg_temp.ok('clipping p3: anon may execute none of the 6 RPCs',
    not has_function_privilege('anon','public.clip_browse_campaigns()','execute')
    and not has_function_privilege('anon','public.clip_join_campaign(uuid,text)','execute')
    and not has_function_privilege('anon','public.clip_my_campaigns()','execute')
    and not has_function_privilege('anon','public.admin_clip_rotate_code(uuid,text)','execute')
    and not has_function_privilege('anon','public.admin_clip_remove_participant(uuid,text,text)','execute')
    and not has_function_privilege('anon','public.admin_clip_get_campaign(uuid)','execute'));

  -- Phase 3 ships no schema: the code path stays RPC-only, and the documented
  -- p_notes parameter is accepted without ever being stored.
  perform pg_temp.ok('clipping p3: authenticated holds no direct DML on participations',
    not has_table_privilege('authenticated','public.clip_campaign_participants','insert')
    and not has_table_privilege('authenticated','public.clip_campaign_participants','update')
    and not has_table_privilege('authenticated','public.clip_campaign_participants','delete')
    and not has_table_privilege('anon','public.clip_campaign_participants','insert'));

  perform pg_temp.ok('clipping p3: no schema change - p_notes is intentionally not stored',
    not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'clip_campaign_participants'
        and column_name = 'notes'),
    'the join RPC takes p_notes for arity parity and drops it');

  -- Creator realtime: participation rows are in the publication since the
  -- views-recalc change, so an admin decision reaches the creator's campaign
  -- detail without a refresh. Delivery stays RLS-filtered to own rows.
  perform pg_temp.ok('clipping p3: participations are in the realtime publication',
    exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'clip_campaign_participants'));

  -- Gate line: "no RPC exists to edit a code". Review cannot prove a negative,
  -- so prove it structurally: the only function in public whose body assigns a
  -- clip_code is the audited rotation. A future migration that slips in a code
  -- editor fails here rather than in review. The pattern deliberately matches
  -- `set clip_code =` and ignores set_config('paypage.clip_code_write', ...),
  -- which is the rotation announcing its own write to the immutability trigger.
  select coalesce(array_agg(f.proname order by f.proname), '{}'::name[])
  into v_code_writers
  from pg_proc f
  join pg_namespace ns on ns.oid = f.pronamespace
  where ns.nspname = 'public'
    and f.prosrc ~* 'set\s+(public\.)?clip_code\s*=';

  perform pg_temp.ok('clipping p3: no RPC edits a clip code except audited rotation',
    v_code_writers = array['admin_clip_rotate_code']::name[],
    v_code_writers::text);
end $t5$;

-- ---------------------------------------------------------------------------
-- Phase 3 fixtures (postgres): the Phase 1 campaign is a DRAFT and cannot be
-- joined, so five more campaigns are published to exercise every branch of the
-- joinability decision, plus a paused one that must stay hidden.
-- ---------------------------------------------------------------------------
do $setup_p3$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_future uuid;
  v_ended uuid;
  v_full uuid;
  v_paused uuid;
  v_drained uuid;
begin
  select admin_uuid, creator_a, creator_b into v_admin, v_a, v_b
  from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- Every insert is a draft: the lifecycle guard refuses anything else.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, participant_limit,
    starts_at, ends_at, created_by)
  values (
    'Phase 3 Open Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p3-open',
    array['instagram'], 5000.00, 50.0000, null,
    now() - interval '1 hour', now() + interval '30 days', v_admin)
  returning id into v_open;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 3 Future Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'Starts next week.',
    'https://drive.google.com/drive/folders/clip-p3-future',
    array['youtube'], 5000.00, 50.0000,
    now() + interval '7 days', v_admin)
  returning id into v_future;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, ends_at, created_by)
  values (
    'Phase 3 Ended Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'Finished last month.',
    'https://drive.google.com/drive/folders/clip-p3-ended',
    array['tiktok'], 5000.00, 50.0000,
    now() - interval '30 days', now() - interval '1 day', v_admin)
  returning id into v_ended;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, participant_limit,
    starts_at, created_by)
  values (
    'Phase 3 At Capacity Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'One slot only.',
    'https://drive.google.com/drive/folders/clip-p3-full',
    array['instagram'], 5000.00, 50.0000, 1,
    now() - interval '1 hour', v_admin)
  returning id into v_full;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 3 Budget Drained Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'Fully committed budget.',
    'https://drive.google.com/drive/folders/clip-p3-drained',
    array['instagram'], 1000.00, 50.0000,
    now() - interval '1 hour', v_admin)
  returning id into v_drained;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 3 Paused Campaign', 'Fixture description for the Clipping Phase 3 regression suite.', 'Paused by an admin.',
    'https://drive.google.com/drive/folders/clip-p3-paused',
    array['instagram'], 5000.00, 50.0000,
    now() - interval '1 hour', v_admin)
  returning id into v_paused;

  -- Publishing requires published_at the moment status leaves draft.
  update public.clip_campaigns set status = 'published', published_at = now()
  where id in (v_open, v_future, v_ended, v_full, v_drained);

  update public.clip_campaigns set status = 'paused', published_at = now()
  where id = v_paused;

  -- Committing budget is an RPC privilege announced by a transaction-local flag.
  perform set_config('paypage.clip_money', '1', true);
  update public.clip_campaigns set budget_committed = budget_total where id = v_drained;
  perform set_config('paypage.clip_money', '0', true);

  -- Take the single slot of the at-capacity campaign with creator B.
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_full, v_b, '654321');

  insert into pg_temp.p3_ids values (
    v_admin, v_a, v_b, v_open, v_future, v_ended, v_full, v_paused, v_drained, null);
end $setup_p3$;

-- ===========================================================================
-- T6: BROWSE - visibility and the can_join / reason_unavailable contract
-- ===========================================================================
set role authenticated;
do $t6$
declare
  v_a uuid;
  v_open uuid;
  v_future uuid;
  v_ended uuid;
  v_full uuid;
  v_paused uuid;
  v_drained uuid;
  v_r jsonb;
  v_ids jsonb;
begin
  select creator_a, p3_open, p3_future, p3_ended, p3_full, p3_paused, p3_drained
  into v_a, v_open, v_future, v_ended, v_full, v_paused, v_drained
  from pg_temp.p3_ids;
  if v_a is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.clip_browse_campaigns();
  perform pg_temp.ok('clipping p3 browse: ok', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_ids := coalesce(v_r -> 'campaigns', '[]'::jsonb);

  perform pg_temp.ok('clipping p3 browse: paused campaign is hidden',
    not exists (select 1 from jsonb_array_elements(v_ids) c where c ->> 'id' = v_paused::text),
    'paused must never be listed');

  perform pg_temp.ok('clipping p3 browse: the Phase 1 draft fixture is hidden',
    not exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'title' = 'Phase 1 Foundation Campaign'),
    'a draft campaign must never be listed');

  perform pg_temp.ok('clipping p3 browse: open campaign is joinable',
    exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_open::text
        and (c ->> 'can_join')::boolean is true
        and c -> 'reason_unavailable' = 'null'::jsonb),
    coalesce((select c::text from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_open::text), '(absent)'));

  perform pg_temp.ok('clipping p3 browse: future campaign reports starts_on',
    exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_future::text
        and (c ->> 'can_join')::boolean is false
        and c ->> 'reason_unavailable' = 'starts_on'),
    coalesce((select c::text from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_future::text), '(absent)'));

  perform pg_temp.ok('clipping p3 browse: ended campaign reports ended, not auto-closed',
    exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_ended::text
        and (c ->> 'can_join')::boolean is false
        and c ->> 'reason_unavailable' = 'ended'),
    coalesce((select c::text from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_ended::text), '(absent)'));

  perform pg_temp.ok('clipping p3 browse: campaign at participant_limit reports campaign_full',
    exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_full::text
        and (c ->> 'can_join')::boolean is false
        and c ->> 'reason_unavailable' = 'campaign_full'
        and (c ->> 'participant_count')::int = 1),
    coalesce((select c::text from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_full::text), '(absent)'));

  perform pg_temp.ok('clipping p3 browse: fully committed budget reports campaign_full',
    exists (select 1 from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_drained::text
        and (c ->> 'can_join')::boolean is false
        and c ->> 'reason_unavailable' = 'campaign_full'
        and (c ->> 'budget_remaining')::numeric = 0),
    coalesce((select c::text from jsonb_array_elements(v_ids) c
      where c ->> 'id' = v_drained::text), '(absent)'));
end $t6$;
reset role;

-- anon is structurally shut out of browse.
set role anon;
do $t6b$
begin
  begin
    perform public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p3 browse: anon is refused', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 browse: anon is refused', true);
  end;
end $t6b$;
reset role;

-- An admin profile is not a creator: the inline guard refuses it.
set role authenticated;
do $t6c$
declare
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where admin_uuid is not null) then return; end if;
  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    v_r := public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p3 browse: an admin profile is not_authorized',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 browse: an admin profile is not_authorized', true);
  end;
end $t6c$;
reset role;

-- ===========================================================================
-- T7: JOIN - code issuance, idempotency, and every refusal path
-- ===========================================================================
set role authenticated;
do $t7$
declare
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_future uuid;
  v_ended uuid;
  v_full uuid;
  v_paused uuid;
  v_r jsonb;
  v_code text;
  v_part uuid;
  v_audit bigint;
  v_ledger bigint;
begin
  select creator_a, creator_b, p3_open, p3_future, p3_ended, p3_full, p3_paused
  into v_a, v_b, v_open, v_future, v_ended, v_full, v_paused
  from pg_temp.p3_ids;
  if v_a is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- 7.1 Unknown campaign.
  v_r := public.clip_join_campaign(gen_random_uuid());
  perform pg_temp.ok('clipping p3 join: unknown campaign is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_not_found', v_r::text);

  -- 7.2 Not open. A paused campaign failing here is what makes Phase 2's pause
  -- meaningful, so it is asserted separately from the schedule cases.
  v_r := public.clip_join_campaign(v_paused);
  perform pg_temp.ok('clipping p3 join: paused campaign is campaign_not_open',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_not_open', v_r::text);

  v_r := public.clip_join_campaign(v_future);
  perform pg_temp.ok('clipping p3 join: future campaign is campaign_not_open',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_not_open', v_r::text);

  v_r := public.clip_join_campaign(v_ended);
  perform pg_temp.ok('clipping p3 join: ended campaign is campaign_not_open',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_not_open', v_r::text);

  -- 7.3 At participant_limit. Capacity is checked before existing
  -- participation, so a repeat join on a full campaign reports full.
  v_r := public.clip_join_campaign(v_full);
  perform pg_temp.ok('clipping p3 join: campaign at participant_limit is campaign_full',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_full', v_r::text);

  -- 7.4 Happy path.
  v_r := public.clip_join_campaign(v_open);
  v_code := v_r ->> 'clip_code';
  perform pg_temp.ok('clipping p3 join: an open campaign issues a code',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unchanged')::boolean is false
    and v_r ->> 'campaign_id' = v_open::text
    and v_r -> 'joined_at' is not null,
    v_r::text);

  perform pg_temp.ok('clipping p3 join: the issued code is 6 digits in 100000..999999',
    v_code is not null and v_code ~ '^[0-9]{6}$' and v_code::int between 100000 and 999999,
    coalesce(v_code, '(null)'));

  -- 7.5 Idempotent: the repeat returns the SAME code and inserts nothing.
  v_r := public.clip_join_campaign(v_open);
  perform pg_temp.ok('clipping p3 join: a repeat join is unchanged and returns the same code',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unchanged')::boolean is true
    and (v_r ->> 'clip_code') = v_code,
    v_r::text);

  perform pg_temp.ok('clipping p3 join: a repeat join created no second participation',
    (select count(*) from public.clip_campaign_participants
      where campaign_id = v_open and creator_id = v_a) = 1);

  -- 7.6 The participation row is the record. No admin audit row is fabricated
  -- for a creator's own join, and no money moves.
  select id into v_part from public.clip_campaign_participants
  where campaign_id = v_open and creator_id = v_a;

  select count(*) into v_audit from public.admin_audit_log where entity_id = v_part;
  perform pg_temp.ok('clipping p3 join: no admin audit row is written for a creator join',
    v_audit = 0, 'found ' || v_audit::text);

  select count(*) into v_ledger from public.ledger_entries where reference_id = v_part;
  perform pg_temp.ok('clipping p3 join: joining writes no ledger entry',
    v_ledger = 0, 'found ' || v_ledger::text);

  -- 7.7 browse now reads already_joined, which outranks every other reason.
  v_r := public.clip_browse_campaigns();
  perform pg_temp.ok('clipping p3 browse: a joined campaign reads already_joined',
    exists (select 1 from jsonb_array_elements(coalesce(v_r -> 'campaigns','[]'::jsonb)) c
      where c ->> 'id' = v_open::text
        and (c ->> 'can_join')::boolean is false
        and c ->> 'reason_unavailable' = 'already_joined'),
    coalesce((select c::text from jsonb_array_elements(coalesce(v_r -> 'campaigns','[]'::jsonb)) c
      where c ->> 'id' = v_open::text), '(absent)'));

  -- 7.8 Two creators in one campaign never share a code.
  perform pg_temp.impersonate(v_b);
  v_r := public.clip_join_campaign(v_open);
  perform pg_temp.ok('clipping p3 join: a second creator gets a different code',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'clip_code') is distinct from v_code
    and (v_r ->> 'clip_code') ~ '^[0-9]{6}$',
    v_r::text);
end $t7$;
reset role;

-- A repeat join on a campaign that filled up AFTER joining must report full,
-- proving the documented capacity-before-existing ordering.
set role authenticated;
do $t7b$
declare
  v_b uuid;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_b is not null) then return; end if;
  select creator_b into v_b from pg_temp.p3_ids;

  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_join_campaign((select p3_full from pg_temp.p3_ids));
  perform pg_temp.ok('clipping p3 join: a repeat join on a filled campaign is campaign_full',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_full', v_r::text);
end $t7b$;
reset role;

-- A suspended creator is refused before the campaign is even read.
do $t7c$
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_a is not null) then return; end if;
  update public.profiles set is_suspended = true
  where id = (select creator_a from pg_temp.p3_ids);
end $t7c$;

set role authenticated;
do $t7d$
declare
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_a is not null) then return; end if;
  perform pg_temp.impersonate((select creator_a from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  begin
    v_r := public.clip_join_campaign((select p3_open from pg_temp.p3_ids));
    perform pg_temp.ok('clipping p3 join: a suspended creator is not_authorized',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 join: a suspended creator is not_authorized', true);
  end;

  begin
    v_r := public.clip_my_campaigns();
    perform pg_temp.ok('clipping p3 my_campaigns: a suspended creator is not_authorized',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 my_campaigns: a suspended creator is not_authorized', true);
  end;

  begin
    v_r := public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p3 browse: a suspended creator is not_authorized',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 browse: a suspended creator is not_authorized', true);
  end;
end $t7d$;
reset role;

do $t7e$
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_a is not null) then return; end if;
  update public.profiles set is_suspended = false
  where id = (select creator_a from pg_temp.p3_ids);
end $t7e$;

-- anon cannot join, not even an open campaign. The campaign id travels in a
-- transaction-local setting rather than through pg_temp.p3_ids, which anon is
-- deliberately not granted: that table also holds the admin PIN token.
do $t7f_pre$
begin
  if not exists (select 1 from pg_temp.p3_ids where p3_open is not null) then return; end if;
  perform set_config('paypage.p3_open', (select p3_open::text from pg_temp.p3_ids), true);
end $t7f_pre$;

set role anon;
do $t7f$
declare
  v_open uuid;
begin
  v_open := nullif(current_setting('paypage.p3_open', true), '')::uuid;
  if v_open is null then return; end if;
  begin
    perform public.clip_join_campaign(v_open);
    perform pg_temp.ok('clipping p3 join: anon is refused', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 join: anon is refused', true);
  end;

  begin
    perform public.clip_my_campaigns();
    perform pg_temp.ok('clipping p3 my_campaigns: anon is refused', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 my_campaigns: anon is refused', true);
  end;
end $t7f$;
reset role;

-- ===========================================================================
-- T8: MY CAMPAIGNS - own rows only, with the campaign snapshot and clip stats
-- ===========================================================================
set role authenticated;
do $t8$
declare
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_fixture uuid;
  v_r jsonb;
  v_rows jsonb;
  v_mine jsonb;
begin
  select creator_a, creator_b, p3_open into v_a, v_b, v_open from pg_temp.p3_ids;
  if v_a is null then return; end if;
  select campaign into v_fixture from pg_temp.test_ids;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.clip_my_campaigns();
  perform pg_temp.ok('clipping p3 my_campaigns: ok',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  v_rows := coalesce(v_r -> 'campaigns', '[]'::jsonb);
  perform pg_temp.ok('clipping p3 my_campaigns: includes the campaign just joined',
    exists (select 1 from jsonb_array_elements(v_rows) c where c ->> 'campaign_id' = v_open::text),
    'row count ' || jsonb_array_length(v_rows)::text);

  -- Isolation: the payload holds exactly the caller's participations and
  -- nothing else. RLS already limits the sub-select to the caller, so this also
  -- proves the projection never widens the audience.
  perform pg_temp.ok('clipping p3 my_campaigns: returns exactly the caller''s participations',
    jsonb_array_length(v_rows) = (
      select count(*) from public.clip_campaign_participants where creator_id = v_a),
    'payload ' || jsonb_array_length(v_rows)::text || ' vs owned ' || (
      select count(*) from public.clip_campaign_participants where creator_id = v_a)::text);

  perform pg_temp.ok('clipping p3 my_campaigns: no participation_id belongs to another creator',
    not exists (
      select 1 from jsonb_array_elements(v_rows) c
      where not exists (
        select 1 from public.clip_campaign_participants p
        where p.id = (c ->> 'participation_id')::uuid and p.creator_id = v_a)),
    'every projected participation_id resolves to the caller''s own row');

  select c into v_mine from jsonb_array_elements(v_rows) c
  where c ->> 'campaign_id' = v_open::text;
  if v_mine is null then
    perform pg_temp.ok('clipping p3 my_campaigns: row shape', false, 'joined campaign absent');
    return;
  end if;

  perform pg_temp.ok('clipping p3 my_campaigns: the row carries the 6-digit code',
    v_mine ->> 'clip_code' ~ '^[0-9]{6}$', coalesce(v_mine ->> 'clip_code', '(null)'));

  perform pg_temp.ok('clipping p3 my_campaigns: the row carries the campaign snapshot',
    v_mine ->> 'title' = 'Phase 3 Open Campaign'
    and v_mine ->> 'campaign_status' = 'published'
    and v_mine ->> 'participation_status' = 'active'
    and v_mine -> 'platforms' is not null
    and (v_mine ->> 'budget_remaining')::numeric is not null
    and (v_mine ->> 'payout_per_1k_views')::numeric is not null,
    left(v_mine::text, 240));

  -- The campaign detail page reads the brief from the participation payload,
  -- because a paused campaign disappears from browse while a joined creator
  -- must still be able to read instructions and open the resources link.
  perform pg_temp.ok('clipping p3 my_campaigns: the row carries the campaign brief',
    v_mine ->> 'instructions' = 'Post a reel with your 6-digit code in the caption.'
    and v_mine ->> 'drive_url' = 'https://drive.google.com/drive/folders/clip-p3-open',
    left(v_mine::text, 240));

  perform pg_temp.ok('clipping p3 my_campaigns: clip stats are zero for a fresh join',
    (v_mine ->> 'clip_count')::int = 0
    and (v_mine ->> 'pending_clips')::int = 0
    and (v_mine ->> 'approved_clips')::int = 0,
    'clip_count=' || coalesce(v_mine ->> 'clip_count', '(null)'));

  -- The Phase 1 fixture already has one submitted clip, so its stats must
  -- surface as 1 rather than 0. Its review row is a claim, which leaves the
  -- clip pending: the clip status, not the review count, drives the stat.
  if v_fixture is not null then
    perform pg_temp.ok('clipping p3 my_campaigns: the Phase 1 clip counts as pending',
      exists (select 1 from jsonb_array_elements(v_rows) c
        where c ->> 'campaign_id' = v_fixture::text
          and (c ->> 'clip_count')::int = 1
          and (c ->> 'pending_clips')::int = 1
          and (c ->> 'approved_clips')::int = 0),
      coalesce((select c::text from jsonb_array_elements(v_rows) c
        where c ->> 'campaign_id' = v_fixture::text), '(absent)'));
  end if;

  -- Creator B holds a different set entirely.
  perform pg_temp.impersonate(v_b);
  v_rows := coalesce((public.clip_my_campaigns() -> 'campaigns'), '[]'::jsonb);
  perform pg_temp.ok('clipping p3 my_campaigns: creator B sees only its own rows',
    exists (select 1 from jsonb_array_elements(v_rows) c
      where c ->> 'campaign_id' = v_open::text)
    and (v_fixture is null or not exists (select 1 from jsonb_array_elements(v_rows) c
      where c ->> 'campaign_id' = v_fixture::text)),
    'row count ' || jsonb_array_length(v_rows)::text);
end $t8$;
reset role;

-- ===========================================================================
-- T9: ADMIN ROTATE - PIN gate, new code, audit, snapshot immutability
-- ===========================================================================
-- A PIN token is minted the way every other admin suite mints one. A dedicated
-- PIN is used because admin_set_pin refuses the last three PINs by hash.
set role authenticated;
do $t9a$
declare
  v_r jsonb;
  v_token text;
begin
  if not exists (select 1 from pg_temp.p3_ids where admin_uuid is not null) then return; end if;

  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_set_pin('604913');
  if (v_r ->> 'ok')::boolean is not true then
    -- A pre-existing PIN cannot be replaced without a token of its own, so the
    -- PIN-gated groups below self-skip instead of reporting a false failure.
    raise notice 'SKIP: admin PIN already set and unreplaceable here: %', v_r::text;
    return;
  end if;
  perform pg_temp.ok('clipping p3 rotate: first-time PIN set succeeds', true, v_r::text);

  v_r := public.admin_verify_access('604913');
  v_token := v_r ->> 'token';
  perform pg_temp.ok('clipping p3 rotate: the correct PIN issues a usable token',
    v_token is not null and public.admin_token_valid(v_token) is true, v_r::text);

  update pg_temp.p3_ids set pin_token = v_token;
end $t9a$;
reset role;

set role authenticated;
do $t9b$
declare
  v_a uuid;
  v_part uuid;
  v_old text;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where pin_token is not null) then return; end if;
  select creator_a into v_a from pg_temp.p3_ids;

  select id, clip_code into v_part, v_old
  from public.clip_campaign_participants
  where campaign_id = (select p3_open from pg_temp.p3_ids) and creator_id = v_a;
  if v_part is null then return; end if;

  -- A creator is not an admin, whatever PIN they hold.
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.admin_clip_rotate_code(v_part, '604913');
    perform pg_temp.ok('clipping p3 rotate: a creator is not_authorized', false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 rotate: a creator is not_authorized', true);
  end;

  -- A wrong PIN is refused, and refuses before touching the row.
  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  begin
    v_r := public.admin_clip_rotate_code(v_part, '999999');
    perform pg_temp.ok('clipping p3 rotate: a wrong PIN is not_authorized', false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 rotate: a wrong PIN is not_authorized', true);
  end;

  perform pg_temp.ok('clipping p3 rotate: a refused rotate leaves the code untouched',
    (select clip_code from public.clip_campaign_participants where id = v_part) = v_old
    and (select code_rotated_at from public.clip_campaign_participants where id = v_part) is null,
    v_old);
end $t9b$;
reset role;

set role authenticated;
do $t9c$
declare
  v_part uuid;
  v_old text;
  v_new text;
  v_token text;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where pin_token is not null) then return; end if;
  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select pin_token into v_token from pg_temp.p3_ids;

  select id, clip_code into v_part, v_old
  from public.clip_campaign_participants
  where campaign_id = (select p3_open from pg_temp.p3_ids)
    and creator_id = (select creator_a from pg_temp.p3_ids);
  if v_part is null then return; end if;

  -- An unknown participation is a documented error, not an exception.
  v_r := public.admin_clip_rotate_code(gen_random_uuid(), v_token);
  perform pg_temp.ok('clipping p3 rotate: unknown participation is participation_not_found',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'participation_not_found', v_r::text);

  v_r := public.admin_clip_rotate_code(v_part, v_token);
  v_new := v_r ->> 'clip_code';
  perform pg_temp.ok('clipping p3 rotate: issues a new 6-digit code',
    (v_r ->> 'ok')::boolean is true
    and v_new ~ '^[0-9]{6}$'
    and v_new is distinct from v_old
    and v_r -> 'rotated_at' is not null,
    v_r::text);

  perform pg_temp.ok('clipping p3 rotate: the row records code_rotated_at',
    (select code_rotated_at is not null
      from public.clip_campaign_participants where id = v_part));

  perform pg_temp.ok('clipping p3 rotate: exactly one admin.clip.code_rotate audit row',
    (select count(*) from public.admin_audit_log
      where action = 'admin.clip.code_rotate'
        and entity_id = v_part
        and entity_type = 'clip_campaign_participants') = 1,
    'found ' || (select count(*) from public.admin_audit_log
      where action = 'admin.clip.code_rotate' and entity_id = v_part)::text);

  perform pg_temp.ok('clipping p3 rotate: the audit row records previous_code and new_code',
    exists (select 1 from public.admin_audit_log
      where action = 'admin.clip.code_rotate' and entity_id = v_part
        and details ->> 'previous_code' = v_old
        and details ->> 'new_code' = v_new),
    coalesce((select details::text from public.admin_audit_log
      where action = 'admin.clip.code_rotate' and entity_id = v_part), '(absent)'));

  -- The rotated code is what the creator's My Campaigns now serves.
  perform pg_temp.impersonate((select creator_a from pg_temp.p3_ids));
  perform pg_temp.ok('clipping p3 rotate: My Campaigns serves the rotated code',
    exists (select 1
      from jsonb_array_elements(coalesce(public.clip_my_campaigns() -> 'campaigns','[]'::jsonb)) c
      where c ->> 'campaign_id' = (select p3_open::text from pg_temp.p3_ids)
        and c ->> 'clip_code' = v_new));
end $t9c$;
reset role;

-- Rotating the Phase 1 fixture participation, which already HAS a clip, proves
-- the snapshot claim instead of merely allowing for it.
set role authenticated;
do $t9d$
declare
  v_part uuid;
  v_token text;
  v_old text;
  v_new text;
  v_snap text;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where pin_token is not null) then return; end if;
  select participation into v_part from pg_temp.test_ids;
  if v_part is null then return; end if;

  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select pin_token into v_token from pg_temp.p3_ids;

  select clip_code into v_old from public.clip_campaign_participants where id = v_part;
  select clip_code_snapshot into v_snap from public.clips where participation_id = v_part;
  if v_old is null or v_snap is null then return; end if;

  v_r := public.admin_clip_rotate_code(v_part, v_token);
  v_new := v_r ->> 'clip_code';
  perform pg_temp.ok('clipping p3 rotate: rotates a participation that already has a clip',
    (v_r ->> 'ok')::boolean is true and v_new is distinct from v_old,
    v_r::text);

  perform pg_temp.ok('clipping p3 rotate: the posted clip keeps its pre-rotation snapshot',
    (select clip_code_snapshot from public.clips where participation_id = v_part) = v_snap
    and v_snap = v_old,
    'snapshot=' || v_snap || ' old=' || v_old || ' new=' || coalesce(v_new, '(null)'));
end $t9d$;
reset role;

-- ===========================================================================
-- T10: ADMIN REMOVE - reason discipline, PIN gate, audit, no money movement
-- ===========================================================================
set role authenticated;
do $t10a$
declare
  v_part uuid;
  v_token text;
  v_r jsonb;
  v_budget numeric(12,2);
  v_ledger bigint;
  v_rewards bigint;
begin
  if not exists (select 1 from pg_temp.p3_ids where pin_token is not null) then return; end if;
  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select pin_token into v_token from pg_temp.p3_ids;

  select id into v_part from public.clip_campaign_participants
  where campaign_id = (select p3_open from pg_temp.p3_ids)
    and creator_id = (select creator_b from pg_temp.p3_ids);
  if v_part is null then return; end if;

  -- A blank or whitespace-only reason is refused.
  begin
    v_r := public.admin_clip_remove_participant(v_part, '   ', v_token);
    perform pg_temp.ok('clipping p3 remove: a blank reason is invalid_reason',
      false, coalesce(v_r::text, ''));
  exception when invalid_parameter_value then
    perform pg_temp.ok('clipping p3 remove: a blank reason is invalid_reason', true);
  end;

  -- A wrong PIN is refused and leaves the row active.
  begin
    v_r := public.admin_clip_remove_participant(v_part, 'spam account', '999999');
    perform pg_temp.ok('clipping p3 remove: a wrong PIN is not_authorized', false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 remove: a wrong PIN is not_authorized', true);
  end;

  perform pg_temp.ok('clipping p3 remove: a refused removal leaves status active',
    (select status from public.clip_campaign_participants where id = v_part) = 'active');

  -- Money baseline before the removal.
  select budget_committed into v_budget from public.clip_campaigns
  where id = (select p3_open from pg_temp.p3_ids);
  select count(*) into v_ledger from public.ledger_entries;
  select count(*) into v_rewards from public.clip_rewards;

  v_r := public.admin_clip_remove_participant(v_part, 'Confirmed fraudulent account', v_token);
  perform pg_temp.ok('clipping p3 remove: removes the participant',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is false, v_r::text);

  perform pg_temp.ok('clipping p3 remove: status becomes removed_by_admin',
    (select status from public.clip_campaign_participants where id = v_part) = 'removed_by_admin');

  perform pg_temp.ok('clipping p3 remove: exactly one campaign.remove_participant audit row',
    (select count(*) from public.admin_audit_log
      where action = 'campaign.remove_participant'
        and entity_id = v_part
        and entity_type = 'clip_campaign_participants') = 1,
    'found ' || (select count(*) from public.admin_audit_log
      where action = 'campaign.remove_participant' and entity_id = v_part)::text);

  perform pg_temp.ok('clipping p3 remove: the audit row carries the trimmed reason',
    (select details ->> 'reason' from public.admin_audit_log
      where action = 'campaign.remove_participant' and entity_id = v_part)
      = 'Confirmed fraudulent account',
    coalesce((select details::text from public.admin_audit_log
      where action = 'campaign.remove_participant' and entity_id = v_part), '(absent)'));

  -- Idempotent.
  v_r := public.admin_clip_remove_participant(v_part, 'Confirmed fraudulent account', v_token);
  perform pg_temp.ok('clipping p3 remove: a repeat removal is unchanged',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true, v_r::text);

  perform pg_temp.ok('clipping p3 remove: a repeat removal adds no second audit row',
    (select count(*) from public.admin_audit_log
      where action = 'campaign.remove_participant' and entity_id = v_part) = 1);

  -- Money neutrality: a removal never touches budget or finance.
  perform pg_temp.ok('clipping p3 remove: budget_committed is untouched',
    (select budget_committed from public.clip_campaigns
      where id = (select p3_open from pg_temp.p3_ids)) = v_budget,
    v_budget::text);

  perform pg_temp.ok('clipping p3 remove: no ledger entry and no reward is written',
    (select count(*) from public.ledger_entries) = v_ledger
    and (select count(*) from public.clip_rewards) = v_rewards,
    'ledger ' || (select count(*) from public.ledger_entries)::text ||
    ' rewards ' || (select count(*) from public.clip_rewards)::text);
end $t10a$;
reset role;

-- A removed creator cannot rejoin, and their history stays reachable.
set role authenticated;
do $t10b$
declare
  v_b uuid;
  v_open uuid;
  v_r jsonb;
  v_rows jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_b is not null) then return; end if;
  select creator_b, p3_open into v_b, v_open from pg_temp.p3_ids;
  if not exists (select 1 from public.clip_campaign_participants
                 where campaign_id = v_open and creator_id = v_b
                   and status = 'removed_by_admin') then return; end if;

  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- One participation per creator, for life: re-joining returns the same row.
  v_r := public.clip_join_campaign(v_open);
  perform pg_temp.ok('clipping p3: a removed creator cannot rejoin',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unchanged')::boolean is true
    and (select status from public.clip_campaign_participants
          where campaign_id = v_open and creator_id = v_b) = 'removed_by_admin',
    v_r::text);

  -- My Campaigns still lists it, so the code and any rewards stay reachable.
  v_rows := coalesce(public.clip_my_campaigns() -> 'campaigns', '[]'::jsonb);
  perform pg_temp.ok('clipping p3: a removed participation stays in My Campaigns',
    exists (select 1 from jsonb_array_elements(v_rows) c
      where c ->> 'campaign_id' = v_open::text
        and c ->> 'participation_status' = 'removed_by_admin'),
    coalesce((select c::text from jsonb_array_elements(v_rows) c
      where c ->> 'campaign_id' = v_open::text), '(absent)'));

  -- browse reads already_joined, so the Join button stays disabled.
  v_r := public.clip_browse_campaigns();
  perform pg_temp.ok('clipping p3 browse: a removed creator reads already_joined',
    exists (select 1 from jsonb_array_elements(coalesce(v_r -> 'campaigns','[]'::jsonb)) c
      where c ->> 'id' = v_open::text
        and c ->> 'reason_unavailable' = 'already_joined'));
end $t10b$;
reset role;

-- ===========================================================================
-- T11: ADMIN DRAWER - the participants array the Participants tab renders
-- ===========================================================================
set role authenticated;
do $t11$
declare
  v_a uuid;
  v_open uuid;
  v_r jsonb;
  v_parts jsonb;
begin
  if not exists (select 1 from pg_temp.p3_ids where admin_uuid is not null) then return; end if;
  select creator_a, p3_open into v_a, v_open from pg_temp.p3_ids;

  perform pg_temp.impersonate((select admin_uuid from pg_temp.p3_ids));
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_clip_get_campaign(v_open);
  perform pg_temp.ok('clipping p3 drawer: returns the campaign and budget payloads',
    (v_r ->> 'ok')::boolean is true
    and v_r -> 'campaign' is not null
    and v_r -> 'budget' is not null,
    left(v_r::text, 200));

  v_parts := coalesce(v_r -> 'participants', '[]'::jsonb);
  perform pg_temp.ok('clipping p3 drawer: the participants array carries both joiners',
    jsonb_array_length(v_parts) = 2
    and exists (select 1 from jsonb_array_elements(v_parts) p
      where p ->> 'creator_id' = v_a::text
        and p ->> 'clip_code' ~ '^[0-9]{6}$'
        and p ->> 'creator_email' is not null
        and p ->> 'status' is not null),
    'count ' || jsonb_array_length(v_parts)::text || ' ' || left(v_parts::text, 300));

  perform pg_temp.ok('clipping p3 drawer: the rotation timestamp reaches the drawer',
    exists (select 1 from jsonb_array_elements(v_parts) p
      where p ->> 'creator_id' = v_a::text and p ->> 'code_rotated_at' is not null),
    'a rotated participation must surface code_rotated_at');

  perform pg_temp.ok('clipping p3 drawer: participant_count matches the array length',
    (v_r -> 'campaign' ->> 'participant_count')::int = jsonb_array_length(v_parts),
    'count ' || (v_r -> 'campaign' ->> 'participant_count'));

  v_r := public.admin_clip_get_campaign(gen_random_uuid());
  perform pg_temp.ok('clipping p3 drawer: unknown campaign is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and v_r ->> 'error' = 'campaign_not_found', v_r::text);

  -- A creator cannot reach the admin drawer.
  perform pg_temp.impersonate(v_a);
  begin
    v_r := public.admin_clip_get_campaign(v_open);
    perform pg_temp.ok('clipping p3 drawer: a creator is not_authorized', false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3 drawer: a creator is not_authorized', true);
  end;
end $t11$;
reset role;

-- ===========================================================================
-- T12: RPC-ONLY WRITES - no creator DML path exists for the code
-- ===========================================================================
set role authenticated;
do $t12$
declare
  v_a uuid;
  v_open uuid;
  v_part uuid;
  v_rows bigint;
begin
  if not exists (select 1 from pg_temp.p3_ids where creator_a is not null) then return; end if;
  select creator_a, p3_open into v_a, v_open from pg_temp.p3_ids;
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select id into v_part from public.clip_campaign_participants
  where campaign_id = v_open and creator_id = v_a;
  if v_part is null then return; end if;

  -- A creator cannot mint a code by inserting a participation. The future
  -- campaign is used on purpose: the creator has no participation there, so the
  -- unique (campaign_id, creator_id) key cannot be what refuses the row.
  begin
    insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
    values ((select p3_future from pg_temp.p3_ids), v_a, '999001');
    perform pg_temp.ok('clipping p3: a creator cannot INSERT a participation directly',
      false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3: a creator cannot INSERT a participation directly', true);
  end;

  -- Nor by editing a code.
  begin
    update public.clip_campaign_participants set clip_code = '999002' where id = v_part;
    perform pg_temp.ok('clipping p3: a creator cannot UPDATE a code directly',
      false, 'update succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3: a creator cannot UPDATE a code directly', true);
  end;

  -- Nor by deleting the row to rejoin cleanly.
  begin
    delete from public.clip_campaign_participants where id = v_part;
    perform pg_temp.ok('clipping p3: a creator cannot DELETE a participation directly',
      false, 'delete succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p3: a creator cannot DELETE a participation directly', true);
  end;

  select count(*) into v_rows from public.clip_campaign_participants
  where campaign_id = v_open and creator_id = v_a;
  perform pg_temp.ok('clipping p3: the joiner still holds exactly one participation',
    v_rows = 1 and (select clip_code from public.clip_campaign_participants
      where campaign_id = v_open and creator_id = v_a) is not null,
    'rows ' || v_rows::text);
end $t12$;
reset role;


-- ===========================================================================
-- T13: PHASE 4 FUNCTION SURFACE - signatures, grants, no schema, no DML
-- ===========================================================================

do $t13$
declare
  v_missing text;
  v_code_writers name[];
  v_valid_views_writers name[];
begin
  select string_agg(sig, ', ' order by sig) into v_missing
  from unnest(array[
    'clip_submit_clip(uuid,text,text,text)',
    'clip_my_clips(uuid,text)',
    'clip_clip_history(uuid)']) as sig
  where to_regprocedure('public.' || sig) is null;

  perform pg_temp.ok('clipping p4: all 3 RPC signatures exist',
    v_missing is null,
    coalesce('missing: ' || v_missing, 'all 3 resolve'));

  perform pg_temp.ok('clipping p4: authenticated may execute all 3 RPCs',
    has_function_privilege('authenticated','public.clip_submit_clip(uuid,text,text,text)','execute')
    and has_function_privilege('authenticated','public.clip_my_clips(uuid,text)','execute')
    and has_function_privilege('authenticated','public.clip_clip_history(uuid)','execute'));

  perform pg_temp.ok('clipping p4: anon may execute none of the 3 RPCs',
    not has_function_privilege('anon','public.clip_submit_clip(uuid,text,text,text)','execute')
    and not has_function_privilege('anon','public.clip_my_clips(uuid,text)','execute')
    and not has_function_privilege('anon','public.clip_clip_history(uuid)','execute'));

  -- Phase 4 changes no schema. The submission RPC takes p_note, and there is
  -- nowhere in `clips` to put it, so the column must NOT have been added.
  perform pg_temp.ok('clipping p4: no schema change - p_note is intentionally not stored',
    not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'clips'
        and column_name in ('note','rejection_note')),
    'clips keeps the Phase 1 column set; the note is validated then discarded');

  perform pg_temp.ok('clipping p4: authenticated holds no direct DML on clips',
    not has_table_privilege('authenticated','public.clips','insert')
    and not has_table_privilege('authenticated','public.clips','update')
    and not has_table_privilege('authenticated','public.clips','delete')
    and not has_table_privilege('anon','public.clips','insert')
    and not has_table_privilege('anon','public.clips','select'));

  -- Creator realtime: clips joined the publication with the views-recalc
  -- change, so an admin correcting views reaches the creator's submission
  -- detail without a refresh. Delivery stays RLS-filtered to own rows.
  perform pg_temp.ok('clipping p4: clips is in the realtime publication',
    exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
        and tablename = 'clips'));

  -- Gate line: "the creator cannot influence any money-bearing or decision-bearing
  -- field". Review cannot prove a negative, so prove it structurally: only the
  -- audited admin paths may ever assign valid_views or reviewer_id, and
  -- clip_submit_clip must appear in neither set. Phase 6 adds
  -- admin_clip_set_views, so the expected set is the two admin-writable paths:
  -- the submit RPC (which writes the initial null) and the PIN-gated correction.
  select coalesce(array_agg(f.proname order by f.proname), '{}'::name[])
  into v_valid_views_writers
  from pg_proc f
  join pg_namespace ns on ns.oid = f.pronamespace
  where ns.nspname = 'public'
    and f.prosrc ~* '(set\s+(public\.)?valid_views\s*=|insert\s+into\s+public\.clips)'
    and f.proname not in ('clips_url_guard');

  perform pg_temp.ok('clipping p4: only the audited paths write valid_views',
    v_valid_views_writers = array['admin_clip_set_views','clip_submit_clip']::name[],
    v_valid_views_writers::text);

  -- And submission must not touch the review trail: the trail holds exactly one
  -- row per real admin act, so the submission RPC cannot write clip_reviews.
  select coalesce(array_agg(f.proname order by f.proname), '{}'::name[])
  into v_code_writers
  from pg_proc f
  join pg_namespace ns on ns.oid = f.pronamespace
  where ns.nspname = 'public'
    and f.prosrc ~* 'insert\s+into\s+public\.clip_reviews';

  perform pg_temp.ok('clipping p4: submission writes no clip_reviews row',
    not (v_code_writers @> array['clip_submit_clip']::name[]),
    v_code_writers::text);
end $t13$;


-- ---------------------------------------------------------------------------
-- Phase 4 fixtures (postgres). Five published campaigns and five participations,
-- one per branch of the submission chain: uncapped, capped, paused, stopped and
-- a second uncapped campaign used only to prove dedupe is per campaign.
-- ---------------------------------------------------------------------------
create temp table pg_temp.p4_ids (
  p4_open uuid,
  p4_capped uuid,
  p4_paused uuid,
  p4_stopped uuid,
  p4_other uuid,
  part_open uuid,
  part_capped uuid,
  part_paused uuid,
  part_stopped uuid,
  part_other uuid,
  part_open_b uuid,
  clip_ok uuid
) on commit drop;
grant select, insert, update on pg_temp.p4_ids to authenticated;

do $setup_p4$
declare
  v_admin uuid;
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_capped uuid;
  v_paused uuid;
  v_stopped uuid;
  v_other uuid;
  v_part_open uuid;
  v_part_capped uuid;
  v_part_paused uuid;
  v_part_stopped uuid;
  v_part_other uuid;
  v_part_open_b uuid;
  v_clip uuid;
begin
  select admin_uuid, creator_a, creator_b into v_admin, v_a, v_b
  from pg_temp.test_ids;
  if v_admin is null then return; end if;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, ends_at, created_by)
  values (
    'Phase 4 Open Campaign', 'Fixture description for the Clipping Phase 4 regression suite.', 'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p4-open',
    array['instagram','youtube','tiktok'], 5000.00, 50.0000,
    now() - interval '1 hour', now() + interval '30 days', v_admin)
  returning id into v_open;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, max_clips_per_creator,
    starts_at, created_by)
  values (
    'Phase 4 Capped Campaign', 'Fixture description for the Clipping Phase 4 regression suite.', 'One clip only.',
    'https://drive.google.com/drive/folders/clip-p4-capped',
    array['instagram'], 5000.00, 50.0000, 1,
    now() - interval '1 hour', v_admin)
  returning id into v_capped;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 4 Paused Campaign', 'Fixture description for the Clipping Phase 4 regression suite.', 'Paused by an admin.',
    'https://drive.google.com/drive/folders/clip-p4-paused',
    array['instagram'], 5000.00, 50.0000,
    now() - interval '1 hour', v_admin)
  returning id into v_paused;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 4 Stopped Campaign', 'Fixture description for the Clipping Phase 4 regression suite.', 'Participation was stopped.',
    'https://drive.google.com/drive/folders/clip-p4-stopped',
    array['instagram'], 5000.00, 50.0000,
    now() - interval '1 hour', v_admin)
  returning id into v_stopped;

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, created_by)
  values (
    'Phase 4 Other Campaign', 'Fixture description for the Clipping Phase 4 regression suite.', 'A second brief for the same creator.',
    'https://drive.google.com/drive/folders/clip-p4-other',
    array['instagram'], 5000.00, 50.0000,
    now() - interval '1 hour', v_admin)
  returning id into v_other;

  update public.clip_campaigns set status = 'published', published_at = now()
  where id in (v_open, v_capped, v_stopped, v_other);
  update public.clip_campaigns set status = 'paused', published_at = now()
  where id = v_paused;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_open, v_a, '410001') returning id into v_part_open;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_capped, v_a, '410002') returning id into v_part_capped;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_paused, v_a, '410003') returning id into v_part_paused;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_stopped, v_a, '410004') returning id into v_part_stopped;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_other, v_a, '410005') returning id into v_part_other;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_open, v_b, '410006') returning id into v_part_open_b;

  -- The stopped branch needs the participation itself inactive. The campaign is
  -- published and in schedule so that a refusal can only be not_participant.
  update public.clip_campaign_participants
  set status = 'stopped', stopped_at = now()
  where id = v_part_stopped;

  insert into pg_temp.p4_ids values (
    v_open, v_capped, v_paused, v_stopped, v_other,
    v_part_open, v_part_capped, v_part_paused, v_part_stopped, v_part_other,
    v_part_open_b, v_clip);
end $setup_p4$;

-- A tiny wrapper so the corpus assertions read as one-liners: the canonical
-- value on success, or 'ERR:<code>' on the raised refusal.
create function pg_temp.p4_canon(p_platform text, p_url text)
returns text language plpgsql as $canon_fn$
begin
  return public.clip_canonicalize_url(p_platform, p_url);
exception when others then
  return 'ERR:' || sqlerrm;
end $canon_fn$;
grant execute on function pg_temp.p4_canon(text, text) to authenticated;


-- ===========================================================================
-- T14: CANONICALISATION - the URL corpus, www. folding and idempotence
-- ===========================================================================

do $t14$
declare
  v_long text;
begin
  -- --- accepted: one canonical value per documented pattern (Phase 4 §14) ---
  perform pg_temp.ok('clipping p4 canon: instagram reel is accepted verbatim',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/C0ffeeB4r') = 'https://instagram.com/reel/C0ffeeB4r',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: instagram /p/ and /tv/ are accepted',
    pg_temp.p4_canon('instagram','https://instagram.com/p/Ab_c-12') = 'https://instagram.com/p/Ab_c-12'
    and pg_temp.p4_canon('instagram','https://instagram.com/tv/Ab_c-12') = 'https://instagram.com/tv/Ab_c-12',
    'both non-reel instagram path forms');

  perform pg_temp.ok('clipping p4 canon: youtu.be short is accepted',
    pg_temp.p4_canon('youtube','https://youtu.be/dQw4w9WgXcQ') = 'https://youtu.be/dQw4w9WgXcQ',
    pg_temp.p4_canon('youtube','https://youtu.be/dQw4w9WgXcQ'));

  perform pg_temp.ok('clipping p4 canon: youtube /shorts/ is accepted',
    pg_temp.p4_canon('youtube','https://youtube.com/shorts/abc123XYZ') = 'https://youtube.com/shorts/abc123XYZ',
    pg_temp.p4_canon('youtube','https://youtube.com/shorts/abc123XYZ'));

  perform pg_temp.ok('clipping p4 canon: m.youtube.com is accepted and NOT www-folded',
    pg_temp.p4_canon('youtube','https://m.youtube.com/shorts/abc123XYZ') = 'https://m.youtube.com/shorts/abc123XYZ',
    pg_temp.p4_canon('youtube','https://m.youtube.com/shorts/abc123XYZ'));

  perform pg_temp.ok('clipping p4 canon: tiktok video is accepted',
    pg_temp.p4_canon('tiktok','https://tiktok.com/@user.name/video/7123456789012345678')
      = 'https://tiktok.com/@user.name/video/7123456789012345678',
    pg_temp.p4_canon('tiktok','https://tiktok.com/@user.name/video/7123456789012345678'));

  -- --- www. folding, the Phase 4 correction to Phase 1 ---
  perform pg_temp.ok('clipping p4 canon: a leading www. is stripped',
    pg_temp.p4_canon('instagram','https://www.instagram.com/reel/C0ffeeB4r') = 'https://instagram.com/reel/C0ffeeB4r',
    pg_temp.p4_canon('instagram','https://www.instagram.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: an uppercase WWW. is folded too',
    pg_temp.p4_canon('youtube','https://WWW.YouTube.com/shorts/abc123XYZ') = 'https://youtube.com/shorts/abc123XYZ',
    pg_temp.p4_canon('youtube','https://WWW.YouTube.com/shorts/abc123XYZ'));

  -- Host case is irrelevant, path case is not.
  perform pg_temp.ok('clipping p4 canon: host case folds but path case is preserved',
    pg_temp.p4_canon('instagram','https://INSTAGRAM.com/reel/C0ffeeB4r') = 'https://instagram.com/reel/C0ffeeB4r',
    pg_temp.p4_canon('instagram','https://INSTAGRAM.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: an uppercased identifier is preserved verbatim',
    pg_temp.p4_canon('youtube','https://youtu.be/AbCdEfG') = 'https://youtu.be/AbCdEfG',
    'lowercasing this would produce a dead link');

  -- --- query, fragment and trailing slash ---
  perform pg_temp.ok('clipping p4 canon: tracking query and fragment are stripped',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/C0ffeeB4r?utm_source=ig#t')
      = 'https://instagram.com/reel/C0ffeeB4r',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/C0ffeeB4r?utm_source=ig#t'));

  perform pg_temp.ok('clipping p4 canon: a trailing slash is stripped',
    pg_temp.p4_canon('instagram','https://www.instagram.com/reels/Ab_c-12/')
      = 'https://instagram.com/reels/Ab_c-12',
    pg_temp.p4_canon('instagram','https://www.instagram.com/reels/Ab_c-12/'));

  -- --- idempotence, the property the dedupe key depends on ---
  perform pg_temp.ok('clipping p4 canon: canonicalisation is idempotent on every accepted form',
    pg_temp.p4_canon('instagram', pg_temp.p4_canon('instagram','https://www.instagram.com/reel/C0ffeeB4r?utm_source=x/'))
      = pg_temp.p4_canon('instagram','https://instagram.com/reel/C0ffeeB4r')
    and pg_temp.p4_canon('youtube', pg_temp.p4_canon('youtube','https://WWW.YouTube.com/shorts/abc123XYZ/'))
      = pg_temp.p4_canon('youtube','https://youtube.com/shorts/abc123XYZ')
    and pg_temp.p4_canon('tiktok', pg_temp.p4_canon('tiktok','https://www.tiktok.com/@u.n/video/7123456789012345678'))
      = pg_temp.p4_canon('tiktok','https://tiktok.com/@u.n/video/7123456789012345678'),
    'canonicalise(canonicalise(x)) == canonicalise(x)');

  -- --- rejected ---
  perform pg_temp.ok('clipping p4 canon: http:// is refused',
    pg_temp.p4_canon('instagram','http://instagram.com/reel/C0ffeeB4r') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','http://instagram.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: a lookalike host is refused',
    pg_temp.p4_canon('instagram','https://instagram.com.evil.tld/reel/C0ffeeB4r') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','https://instagram.com.evil.tld/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: credentials in the authority are refused',
    pg_temp.p4_canon('instagram','https://user@instagram.com/reel/C0ffeeB4r') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','https://user@instagram.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: a port in the authority is refused',
    pg_temp.p4_canon('instagram','https://instagram.com:443/reel/C0ffeeB4r') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','https://instagram.com:443/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: a normal youtube video is NOT a Short',
    pg_temp.p4_canon('youtube','https://youtube.com/watch?v=dQw4w9WgXcQ') = 'ERR:invalid_url',
    pg_temp.p4_canon('youtube','https://youtube.com/watch?v=dQw4w9WgXcQ'));

  perform pg_temp.ok('clipping p4 canon: a wrong-platform URL is refused',
    pg_temp.p4_canon('instagram','https://tiktok.com/@user/video/7123456789012345678') = 'ERR:invalid_url'
    and pg_temp.p4_canon('youtube','https://instagram.com/reel/C0ffeeB4r') = 'ERR:invalid_url'
    and pg_temp.p4_canon('tiktok','https://youtu.be/dQw4w9WgXcQ') = 'ERR:invalid_url',
    'each URL is refused under the other two platforms');

  perform pg_temp.ok('clipping p4 canon: a missing path segment is refused',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/') = 'ERR:invalid_url'
    and pg_temp.p4_canon('tiktok','https://tiktok.com/@user/video/') = 'ERR:invalid_url'
    and pg_temp.p4_canon('tiktok','https://tiktok.com/video/7123456789012345678') = 'ERR:invalid_url',
    'empty or partial paths');

  perform pg_temp.ok('clipping p4 canon: a query-only link is refused',
    pg_temp.p4_canon('instagram','https://instagram.com/?utm_source=x') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','https://instagram.com/?utm_source=x'));

  perform pg_temp.ok('clipping p4 canon: a non-https scheme other than http is refused',
    pg_temp.p4_canon('instagram','ftp://instagram.com/reel/C0ffeeB4r') = 'ERR:invalid_url',
    pg_temp.p4_canon('instagram','ftp://instagram.com/reel/C0ffeeB4r'));

  perform pg_temp.ok('clipping p4 canon: an unknown platform is invalid_platform',
    pg_temp.p4_canon('vimeo','https://vimeo.com/12345678') = 'ERR:invalid_platform'
    and pg_temp.p4_canon(null,'https://instagram.com/reel/C0ffeeB4r') = 'ERR:invalid_platform',
    'platform is checked before the URL');

  perform pg_temp.ok('clipping p4 canon: whitespace-only input is refused',
    pg_temp.p4_canon('instagram','   ') = 'ERR:invalid_url'
    and pg_temp.p4_canon('instagram','') = 'ERR:invalid_url',
    'blank input');

  perform pg_temp.ok('clipping p4 canon: a unicode host is refused',
    pg_temp.p4_canon('instagram','https://instagram.com/reel/привет') = 'ERR:invalid_url'
    and pg_temp.p4_canon('instagram','https://instagrаm.com/reel/C0ffeeB4r') = 'ERR:invalid_url',
    'non-ASCII identifiers and a Cyrillic homograph host');

  -- Length is capped at 500, measured on the submitted value.
  select 'https://instagram.com/reel/' || repeat('a', 480) into v_long;
  perform pg_temp.ok('clipping p4 canon: a URL over 500 chars is refused',
    char_length(v_long) > 500 and pg_temp.p4_canon('instagram', v_long) = 'ERR:invalid_url',
    'length ' || char_length(v_long)::text);
end $t14$;


-- ===========================================================================
-- T15: SUBMISSION - the validation chain, one assertion per refusal code
-- ===========================================================================
set role authenticated;

do $t15$
declare
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_capped uuid;
  v_paused uuid;
  v_stopped uuid;
  v_other uuid;
  v_part_open uuid;
  v_part_capped uuid;
  v_part_paused uuid;
  v_part_stopped uuid;
  v_part_other uuid;
  v_part_open_b uuid;
  v_r jsonb;
  v_clip uuid;
  v_canonical text;
begin
  select t.creator_a, t.creator_b, p.p4_open, p.p4_capped, p.p4_paused, p.p4_stopped, p.p4_other,
         p.part_open, p.part_capped, p.part_paused, p.part_stopped, p.part_other, p.part_open_b
  into v_a, v_b, v_open, v_capped, v_paused, v_stopped, v_other,
       v_part_open, v_part_capped, v_part_paused, v_part_stopped, v_part_other, v_part_open_b
  from pg_temp.test_ids t cross join pg_temp.p4_ids p;
  if v_a is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- 4. Campaign not open (checked before the URL, so it wins over a bad URL).
  v_r := public.clip_submit_clip(v_part_paused, 'instagram', 'https://instagram.com/reel/P4rejectAA');
  perform pg_temp.ok('clipping p4 submit: a paused campaign is campaign_not_open',
    v_r ->> 'error' = 'campaign_not_open', v_r::text);

  -- 2. Not the owner: another creator's participation id must be refused, and
  --    must be refused identically to one that does not exist.
  v_r := public.clip_submit_clip(v_part_open_b, 'instagram', 'https://instagram.com/reel/P4rejectBB');
  perform pg_temp.ok('clipping p4 submit: another creator''s participation is not_participant',
    v_r ->> 'error' = 'not_participant', v_r::text);

  v_r := public.clip_submit_clip('00000000-0000-0000-0000-0000000000ff',
    'instagram', 'https://instagram.com/reel/P4rejectCC');
  perform pg_temp.ok('clipping p4 submit: an unknown participation is refused identically',
    v_r ->> 'error' = 'not_participant',
    'existence of a foreign participation id is not leaked');

  -- 3. A stopped participation cannot submit even though its campaign is open.
  v_r := public.clip_submit_clip(v_part_stopped, 'instagram', 'https://instagram.com/reel/P4rejectDD');
  perform pg_temp.ok('clipping p4 submit: a stopped participation is not_participant',
    v_r ->> 'error' = 'not_participant', v_r::text);

  -- 5. Platform outside the enum.
  v_r := public.clip_submit_clip(v_part_open, 'vimeo', 'https://vimeo.com/12345678');
  perform pg_temp.ok('clipping p4 submit: a platform outside the enum is invalid_platform',
    v_r ->> 'error' = 'invalid_platform', v_r::text);

  -- 6. A valid platform this campaign does not target.
  v_r := public.clip_submit_clip(v_part_capped, 'tiktok', 'https://tiktok.com/@user/video/7123456789012345678');
  perform pg_temp.ok('clipping p4 submit: a platform the campaign does not target is platform_not_in_campaign',
    v_r ->> 'error' = 'platform_not_in_campaign',
    'the capped campaign accepts instagram only');

  -- 7. URL pattern.
  v_r := public.clip_submit_clip(v_part_open, 'instagram', 'http://instagram.com/reel/P4rejectEE');
  perform pg_temp.ok('clipping p4 submit: an http URL is invalid_url',
    v_r ->> 'error' = 'invalid_url', v_r::text);

  v_r := public.clip_submit_clip(v_part_open, 'instagram', 'https://instagram.com.evil.tld/reel/P4rejectEE');
  perform pg_temp.ok('clipping p4 submit: a lookalike host is invalid_url',
    v_r ->> 'error' = 'invalid_url', v_r::text);

  v_r := public.clip_submit_clip(v_part_open, 'instagram', 'https://youtube.com/shorts/P4rejectEE');
  perform pg_temp.ok('clipping p4 submit: a wrong-platform URL is invalid_url',
    v_r ->> 'error' = 'invalid_url', v_r::text);

  -- The happy path. Every one of the three platforms' accepted forms must pass.
  v_r := public.clip_submit_clip(v_part_open, 'instagram', 'https://www.instagram.com/reel/C0ffeeB4r?utm_source=ig');
  perform pg_temp.ok('clipping p4 submit: an instagram reel succeeds',
    v_r ->> 'ok' = 'true'
      and v_r ->> 'status' = 'pending'
      and v_r ->> 'code_snapshot' = '410001'
      and v_r ->> 'clip_id' is not null,
    v_r::text);
  v_clip := (v_r ->> 'clip_id')::uuid;

  v_r := public.clip_submit_clip(v_part_open, 'youtube', 'https://youtu.be/dQw4w9WgXcQ');
  perform pg_temp.ok('clipping p4 submit: a youtu.be short succeeds',
    v_r ->> 'ok' = 'true' and v_r ->> 'status' = 'pending', v_r::text);

  v_r := public.clip_submit_clip(v_part_open, 'tiktok', 'https://tiktok.com/@user.name/video/7123456789012345678');
  perform pg_temp.ok('clipping p4 submit: a tiktok video succeeds',
    v_r ->> 'ok' = 'true' and v_r ->> 'status' = 'pending', v_r::text);

  -- The insert is server-derived: campaign and creator come from the
  -- participation, the snapshot from its code, and nothing decision-bearing.
  perform pg_temp.ok('clipping p4 submit: the inserted row is entirely server-derived',
    exists (
      select 1 from public.clips c
      where c.id = v_clip
        and c.campaign_id = v_open
        and c.participation_id = v_part_open
        and c.creator_id = v_a
        and c.clip_code_snapshot = '410001'
        and c.status = 'pending'
        and c.valid_views is null
        and c.rejection_reason is null
        and c.lapse_reason is null
        and c.reviewer_id is null
        and c.reviewed_at is null
        and c.url = 'https://www.instagram.com/reel/C0ffeeB4r?utm_source=ig'
        and c.canonical_url = 'https://instagram.com/reel/C0ffeeB4r'
    ),
    'url kept as submitted, canonical_url folded by the trigger');

  -- 9. Dedupe is by canonical URL, so tracking parameters cannot smuggle a
  --    second row for the same video into the same campaign.
  v_r := public.clip_submit_clip(v_part_open, 'instagram', 'https://instagram.com/reel/C0ffeeB4r?igsh=x');
  perform pg_temp.ok('clipping p4 submit: the same video with different tracking is duplicate_clip',
    v_r ->> 'error' = 'duplicate_clip', v_r::text);

  -- A double-click is the same refusal, not a second row.
  perform pg_temp.ok('clipping p4 submit: a double-click does not create a second row',
    (select count(*) from public.clips where participation_id = v_part_open) = 3,
    'three accepted submissions on the open campaign');

  -- ... and the same video is allowed in a DIFFERENT campaign.
  v_r := public.clip_submit_clip(v_part_other, 'instagram', 'https://instagram.com/reel/C0ffeeB4r');
  perform pg_temp.ok('clipping p4 submit: the same video in another campaign succeeds',
    v_r ->> 'ok' = 'true', 'dedupe is per campaign, not global');

  -- 8. The cap.
  v_r := public.clip_submit_clip(v_part_capped, 'instagram', 'https://instagram.com/reel/P4First000');
  perform pg_temp.ok('clipping p4 submit: the first clip on a capped campaign succeeds',
    v_r ->> 'ok' = 'true', v_r::text);

  v_r := public.clip_submit_clip(v_part_capped, 'instagram', 'https://instagram.com/reel/P4Second00');
  perform pg_temp.ok('clipping p4 submit: exceeding max_clips_per_creator is clip_limit_reached',
    v_r ->> 'error' = 'clip_limit_reached', v_r::text);

  -- A note longer than the documented 1000 chars is a malformed payload, and a
  -- short one is accepted and then discarded rather than stored.
  v_r := public.clip_submit_clip(v_part_other, 'instagram', 'https://instagram.com/reel/P4Noted001', repeat('x', 1001));
  perform pg_temp.ok('clipping p4 submit: an over-long note is invalid_payload',
    v_r ->> 'error' = 'invalid_payload', v_r::text);

  v_r := public.clip_submit_clip(v_part_other, 'instagram', 'https://instagram.com/reel/P4Noted002', 'my reel, caption has the code');
  perform pg_temp.ok('clipping p4 submit: a valid note is accepted and discarded, never stored',
    v_r ->> 'ok' = 'true'
      and not exists (
        select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'clips' and column_name = 'note'
      ),
    v_r::text);

  -- No review row is written on submission. Scoped to the Phase 4 submissions:
  -- the Phase 1 fixtures deliberately created a clip WITH a review row.
  perform pg_temp.ok('clipping p4 submit: no clip_reviews row is written on submission',
    not exists (
      select 1 from public.clip_reviews rv
      join public.clips c on c.id = rv.clip_id
      where c.campaign_id in (v_open, v_capped, v_other)),
    'the trail begins with the admin''s first action');

  -- No money: no reward, no ledger entry, and budget is untouched by intent.
  perform pg_temp.ok('clipping p4 submit: submission moves no money',
    not exists (select 1 from public.clip_rewards where campaign_id in (v_open, v_capped, v_other))
      and not exists (
        select 1 from public.clip_reviews rv
        join public.clips c on c.id = rv.clip_id
        where c.campaign_id in (v_open, v_capped, v_other)
          and rv.reward_amount is not null)
      and (select coalesce(sum(budget_committed), 0) from public.clip_campaigns
           where id in (v_open, v_capped, v_other)) = 0,
    'no clip_rewards row, no reward_amount in any review, budget_committed still 0');
end $t15$;


-- ===========================================================================
-- T16: SNAPSHOT - the code is copied server-side and survives a rotation
-- ===========================================================================
reset role;

do $t16$
declare
  v_a uuid;
  v_part_open uuid;
  v_clip uuid;
  v_before text;
  v_after text;
begin
  select t.creator_a, p.part_open into v_a, v_part_open
  from pg_temp.test_ids t cross join pg_temp.p4_ids p;
  if v_a is null then return; end if;

  select id, clip_code_snapshot into v_clip, v_before
  from public.clips
  where participation_id = v_part_open and clip_code_snapshot = '410001';
  v_before := '410001';

  -- Rotate the participation's code the way the audited RPC would: the
  -- immutability guard is announced with the transaction-local flag and demands
  -- a rotation timestamp alongside the new code.
  perform set_config('paypage.clip_code_write', '1', true);
  update public.clip_campaign_participants
  set clip_code = '419999', code_rotated_at = now()
  where id = v_part_open;
  perform set_config('paypage.clip_code_write', '0', true);

  select clip_code into v_after from public.clip_campaign_participants where id = v_part_open;

  perform pg_temp.ok('clipping p4 snapshot: the participation code really did rotate',
    v_after = '419999', 'now ' || v_after);

  perform pg_temp.ok('clipping p4 snapshot: the snapshot is unaffected by a later rotation',
    (select clip_code_snapshot from public.clips where id = v_clip) = v_before,
    'snapshot ' || (select clip_code_snapshot from public.clips where id = v_clip)
      || ' vs participation ' || v_after);

  -- The creator's own read reports the snapshot, not the live code, so the
  -- Phase 5 comparison a creator sees cannot drift.
  perform pg_temp.ok('clipping p4 snapshot: clip_my_clips reports the snapshot, not the live code',
    exists (
      select 1 from jsonb_array_elements(public.clip_my_clips() -> 'clips') c
      where c ->> 'id' = v_clip::text and c ->> 'clip_code_snapshot' = v_before),
    'the row carries the code as it was at submission');
end $t16$;


-- ===========================================================================
-- T17: CREATOR READ + RLS ISOLATION
-- ===========================================================================
set role authenticated;

do $t17$
declare
  v_a uuid;
  v_b uuid;
  v_open uuid;
  v_other uuid;
  v_part_open uuid;
  v_part_open_b uuid;
  v_r jsonb;
  v_clips jsonb;
  v_rows bigint;
  v_r1 uuid;
  v_missing uuid;
begin
  select t.creator_a, t.creator_b, p.p4_open, p.p4_other, p.part_open, p.part_open_b
  into v_a, v_b, v_open, v_other, v_part_open, v_part_open_b
  from pg_temp.test_ids t cross join pg_temp.p4_ids p;
  if v_a is null then return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- clip_my_clips returns only the caller's rows.
  v_clips := public.clip_my_clips() -> 'clips';
  perform pg_temp.ok('clipping p4 read: clip_my_clips returns rows',
    jsonb_array_length(v_clips) > 0, 'count ' || jsonb_array_length(v_clips)::text);

  perform pg_temp.ok('clipping p4 read: every returned clip belongs to the caller',
    not exists (
      select 1 from jsonb_array_elements(v_clips) c
      where exists (select 1 from public.clip_campaign_participants p
                    where p.id = (c ->> 'participation_id')::uuid
                      and p.creator_id <> v_a)),
    'no foreign participation_id in the projection');

  -- The rate fields needed for the preview travel with the row, and the reward
  -- columns are null because Phase 7 has not run.
  perform pg_temp.ok('clipping p4 read: the preview rate travels with the row and no reward exists',
    exists (
      select 1 from jsonb_array_elements(v_clips) c
      where (c ->> 'payout_per_1k_views')::numeric = 50.0000
        and c -> 'reward_amount' = 'null'::jsonb
        and c -> 'max_reward_per_submission' is not null),
    coalesce((select c::text from jsonb_array_elements(v_clips) c limit 1), '(absent)'));

  -- Filters.
  perform pg_temp.ok('clipping p4 read: filtering by campaign narrows the list',
    jsonb_array_length(public.clip_my_clips(v_open) -> 'clips') = 3
      and jsonb_array_length(public.clip_my_clips(v_other) -> 'clips') = 2,
    'three on the open campaign, two on the other');

  perform pg_temp.ok('clipping p4 read: filtering by status works and an unknown status is refused',
    jsonb_array_length(public.clip_my_clips(v_open,'pending') -> 'clips') = 3
      and jsonb_array_length(public.clip_my_clips(v_open,'approved') -> 'clips') = 0
      and (public.clip_my_clips(null,'nonsense') ->> 'error') = 'invalid_payload',
    'every clip this phase created on the open campaign is pending');

  -- The trail read answers for the caller's own clip and refuses a foreign one.
  -- Scoped to the open campaign: the Phase 1 fixture clip of this same creator
  -- deliberately carries a review row, so it is not the clip under test here.
  select (c ->> 'id')::uuid into v_r1
  from jsonb_array_elements(v_clips) c
  where c ->> 'campaign_id' = v_open::text
  order by c ->> 'submitted_at' desc
  limit 1;
  v_r := public.clip_clip_history(v_r1);
  perform pg_temp.ok('clipping p4 read: clip_clip_history returns the clip and an empty trail',
    v_r ->> 'ok' = 'true'
      and (v_r -> 'clip') is not null
      and jsonb_array_length(coalesce(v_r -> 'reviews', '[]'::jsonb)) = 0,
    v_r::text);

  v_r := public.clip_clip_history('00000000-0000-0000-0000-0000000000ee');
  perform pg_temp.ok('clipping p4 read: an unknown clip id is clip_not_found',
    v_r ->> 'error' = 'clip_not_found', v_r::text);

  -- ---- The RLS wall, read through the table rather than through the RPC ----
  -- Creator B is a participant in the SAME campaign as A. Before the Phase 4
  -- correction, clip_campaigns_brief_read let B read every one of A's clip rows
  -- because RLS policies are permissive and OR-ed together.
  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select count(*) into v_rows from public.clips;
  perform pg_temp.ok('clipping p4 rls: a co-participant reads zero clips belonging to another creator',
    v_rows = 0, 'clips visible to B: ' || v_rows::text);

  select count(*) into v_rows from public.clips where campaign_id = v_open;
  perform pg_temp.ok('clipping p4 rls: the tightened brief policy does not expose a campaign''s other clips',
    v_rows = 0, 'clips visible to B in the shared campaign: ' || v_rows::text);

  select count(*) into v_rows from public.clip_reviews;
  perform pg_temp.ok('clipping p4 rls: a creator reads no review rows of another creator',
    v_rows = 0, 'reviews visible to B: ' || v_rows::text);

  -- And B's own submission works, so the wall is isolation and not a refusal.
  v_r := public.clip_submit_clip(v_part_open_b, 'instagram', 'https://instagram.com/reel/B4ownClip');
  perform pg_temp.ok('clipping p4 rls: the same RPC still works for the second creator',
    v_r ->> 'ok' = 'true', v_r::text);

  v_missing := (v_r ->> 'clip_id')::uuid;
  v_r := public.clip_clip_history(v_missing);
  perform pg_temp.ok('clipping p4 rls: a creator can read their own new clip',
    v_r ->> 'ok' = 'true'
      and (v_r -> 'clip') ->> 'clip_code_snapshot' = '410006',
    v_r::text);

  -- A cannot read B's clip through the history RPC either.
  perform pg_temp.impersonate(v_a);
  v_r := public.clip_clip_history(v_missing);
  perform pg_temp.ok('clipping p4 rls: clip_clip_history refuses another creator''s clip',
    v_r ->> 'error' = 'clip_not_found', v_r::text);

  -- ---- No direct DML path on clips ----
  begin
    insert into public.clips (
      campaign_id, participation_id, creator_id, clip_code_snapshot,
      platform, url, canonical_url)
    values (v_open, v_part_open, v_a, '410001',
      'instagram','https://instagram.com/reel/D1rectInsert','https://instagram.com/reel/D1rectInsert');
    perform pg_temp.ok('clipping p4 rls: a creator cannot INSERT a clip directly', false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: a creator cannot INSERT a clip directly', true);
  end;

  begin
    update public.clips set valid_views = 999999
    where creator_id = v_a;
    perform pg_temp.ok('clipping p4 rls: a creator cannot UPDATE valid_views', false, 'update succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: a creator cannot UPDATE valid_views', true);
  end;

  begin
    delete from public.clips where creator_id = v_a;
    perform pg_temp.ok('clipping p4 rls: a creator cannot DELETE a clip', false, 'delete succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: a creator cannot DELETE a clip', true);
  end;
end $t17$;


-- ===========================================================================
-- T18: ANON SEES NOTHING, AND THE 11-POLICY SET IS INTACT
-- ===========================================================================

do $t18$
declare
  v_missing text;
  v_count int;
  v_rows bigint;
begin
  -- §15 fixes the policy set by name. The Phase 4 correction changed the
  -- predicate of clip_campaigns_brief_read, not its name or the count, so this
  -- must still be exactly 11.
  select count(*) into v_count
  from pg_policies
  where schemaname = 'public'
    and policyname in (
      'clip_campaigns_creator_read','clip_campaigns_admin_write',
      'clip_participants_creator_read','clip_participants_admin_write',
      'clips_creator_read','clip_campaigns_brief_read','clips_admin_write',
      'clip_reviews_creator_read','clip_reviews_admin_insert',
      'clip_rewards_creator_read','clip_rewards_admin_write');

  perform pg_temp.ok('clipping p4 rls: the §15 policy set is still exactly 11 names',
    v_count = 11, 'found ' || v_count::text);

  -- The tightened policy must still exist on clips, not have drifted onto a
  -- table where it would do nothing.
  perform pg_temp.ok('clipping p4 rls: clip_campaigns_brief_read is still on public.clips',
    exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'clips'
        and policyname = 'clip_campaigns_brief_read' and cmd = 'SELECT'),
    'name and command preserved');

  perform pg_temp.ok('clipping p4 rls: there is still no creator INSERT policy on clips',
    not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'clips' and cmd in ('INSERT','UPDATE','DELETE')),
    'submission remains RPC-only');
end $t18$;

set role anon;
do $t18b$
declare
  v_seen bigint;
begin
  perform set_config('request.jwt.claim.role', 'anon', true);

  begin
    select count(*) into v_seen from public.clips;
    perform pg_temp.ok('clipping p4 rls: anon reads zero clips', false,
      'select succeeded: ' || v_seen::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: anon reads zero clips', true);
  end;

  begin
    select count(*) into v_seen from public.clip_campaign_participants;
    perform pg_temp.ok('clipping p4 rls: anon reads zero participations', false,
      'select succeeded: ' || v_seen::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: anon reads zero participations', true);
  end;

  -- The submission RPC itself must be unreachable, not merely empty.
  begin
    perform public.clip_submit_clip(null, 'instagram', 'https://instagram.com/reel/Anon00000');
    perform pg_temp.ok('clipping p4 rls: anon cannot call the submission RPC', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p4 rls: anon cannot call the submission RPC', true);
  end;
end $t18b$;
reset role;

-- ===========================================================================
-- PHASE 5: REVIEW QUEUE, CHECKLIST, CLAIM, DEFER, REJECT
-- ===========================================================================
--
-- Fixtures: one campaign accepting all three platforms, two admins and two
-- creators with live participations, and the clips covering the branches the
-- queue has to keep apart - unclaimed, claimed, already decided, one whose
-- checklist gets stored, plus one clip reserved for defer and one for reject.
--
-- Every clip is inserted here, as postgres, because authenticated holds only
-- SELECT on public.clips: the creator-facing submission RPC is not available to
-- a test that is impersonating an admin, so the fixtures cannot be created from
-- inside the authenticated assertion groups below.
-- ---------------------------------------------------------------------------
create temp table pg_temp.p5_ids (
  p5_campaign uuid,
  p5_part_a uuid,
  p5_part_b uuid,
  p5_admin_a uuid,
  p5_admin_b uuid,
  p5_creator_a uuid,
  p5_creator_b uuid,
  p5_token text,
  p5_token_b text,
  p5_clip_free uuid,
  p5_clip_claimed uuid,
  p5_clip_checked uuid,
  p5_clip_done uuid,
  p5_clip_defer uuid,
  p5_clip_reject uuid
) on commit drop;
grant select, insert, update on pg_temp.p5_ids to authenticated;

do $setup_p5$
declare
  v_admin_a uuid;
  v_admin_b uuid;
  v_a uuid;
  v_b uuid;
  v_campaign uuid;
  v_part_a uuid;
  v_part_b uuid;
  v_r jsonb;
  v_token text;
  v_token_b text;
  v_clip_free uuid;
  v_clip_claimed uuid;
  v_clip_checked uuid;
  v_clip_done uuid;
  v_clip_defer uuid;
  v_clip_reject uuid;
begin
  select admin_uuid, creator_a, creator_b
  into v_admin_a, v_a, v_b
  from pg_temp.test_ids;
  if v_admin_a is null then return; end if;

  -- A second admin is created rather than borrowed, because "a second admin
  -- cannot steal this claim" is only a real assertion if the other id is a
  -- genuinely different admin.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p5-admin-b@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipp5adminb"}'::jsonb,
    now() - interval '2 days', now() - interval '2 days'
  ) returning id into v_admin_b;
  update public.profiles set name = 'Clip P5 Admin B', role = 'admin' where id = v_admin_b;

  -- Tokens are bound to auth.uid() by admin_token_valid, so this admin needs a
  -- PIN and a token of its own. Reusing admin_a's token here would be refused as
  -- not_authorized and would prove nothing about the claim lock.
  perform pg_temp.impersonate(v_admin_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_set_pin('605914');
  if (v_r ->> 'ok')::boolean is true then
    v_token_b := public.admin_verify_access('605914') ->> 'token';
  end if;

  -- The PIN T9 already set on this admin. Phase 5 mints its own token from that
  -- PIN rather than reading T9's temp table, so the two groups stay independent;
  -- an unreplaceable pre-existing PIN self-skips the write groups below instead
  -- of reporting a failure that is really an environment fact.
  perform pg_temp.impersonate(v_admin_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_token := public.admin_verify_access('604913') ->> 'token';

  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views,
    starts_at, ends_at, created_by)
  values (
    'Phase 5 Review Campaign', 'Fixture description for the Clipping Phase 5 regression suite.',
    'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p5',
    array['instagram','youtube','tiktok'], 9000.00, 50.0000,
    now() - interval '1 hour', now() + interval '30 days', v_admin_a)
  returning id into v_campaign;

  update public.clip_campaigns set status = 'published', published_at = now()
  where id = v_campaign;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_campaign, v_a, '510001') returning id into v_part_a;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_campaign, v_b, '510002') returning id into v_part_b;

  -- The URLs are distinct because the dedupe trigger would otherwise refuse the
  -- repeats, and clip_code_snapshot matches the participation it belongs to.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_a, v_a, 'instagram', 'https://instagram.com/reel/P5Free001',
          'https://instagram.com/reel/P5Free001', '510001')
  returning id into v_clip_free;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_b, v_b, 'youtube', 'https://youtube.com/shorts/P5Claimd2',
          'https://youtube.com/shorts/P5Claimd2', '510002')
  returning id into v_clip_claimed;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_a, v_a, 'tiktok', 'https://tiktok.com/@p5/video/735105003',
          'https://tiktok.com/@p5/video/735105003', '510001')
  returning id into v_clip_checked;

  -- Rejected up front so the "a decided clip has nothing left to claim" and
  -- "a decision is final" assertions run against a genuinely decided clip
  -- instead of a pending one that would happily accept the claim.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_b, v_b, 'instagram', 'https://instagram.com/reel/P5Done004',
          'https://instagram.com/reel/P5Done004', '510002')
  returning id into v_clip_done;

  -- Reserved for the defer group and the reject group, so those groups only
  -- ever make decisions and never share a clip with another assertion.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_b, v_b, 'instagram', 'https://instagram.com/reel/P5Defer005',
          'https://instagram.com/reel/P5Defer005', '510002')
  returning id into v_clip_defer;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
                            canonical_url, clip_code_snapshot)
  values (v_campaign, v_part_b, v_b, 'instagram', 'https://instagram.com/reel/P5Reject06',
          'https://instagram.com/reel/P5Reject06', '510002')
  returning id into v_clip_reject;

  if v_token is not null then
    perform public.admin_clip_reject_clip(
      v_clip_done, 'low_quality', 'Rejected during Phase 5 fixture setup.',
      v_token, null);
  end if;

  insert into pg_temp.p5_ids values (
    v_campaign, v_part_a, v_part_b, v_admin_a, v_admin_b, v_a, v_b,
    v_token, v_token_b,
    v_clip_free, v_clip_claimed, v_clip_checked, v_clip_done, v_clip_defer, v_clip_reject);
end $setup_p5$;

-- Canonicalises a review RPC into either its ok payload or 'ERR:<code>', so the
-- assertions below read as one-liners and a raised refusal is a value, not a
-- transaction-killing exception.
create function pg_temp.p5_call(p_rpc text, p_args jsonb)
returns jsonb language plpgsql as $p5_canon$
declare
  v_r jsonb;
begin
  v_r := case p_rpc
    when 'list'     then public.admin_clip_list_clips(
                       (p_args ->> 'campaign_id')::uuid, p_args ->> 'status',
                       p_args ->> 'platform', p_args ->> 'outcome',
                       p_args ->> 'claimed', p_args ->> 'search',
                       (p_args ->> 'limit')::int, (p_args ->> 'offset')::int)
    when 'detail'   then public.admin_clip_get_clip((p_args ->> 'clip_id')::uuid)
    when 'claim'    then public.admin_clip_claim_clip((p_args ->> 'clip_id')::uuid, p_args ->> 'pin', p_args -> 'checklist')
    when 'release'  then public.admin_clip_release_clip((p_args ->> 'clip_id')::uuid, p_args ->> 'pin', p_args -> 'checklist')
    when 'defer'    then public.admin_clip_defer_clip((p_args ->> 'clip_id')::uuid, p_args ->> 'note', p_args ->> 'pin', p_args -> 'checklist')
    when 'reject'   then public.admin_clip_reject_clip((p_args ->> 'clip_id')::uuid, p_args ->> 'reason', p_args ->> 'note', p_args ->> 'pin', p_args -> 'checklist')
  end;
  return v_r;
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end $p5_canon$;
grant execute on function pg_temp.p5_call(text, jsonb) to authenticated;

-- ===========================================================================
-- T19: THE CHECKLIST CONTRACT - validity, derived outcome, who may write it
-- ===========================================================================
reset role;

-- The two checklist helpers are deliberately internal to the security-definer
-- RPCs, so this block runs as postgres. T19c proves authenticated cannot reach
-- them. T20 onwards call them through the RPCs, as authenticated.
do $t19b$
declare
  v_campaign uuid;
  v_platforms text[];
  v_full jsonb;
  v_one jsonb;
  v_all_na jsonb;
  v_outcome text;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_campaign is not null) then return; end if;
  select p5_campaign into v_campaign from pg_temp.p5_ids;
  select platforms into v_platforms from public.clip_campaigns where id = v_campaign;

  -- The campaign's real platform list, so the fixture cannot drift from what the
  -- campaign actually accepts. Four core items plus one per accepted platform.
  v_full := (select jsonb_object_agg(k, to_jsonb('yes'::text)) from unnest(
      array['no_watermark','code_in_caption','publicly_visible','content_quality']
      || array(select 'platform_' || p from unnest(v_platforms) p)) k);
  v_one := v_full - 'platform_youtube' - 'platform_tiktok';

  -- Validity, the contract every write is checked against.
  perform pg_temp.ok('clipping p5 checklist: the campaign''s full checklist is valid',
    public.clip_checklist_is_valid(v_full, v_platforms), v_full::text);
  perform pg_temp.ok('clipping p5 checklist: an empty checklist is valid (nothing answered)',
    public.clip_checklist_is_valid('{}'::jsonb, v_platforms), 'not answered is not invalid');
  perform pg_temp.ok('clipping p5 checklist: a partial answer set is valid',
    public.clip_checklist_is_valid(v_one, v_platforms), v_one::text);
  -- A missing item is valid, not refused: review is progressive, so an admin
  -- may answer part of the checklist and come back to it. Dropping an expected
  -- item is therefore legal, and the derived outcome must read as partial.
  perform pg_temp.ok('clipping p5 checklist: a missing expected item stays valid (review is progressive)',
    public.clip_checklist_is_valid(v_full - 'platform_tiktok', v_platforms),
    'platform_tiktok dropped and still valid');
  perform pg_temp.ok('clipping p5 checklist: a missing expected item yields partial, never passed',
    public.clip_checklist_outcome(v_full - 'platform_tiktok', v_platforms) = 'partial',
    'one expected item unanswered');
  perform pg_temp.ok('clipping p5 checklist: an unexpected item is refused',
    public.clip_checklist_is_valid(v_full || '{"platform_snapchat":"yes"}'::jsonb, v_platforms) is false,
    'platform_snapchat added');
  perform pg_temp.ok('clipping p5 checklist: a value outside yes/no/na is refused',
    public.clip_checklist_is_valid((v_full || '{"no_watermark":"maybe"}'), v_platforms) is false,
    'maybe is not an answer');
  perform pg_temp.ok('clipping p5 checklist: a platform item for an unaccepted platform is refused',
    public.clip_checklist_is_valid(v_full, array['instagram']) is false,
    'youtube/tiktok answered but not accepted');
  perform pg_temp.ok('clipping p5 checklist: an empty item list accepts nothing but {}',
    public.clip_checklist_is_valid(v_full, '{}'::text[]) is false, 'no expected items, so any key is extra');

  -- The derived outcome. Each case is a rule the UI also mirrors, so a drift
  -- between the two is visible here rather than as a surprise in the drawer.
  perform pg_temp.ok('clipping p5 checklist: nothing answered is not_reviewed',
    public.clip_checklist_outcome('{}'::jsonb, v_platforms) = 'not_reviewed', 'empty');
  perform pg_temp.ok('clipping p5 checklist: a partial answer set is partial',
    public.clip_checklist_outcome(v_one, v_platforms) = 'partial', v_one::text);

  v_outcome := public.clip_checklist_outcome(v_full, v_platforms);
  perform pg_temp.ok('clipping p5 checklist: a complete all-yes set is passed',
    v_outcome = 'passed', v_outcome);

  v_outcome := public.clip_checklist_outcome((v_full || '{"code_in_caption":"no"}'), v_platforms);
  perform pg_temp.ok('clipping p5 checklist: any no is failed, whatever else passed',
    v_outcome = 'failed', v_outcome);

  -- The two-count rule: 'na' counts as answered, but an all-'na' checklist has
  -- verified nothing and must not read as passed.
  v_all_na := (select jsonb_object_agg(key, to_jsonb('na'::text)) from jsonb_each_text(v_full));
  v_outcome := public.clip_checklist_outcome(v_all_na, v_platforms);
  perform pg_temp.ok('clipping p5 checklist: every answer n/a is partial, not passed',
    v_outcome = 'partial', v_outcome);
end $t19b$;
reset role;

-- The outcome is server-owned: authenticated cannot write clips.checklist or
-- clips.checklist_outcome directly, and the two helpers stay internal.
do $t19c$
declare
  v_writable boolean;
  v_helper_execute boolean;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_campaign is not null) then return; end if;

  select bool_or(privilege_type = 'UPDATE') into v_writable
  from information_schema.column_privileges
  where grantee = 'authenticated' and table_name = 'clips'
    and column_name in ('checklist','checklist_outcome');

  perform pg_temp.ok('clipping p5 grants: authenticated cannot write the checklist columns directly',
    coalesce(v_writable, false) is not true, 'found ' || coalesce(v_writable::text, 'none'));

  -- clip_apply_checklist is the only writer and is called from inside the
  -- security-definer RPCs; granting it would let a caller skip the status guards.
  select has_function_privilege('authenticated',
           'public.clip_apply_checklist(uuid,jsonb,text[])', 'EXECUTE')
    into v_helper_execute;
  perform pg_temp.ok('clipping p5 grants: authenticated cannot call clip_apply_checklist directly',
    v_helper_execute is not true, 'execute granted');

  select has_function_privilege('authenticated',
           'public.clip_checklist_is_valid(jsonb,text[])', 'EXECUTE')
    into v_helper_execute;
  perform pg_temp.ok('clipping p5 grants: authenticated cannot call clip_checklist_is_valid directly',
    v_helper_execute is not true, 'execute granted');
end $t19c$;

-- ===========================================================================
-- T20: THE QUEUE - envelope, ordering, filters and honest stats
-- ===========================================================================
set role authenticated;
do $t20a$
declare
  v_admin uuid;
  v_r jsonb;
  v_stats jsonb;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_admin_a is not null) then return; end if;
  select p5_admin_a into v_admin from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := pg_temp.p5_call('list', '{"campaign_id":null}'::jsonb);

  -- The envelope the client destructures. `count` is this page's rows and
  -- `stats` is the scope total, and they are different things on purpose.
  perform pg_temp.ok('clipping p5 queue: the envelope is ok/data/count/stats',
    (v_r ->> 'ok')::boolean is true
    and jsonb_typeof(v_r -> 'data') = 'array'
    and jsonb_typeof(v_r -> 'count') = 'number'
    and jsonb_typeof(v_r -> 'stats') = 'object', v_r::text);
  perform pg_temp.ok('clipping p5 queue: count equals the rows on this page',
    (v_r ->> 'count')::int = jsonb_array_length(v_r -> 'data'), v_r::text);

  v_stats := v_r -> 'stats';
  perform pg_temp.ok('clipping p5 queue: stats carries all four counters',
    v_stats ?& array['pending','in_review','approved','rejected'], v_stats::text);

  -- Pending first, then oldest first within a status. The real contract is that
  -- no decided row may be followed by a pending one, which is asserted pairwise
  -- so it holds for whatever the page happens to contain.
  perform pg_temp.ok('clipping p5 queue: pending clips come before decided ones',
    not exists (
      select 1
      from (select (x ->> 'status') = 'pending' as is_pending, ord
            from jsonb_array_elements(v_r -> 'data') with ordinality as t(x, ord)) a
      join (select (x ->> 'status') = 'pending' as is_pending, ord
            from jsonb_array_elements(v_r -> 'data') with ordinality as t(x, ord)) b
        on b.ord > a.ord
      where a.is_pending is false and b.is_pending is true),
    'no pending row may follow a decided row');

  -- Every row carries what the table renders, and never a money figure that does
  -- not exist yet: views arrive in Phase 6 and rewards in Phase 7.
  perform pg_temp.ok('clipping p5 queue: rows expose the claim state',
    exists (select 1 from jsonb_array_elements(v_r -> 'data') x
            where x ?& array['id','campaign_title','platform','status','submitted_at',
                             'reviewer_id','checklist','checklist_outcome']),
    'row shape');
  -- Scoped to this phase's campaign on purpose. Earlier phases deliberately seed
  -- approved clips with valid_views to prove creator RLS blocks writing it, and
  -- those rows are legitimately non-null once a clip is approved. The claim
  -- under test is narrower: reviewing a clip in this campaign never produces a
  -- view count or a reward.
  perform pg_temp.ok('clipping p5 queue: no clip this campaign reviewed carries views or reward yet',
    not exists (
      select 1
      from jsonb_array_elements(v_r -> 'data') x
      where x ->> 'campaign_id' = (select p5_campaign::text from pg_temp.p5_ids)
        and (jsonb_typeof(x -> 'valid_views') <> 'null'
             or jsonb_typeof(x -> 'reward_amount') <> 'null')),
    'views and reward stay null until Phases 6 and 7');
end $t20a$;
reset role;

set role authenticated;
do $t20b$
declare
  v_admin uuid;
  v_campaign uuid;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_admin_a is not null) then return; end if;
  select p5_admin_a, p5_campaign into v_admin, v_campaign from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- Campaign scoping. The scope is what the stats tiles claim, so a row from
  -- outside it would make the tiles a lie.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign));
  perform pg_temp.ok('clipping p5 queue: a campaign filter scopes every row to that campaign',
    not exists (select 1 from jsonb_array_elements(v_r -> 'data') c
                where c ->> 'campaign_id' <> v_campaign::text), v_r::text);

-- Each closed-vocabulary filter, checked two-sided: the row that should match is
-- present AND nothing else is. Asserting only the second half would pass on an
-- empty page and prove nothing.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'platform', 'youtube'));
  perform pg_temp.ok('clipping p5 queue: the platform filter keeps only that platform',
    exists (select 1 from jsonb_array_elements(v_r -> 'data') c
            where c ->> 'id' = (select p5_clip_claimed::text from pg_temp.p5_ids))
    and not exists (select 1 from jsonb_array_elements(v_r -> 'data') c
                    where c ->> 'platform' <> 'youtube'), v_r::text);

  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'status', 'pending'));
  perform pg_temp.ok('clipping p5 queue: the status filter keeps only that status',
    not exists (select 1 from jsonb_array_elements(v_r -> 'data') c
                where c ->> 'status' <> 'pending'), v_r::text);

  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'claimed', 'unclaimed'));
  perform pg_temp.ok('clipping p5 queue: the unclaimed filter keeps only free clips',
    exists (select 1 from jsonb_array_elements(v_r -> 'data') c
            where c ->> 'id' = (select p5_clip_free::text from pg_temp.p5_ids))
    and not exists (select 1 from jsonb_array_elements(v_r -> 'data') c
                    where c ->> 'reviewer_id' is not null), v_r::text);

  -- in_review is pending AND claimed. A clip that is claimed but already decided
  -- must not inflate it, which is the whole reason the counter is not just
  -- "claimed". The comparison is scoped to this campaign because the stats
  -- belong to the filtered scope, not to the whole table.
  perform pg_temp.ok('clipping p5 queue: in_review counts only claimed pending clips',
    (v_r -> 'stats' ->> 'in_review')::int =
      (select count(*) from public.clips c
        where c.campaign_id = v_campaign
          and c.status = 'pending' and c.reviewer_id is not null),
    'stats ' || (v_r -> 'stats')::text);

  -- Search must be escaped, not interpreted: a % is a literal here.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'search', '%'));
  perform pg_temp.ok('clipping p5 queue: a lone % matches nothing rather than everything',
    jsonb_array_length(v_r -> 'data') = 0, v_r::text);

  -- Closed vocabularies are refused rather than silently ignored, so a typo in
  -- the UI cannot quietly return the unfiltered queue.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'platform', 'myspace'));
  perform pg_temp.ok('clipping p5 queue: an invalid platform filter is refused',
    (v_r ->> 'error') = 'invalid_platform', v_r::text);

  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'outcome', 'mixed'));
  perform pg_temp.ok('clipping p5 queue: an invalid outcome filter is refused',
    (v_r ->> 'error') = 'invalid_checklist_outcome', v_r::text);

  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'claimed', 'mine'));
  perform pg_temp.ok('clipping p5 queue: an invalid claim filter is refused',
    (v_r ->> 'error') = 'invalid_claimed_filter', v_r::text);

  -- Paging is clamped, not refused: a negative limit/offset is a request for a
  -- page, and the worst it may do is return the first page rather than error or
  -- walk off the end of the result set.
  v_r := pg_temp.p5_call('list', jsonb_build_object(
    'campaign_id', v_campaign, 'limit', -1, 'offset', -5));
  perform pg_temp.ok('clipping p5 queue: a negative page is clamped to a first page, not an error',
    (v_r ->> 'ok')::boolean is true
    and jsonb_array_length(v_r -> 'data') >= 0
    and (v_r ->> 'count')::int = jsonb_array_length(v_r -> 'data'), v_r::text);
end $t20b$;
reset role;

-- The queue is admin-only: a creator must not be able to enumerate other
-- creators' submissions through it.
set role authenticated;
do $t20c$
declare
  v_creator uuid;
  v_clip uuid;
  v_r jsonb;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_creator_a is not null) then return; end if;
  select p5_creator_a, p5_clip_free into v_creator, v_clip from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_creator);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := pg_temp.p5_call('list', '{}'::jsonb);
  perform pg_temp.ok('clipping p5 queue: a creator cannot open the review queue',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  -- The detail RPC is admin-or-own, so the creator can read their own clip...
  v_r := pg_temp.p5_call('detail', jsonb_build_object('clip_id', v_clip));
  perform pg_temp.ok('clipping p5 detail: a creator can read their own clip',
    (v_r ->> 'ok')::boolean is true, coalesce(v_r ->> 'error', 'ok'));

  -- ...but another creator's clip is indistinguishable from a missing one, so the
  -- endpoint cannot be used to probe for ids that exist.
  v_r := pg_temp.p5_call('detail', jsonb_build_object('clip_id', (select p5_clip_claimed from pg_temp.p5_ids)));
  perform pg_temp.ok('clipping p5 detail: another creator''s clip reads as not found',
    (v_r ->> 'error') = 'clip_not_found', v_r::text);

  v_r := pg_temp.p5_call('detail', jsonb_build_object('clip_id', '00000000-0000-0000-0000-000000000000'));
  perform pg_temp.ok('clipping p5 detail: an unknown id also reads as not found',
    (v_r ->> 'error') = 'clip_not_found', v_r::text);
end $t20c$;
reset role;

-- ===========================================================================
-- T21: CLAIM AND RELEASE - the PIN gate, the lock, and who may drop a claim
-- ===========================================================================
set role authenticated;
do $t21a$
declare
  v_admin uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_reviewer uuid;
  v_status text;
  v_trail int;
  v_audit int;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then
    raise notice 'SKIP p5 claim: no PIN token available in this environment';
    return;
  end if;
  select p5_admin_a, p5_clip_free, p5_token into v_admin, v_clip, v_token from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- The gate first, before any state question: an invalid PIN must not even be
  -- able to learn whether a clip is claimable.
  v_r := pg_temp.p5_call('claim', jsonb_build_object('clip_id', v_clip, 'pin', 'not-the-token'));
  perform pg_temp.ok('clipping p5 claim: a wrong PIN is refused',
    (v_r ->> 'error') = 'not_authorized', v_r::text);
  perform pg_temp.ok('clipping p5 claim: a refused PIN claims nothing',
    (select reviewer_id is null from public.clips where id = v_clip), 'reviewer set by a refused write');

  v_r := pg_temp.p5_call('claim', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 claim: a valid PIN claims the clip',
    (v_r ->> 'ok')::boolean is true and coalesce((v_r ->> 'unchanged')::boolean, false) is false,
    v_r::text);

  select reviewer_id, status into v_reviewer, v_status from public.clips where id = v_clip;
  perform pg_temp.ok('clipping p5 claim: the claim is recorded against the admin',
    v_reviewer = v_admin, coalesce(v_reviewer::text, 'null'));
  -- Claiming is not deciding: the clip has to stay in the queue.
  perform pg_temp.ok('clipping p5 claim: claiming leaves the clip pending',
    v_status = 'pending', coalesce(v_status, 'null'));

  select count(*) into v_trail from public.clip_reviews
  where clip_id = v_clip and action = 'claim';
  perform pg_temp.ok('clipping p5 claim: exactly one claim row is appended to the trail',
    v_trail = 1, 'found ' || v_trail::text);

  -- A claim is reversible bookkeeping, not a decision, so it must not appear in
  -- the audit log that reports money and account changes.
  select count(*) into v_audit from public.admin_audit_log
  where entity_id = v_clip;
  perform pg_temp.ok('clipping p5 claim: a claim writes no audit row at all',
    v_audit = 0, 'found ' || v_audit::text);

  -- Re-claiming your own claim is a no-op, not a second trail entry.
  v_r := pg_temp.p5_call('claim', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 claim: re-claiming your own clip reports unchanged',
    (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_trail from public.clip_reviews
  where clip_id = v_clip and action = 'claim';
  perform pg_temp.ok('clipping p5 claim: re-claiming writes no second trail row',
    v_trail = 1, 'found ' || v_trail::text);
end $t21a$;

-- A second admin must not be able to take, or release, someone else's claim.
-- The token is this admin's OWN: admin_token_valid binds a token to auth.uid(),
-- so borrowing admin_a's would be refused as not_authorized before the claim
-- lock was ever consulted, which would prove nothing about the lock.
do $t21b$
declare
  v_admin_b uuid;
  v_clip uuid;
  v_token_b text;
  v_r jsonb;
  v_reviewer uuid;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token_b is not null) then
    raise notice 'SKIP p5 claim: no second-admin PIN token in this environment';
    return;
  end if;
  select p5_admin_b, p5_clip_free, p5_token_b into v_admin_b, v_clip, v_token_b from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- The claim lock is genuinely reached, proven by the token being this
  -- admin's: an unrelated not_authorized would mean the token, not the claim,
  -- was the thing being refused.
  v_r := pg_temp.p5_call('claim', jsonb_build_object('clip_id', v_clip, 'pin', v_token_b));
  perform pg_temp.ok('clipping p5 claim: a second admin cannot claim a held clip',
    (v_r ->> 'error') = 'already_claimed', v_r::text);

  v_r := pg_temp.p5_call('release', jsonb_build_object('clip_id', v_clip, 'pin', v_token_b));
  perform pg_temp.ok('clipping p5 release: a second admin cannot release a held clip',
    (v_r ->> 'error') = 'already_claimed', v_r::text);

  select reviewer_id into v_reviewer from public.clips where id = v_clip;
  perform pg_temp.ok('clipping p5 claim: the refused second admin left the holder alone',
    v_reviewer is distinct from v_admin_b, coalesce(v_reviewer::text, 'null'));
end $t21b$;

-- The holder releases, and the clip becomes available again.
do $t21c$
declare
  v_admin uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_reviewer uuid;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then return; end if;
  select p5_admin_a, p5_clip_free, p5_token into v_admin, v_clip, v_token from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := pg_temp.p5_call('release', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 release: the holder can release their own claim',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  select reviewer_id into v_reviewer from public.clips where id = v_clip;
  perform pg_temp.ok('clipping p5 release: the claim is cleared so anyone can pick it up',
    v_reviewer is null, coalesce(v_reviewer::text, 'still set'));

  -- Releasing a clip nobody holds is a no-op, so a double click cannot error.
  v_r := pg_temp.p5_call('release', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 release: releasing an unclaimed clip reports unchanged',
    (v_r ->> 'unchanged')::boolean is true, v_r::text);

  -- Rejected clips are decided; there is nothing left to claim.
  v_r := pg_temp.p5_call('claim', jsonb_build_object(
    'clip_id', (select p5_clip_done from pg_temp.p5_ids), 'pin', v_token));
  perform pg_temp.ok('clipping p5 claim: a decided clip cannot be claimed',
    (v_r ->> 'error') = 'invalid_status', v_r::text);
end $t21c$;
reset role;

-- ===========================================================================
-- T22: DEFER - stays pending, clears the claim, and leaves a note
-- ===========================================================================
set role authenticated;
do $t22$
declare
  v_admin uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_reviewer uuid;
  v_status text;
  v_trail int;
  v_audit int;
  v_note text;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then
    raise notice 'SKIP p5 defer: no PIN token available in this environment';
    return;
  end if;
  -- The clip is inserted by the setup as postgres: this group runs as
  -- authenticated, which holds only SELECT on public.clips.
  select p5_admin_a, p5_clip_defer, p5_token
  into v_admin, v_clip, v_token from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- Claimed first so the defer has a claim to clear - that interaction is the
  -- reason this fixture is claimed before deferring.
  v_r := pg_temp.p5_call('claim', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 defer: the fixture is claimed before deferring',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  -- The note is the part a creator reads, so it is required and cannot be blank.
  v_r := pg_temp.p5_call('defer', jsonb_build_object('clip_id', v_clip, 'pin', v_token, 'note', '   '));
  perform pg_temp.ok('clipping p5 defer: a blank note is refused',
    (v_r ->> 'error') = 'invalid_note', v_r::text);

  v_r := pg_temp.p5_call('defer', jsonb_build_object(
    'clip_id', v_clip, 'pin', 'not-the-token', 'note', 'Post is private.'));
  perform pg_temp.ok('clipping p5 defer: a wrong PIN is refused',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  v_r := pg_temp.p5_call('defer', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token, 'note', 'Post is private; asked for it to be made public.'));
  perform pg_temp.ok('clipping p5 defer: a valid PIN with a note defers',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  select reviewer_id, status into v_reviewer, v_status from public.clips where id = v_clip;
  -- Defer means "cannot judge yet", so the clip must still be awaiting a decision
  -- and must be free for another reviewer to pick up.
  perform pg_temp.ok('clipping p5 defer: the clip stays pending',
    v_status = 'pending', coalesce(v_status, 'null'));
  perform pg_temp.ok('clipping p5 defer: the claim is cleared so it can be picked up again',
    v_reviewer is null, coalesce(v_reviewer::text, 'still claimed'));
  perform pg_temp.ok('clipping p5 defer: the clip is not marked as a rejection',
    (select rejection_reason is null from public.clips where id = v_clip), 'reason set');

  select count(*) into v_trail from public.clip_reviews
  where clip_id = v_clip and action = 'defer';
  perform pg_temp.ok('clipping p5 defer: one trail row is appended',
    v_trail = 1, 'found ' || v_trail::text);

  select count(*) into v_audit from public.admin_audit_log
  where entity_type = 'clips' and entity_id = v_clip and action = 'admin.clip.defer';
  perform pg_temp.ok('clipping p5 defer: an audit row is written',
    v_audit = 1, 'found ' || v_audit::text);

  select note into v_note from public.clip_reviews
  where clip_id = v_clip and action = 'defer';
  perform pg_temp.ok('clipping p5 defer: the creator-visible note is stored on the trail',
    v_note = 'Post is private; asked for it to be made public.', coalesce(v_note, 'null'));
end $t22$;
reset role;

-- ===========================================================================
-- T23: REJECT - reason, note, terminal state, and no money at any point
-- ===========================================================================
set role authenticated;
do $t23$
declare
  v_admin uuid;
  v_campaign uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_status text;
  v_reason text;
  v_reviewer uuid;
  v_rewards bigint;
  v_ledger bigint;
  v_committed numeric;
  v_trail int;
  v_audit int;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then
    raise notice 'SKIP p5 reject: no PIN token available in this environment';
    return;
  end if;
  -- The clip is inserted by the setup as postgres: this group runs as
  -- authenticated, which holds only SELECT on public.clips.
  select p5_admin_a, p5_campaign, p5_clip_reject, p5_token
  into v_admin, v_campaign, v_clip, v_token from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- Everything the decision requires is validated, and the order matters: a bad
  -- reason is caught before a blank note is even considered.
  v_r := pg_temp.p5_call('reject', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token, 'reason', 'because_i_said_so', 'note', 'x'));
  perform pg_temp.ok('clipping p5 reject: a reason outside the eleven is refused',
    (v_r ->> 'error') = 'invalid_rejection_reason', v_r::text);

  v_r := pg_temp.p5_call('reject', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token, 'reason', 'code_missing', 'note', '   '));
  perform pg_temp.ok('clipping p5 reject: a blank note is refused',
    (v_r ->> 'error') = 'invalid_note', v_r::text);

  v_r := pg_temp.p5_call('reject', jsonb_build_object(
    'clip_id', v_clip, 'pin', 'not-the-token', 'reason', 'code_missing', 'note', 'x'));
  perform pg_temp.ok('clipping p5 reject: a wrong PIN is refused',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  -- The money baseline, read before the decision so the comparison is meaningful.
  -- A clip's money surfaces are reachable through its rewards, and the ledger is
  -- reached through reward.ledger_entry_id: ledger_entries.reference_id is a uuid
  -- that points at clip_rewards.id, not at the clip, so joining is what keeps this
  -- both type-correct and actually about this clip.
  select count(*) into v_rewards from public.clip_rewards where clip_id = v_clip;
  select count(*) into v_ledger
    from public.ledger_entries l
    where l.reference_type = 'clip_reward'
      and exists (select 1 from public.clip_rewards r
                  where r.ledger_entry_id = l.id and r.clip_id = v_clip);
  select budget_committed into v_committed from public.clip_campaigns where id = v_campaign;

  v_r := pg_temp.p5_call('reject', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token, 'reason', 'code_missing',
    'note', 'The caption shows code 441902, which belongs to another creator.'));
  perform pg_temp.ok('clipping p5 reject: a valid PIN with reason and note rejects',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  select status, rejection_reason, reviewer_id into v_status, v_reason, v_reviewer
  from public.clips where id = v_clip;
  perform pg_temp.ok('clipping p5 reject: the clip becomes rejected',
    v_status = 'rejected', coalesce(v_status, 'null'));
  perform pg_temp.ok('clipping p5 reject: the reason is stored verbatim',
    v_reason = 'code_missing', coalesce(v_reason, 'null'));
  -- A decided clip keeps no claim, or the queue would show a decided clip as in
  -- review forever.
  perform pg_temp.ok('clipping p5 reject: the claim is cleared on a terminal decision',
    v_reviewer is null, coalesce(v_reviewer::text, 'still claimed'));

  select count(*) into v_trail from public.clip_reviews
  where clip_id = v_clip and action = 'reject';
  perform pg_temp.ok('clipping p5 reject: one trail row is appended',
    v_trail = 1, 'found ' || v_trail::text);
  select count(*) into v_audit from public.admin_audit_log
  where entity_type = 'clips' and entity_id = v_clip and action = 'admin.clip.reject';
  perform pg_temp.ok('clipping p5 reject: an audit row is written',
    v_audit = 1, 'found ' || v_audit::text);

  -- The financial boundary. A rejection must leave every money surface exactly as
  -- it found them: no reward row, no ledger entry, no budget consumption. This is
  -- the assertion that Phase 5 stayed out of the money path.
  perform pg_temp.ok('clipping p5 reject: no clip_rewards row is created',
    (select count(*) from public.clip_rewards where clip_id = v_clip) = v_rewards,
    'before ' || v_rewards::text);
  perform pg_temp.ok('clipping p5 reject: no ledger entry is written',
    (select count(*)
       from public.ledger_entries l
       where l.reference_type = 'clip_reward'
         and exists (select 1 from public.clip_rewards r
                     where r.ledger_entry_id = l.id and r.clip_id = v_clip)) = v_ledger,
    'before ' || v_ledger::text);
  perform pg_temp.ok('clipping p5 reject: the campaign budget is untouched',
    (select budget_committed from public.clip_campaigns where id = v_campaign) = v_committed,
    'committed ' || coalesce(v_committed::text, 'null'));

  -- A decided clip is final: there is no reopening in Phase 5.
  v_r := pg_temp.p5_call('reject', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token, 'reason', 'low_quality', 'note', 'changed my mind'));
  perform pg_temp.ok('clipping p5 reject: rejecting an already rejected clip reports unchanged',
    (v_r ->> 'unchanged')::boolean is true, v_r::text);
  select count(*) into v_trail from public.clip_reviews
  where clip_id = v_clip and action = 'reject';
  perform pg_temp.ok('clipping p5 reject: the second rejection writes no second trail row',
    v_trail = 1, 'found ' || v_trail::text);
end $t23$;
reset role;

-- ===========================================================================
-- T24: THE CHECKLIST IS SERVER-OWNED, AND THE TRAIL IS OLDEST-FIRST
-- ===========================================================================
set role authenticated;
do $t24$
declare
  v_admin uuid;
  v_clip uuid;
  v_token text;
  v_campaign uuid;
  v_r jsonb;
  v_outcome text;
  v_stored jsonb;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then return; end if;
  select p5_admin_a, p5_campaign, p5_clip_checked, p5_token
  into v_admin, v_campaign, v_clip, v_token from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- A checklist sent with a claim is validated and stored, and the outcome is
  -- derived by the server from it rather than taken from the client.
  v_r := pg_temp.p5_call('claim', jsonb_build_object(
    'clip_id', v_clip, 'pin', v_token,
    'checklist', '{"no_watermark":"yes","code_in_caption":"yes","publicly_visible":"yes","content_quality":"yes","platform_tiktok":"yes","platform_instagram":"yes","platform_youtube":"yes"}'::jsonb));

  select checklist, checklist_outcome into v_stored, v_outcome from public.clips where id = v_clip;
  perform pg_temp.ok('clipping p5 checklist: the claim stores the answers',
    v_stored is not null and v_stored ? 'no_watermark', coalesce(v_stored::text, 'null'));
  perform pg_temp.ok('clipping p5 checklist: the server derives passed for a complete all-yes set',
    v_outcome = 'passed', coalesce(v_outcome, 'null'));

  -- An invalid checklist is refused outright, so a stale UI cannot write junk.
  v_r := pg_temp.p5_call('claim', jsonb_build_object(
    'clip_id', (select p5_clip_claimed from pg_temp.p5_ids), 'pin', v_token,
    'checklist', '{"no_watermark":"maybe"}'::jsonb));
  perform pg_temp.ok('clipping p5 checklist: an invalid checklist is refused',
    (v_r ->> 'error') = 'invalid_checklist', v_r::text);

  -- Omitting the checklist leaves any stored answers untouched, which is what
  -- lets an admin release a claim without wiping the work.
  v_r := pg_temp.p5_call('release', jsonb_build_object('clip_id', v_clip, 'pin', v_token));
  perform pg_temp.ok('clipping p5 release: releasing without a checklist succeeds',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('clipping p5 checklist: a release with no checklist keeps the stored answers',
    (select checklist is not null from public.clips where id = v_clip), 'answers lost');

  -- The queue's outcome filter has to see what was stored.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign, 'outcome', 'passed'));
  perform pg_temp.ok('clipping p5 checklist: the outcome filter matches a stored passed checklist',
    exists (select 1 from jsonb_array_elements(v_r -> 'data') c where c ->> 'id' = v_clip::text),
    coalesce(v_r::text, 'null'));
end $t24$;
reset role;

-- The detail trail must read oldest-first, so the history reads as a sequence
-- rather than a pile. Asserted by comparing consecutive pairs directly, which
-- cannot pass vacuously the way a limit-0 aggregate does.
set role authenticated;
do $t25$
declare
  v_admin uuid;
  v_clip uuid;
  v_r jsonb;
  v_prev timestamptz;
  v_cur timestamptz;
  v_at timestamptz;
  v_ordered boolean;
  v_count int;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_admin_a is not null) then return; end if;
  select p5_admin_a, p5_clip_free into v_admin, v_clip from pg_temp.p5_ids;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := pg_temp.p5_call('detail', jsonb_build_object('clip_id', v_clip));
  v_ordered := true;
  v_prev := null;
  v_count := 0;
  -- v_cur is a scalar timestamptz here, so the loop variable is the value
-- itself; there is no record field to qualify with.
for v_cur in
    select (r ->> 'created_at')::timestamptz
    from jsonb_array_elements(v_r -> 'reviews') r
  loop
    v_count := v_count + 1;
    if v_prev is not null and v_cur < v_prev then v_ordered := false; end if;
    v_prev := v_cur;
  end loop;

  perform pg_temp.ok('clipping p5 detail: consecutive trail rows are non-decreasing in time',
    v_ordered, v_count::text || ' rows');
  perform pg_temp.ok('clipping p5 detail: the trail is not empty for a clip that was claimed',
    v_count > 0, 'found ' || v_count::text);
end $t25$;
reset role;

-- ===========================================================================
-- T26: PHASE 6 - MANUAL VALID-VIEW VERIFICATION (admin_clip_set_views)
-- ===========================================================================
-- No new fixtures: Phase 5 already leaves exactly the branch set this RPC has
-- to keep apart - an admin holding a live PIN token, a pending clip whose
-- checklist PASSED (p5_clip_checked), a pending clip with NO checklist
-- (p5_clip_free), a rejected clip whose history is frozen (p5_clip_done), and
-- the campaign those three belong to. Reusing them keeps Phase 6's assertions
-- attached to the same rows Phase 5 decided about.
--
-- Money is checked by counting, not by reading the migration: clip_rewards and
-- the clip_reward ledger entries are snapshotted before the first call and must
-- be identical afterwards, and budget_committed must not move.

-- Canonicalises one set_views call exactly the way p5_call canonicalises the
-- review writes: a raised refusal (42501 for a bad PIN or a non-admin) arrives
-- as a value instead of killing the transaction.
create function pg_temp.p6_call(p_clip uuid, p_views numeric, p_note text, p_pin text)
returns jsonb language plpgsql as $p6_canon$
declare
  v_r jsonb;
begin
  v_r := public.admin_clip_set_views(p_clip, p_views, p_note, p_pin);
  return v_r;
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end $p6_canon$;
grant execute on function pg_temp.p6_call(uuid, numeric, text, text) to authenticated;

-- The banner CHECK, proven by DML as postgres. The Phase 1 pattern omitted
-- `storage/v1`, so every URL this app's own uploader produced - and therefore
-- every campaign with a banner - was refused. Read as a constraint definition
-- AND attempted as an insert: the string could be present and still not be the
-- constraint that fires.
do $t26_banner$
declare
  v_def text;
  v_admin uuid;
  v_old_refused boolean := false;
  v_new_accepted boolean := false;
  v_msg text;
begin
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint where conname = 'clip_campaigns_banner_url_check';

  perform pg_temp.ok('clipping p6 banner: the CHECK points at the public storage path',
    v_def like '%/storage/v1/object/public/clip-banners/%', coalesce(v_def, 'constraint missing'));
  perform pg_temp.ok('clipping p6 banner: the pathless Phase 1 shape is gone',
    v_def not like '%.supabase.co/object/public/clip-banners/%', coalesce(v_def, 'constraint missing'));

  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;

  -- The shape getPublicUrl() returns - i.e. what ClipBannerUploader stores.
  begin
    insert into public.clip_campaigns (
      title, description, instructions, drive_url, platforms, banner_url,
      budget_total, payout_per_1k_views, starts_at, ends_at, created_by)
    values (
      'P6 banner accepts', 'Fixture.', 'Fixture.',
      'https://drive.google.com/drive/folders/p6-banner',
      array['instagram'],
      'https://ssexwmtmwkoilivtacpk.supabase.co/storage/v1/object/public/clip-banners/p6/ok.png',
      100.00, 50.0000, now(), now() + interval '1 day', v_admin);
    v_new_accepted := true;
  exception when others then
    v_msg := sqlerrm;
    perform pg_temp.ok('clipping p6 banner: a real storage URL is accepted', false, v_msg);
  end;
  perform pg_temp.ok('clipping p6 banner: a real storage URL is accepted', v_new_accepted,
    coalesce(v_msg, 'inserted'));

  -- The pre-fix shape, which every uploaded banner used to have.
  begin
    insert into public.clip_campaigns (
      title, description, instructions, drive_url, platforms, banner_url,
      budget_total, payout_per_1k_views, starts_at, ends_at, created_by)
    values (
      'P6 banner rejects', 'Fixture.', 'Fixture.',
      'https://drive.google.com/drive/folders/p6-banner',
      array['instagram'],
      'https://ssexwmtmwkoilivtacpk.supabase.co/object/public/clip-banners/p6/old.png',
      100.00, 50.0000, now(), now() + interval '1 day', v_admin);
  exception when check_violation then
    v_old_refused := true;
    v_msg := sqlerrm;
  end;
  perform pg_temp.ok('clipping p6 banner: the old pathless URL is refused by the CHECK',
    v_old_refused and v_msg like '%banner_url_check%', coalesce(v_msg, 'inserted - not refused'));
end $t26_banner$;

set role authenticated;
do $t26$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_clip_passed uuid;
  v_clip_noclip uuid;
  v_clip_rejected uuid;
  v_other_clip uuid;
  v_token text;
  v_r jsonb;
  v_before_views numeric;
  v_trail int;
  v_rewards_before int;
  v_ledger_before int;
  v_budget_before numeric;
  v_priv boolean;
begin
  if not exists (select 1 from pg_temp.p5_ids where p5_token is not null) then return; end if;

  select p5_admin_a, p5_creator_a, p5_campaign,
         p5_clip_checked, p5_clip_free, p5_clip_done, p5_token
  into v_admin, v_creator, v_campaign,
       v_clip_passed, v_clip_noclip, v_clip_rejected, v_token
  from pg_temp.p5_ids;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- A reward row, a clip_reward ledger entry and the committed budget are all
  -- things Phase 7 creates. None of them may appear here.
  select count(*) into v_rewards_before from public.clip_rewards;
  select count(*) into v_ledger_before from public.ledger_entries where type = 'clip_reward';
  select budget_committed into v_budget_before from public.clip_campaigns where id = v_campaign;

  -- (1) The queue reads the figure. Before anything is recorded it is null,
  -- which is the placeholder the UI must not turn into a zero.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign));
  perform pg_temp.ok('clipping p6 queue: an uncounted clip reads as null, not 0',
    (select (c ->> 'valid_views') is null
     from jsonb_array_elements(v_r -> 'data') c
     where c ->> 'id' = v_clip_passed::text),
    coalesce(v_r::text, 'null'));

  -- (2) The checklist gate: a positive figure needs a PASSING checklist, and
  -- p5_clip_free has never been given one.
  v_r := pg_temp.p6_call(v_clip_noclip, 5000, 'Creator studio, insights screen.', v_token);
  perform pg_temp.ok('clipping p6 gate: positive views on an unchecked clip are refused',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'checklist', v_r::text);

  -- (3) Zero on that same clip is still an observation and must be storable -
  -- which needs the column bound to have been relaxed to 0.
  v_r := pg_temp.p6_call(v_clip_noclip, 0, 'Watched it: no views yet.', v_token);
  perform pg_temp.ok('clipping p6: 0 views is accepted on an unchecked clip',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'valid_views')::numeric = 0, v_r::text);
  perform pg_temp.ok('clipping p6: 0 is stored rather than refused by the column',
    (select valid_views = 0 from public.clips where id = v_clip_noclip),
    (select coalesce(valid_views::text, 'null') from public.clips where id = v_clip_noclip));

  -- (4) The happy path, on the clip whose checklist passed in Phase 5.
  v_r := pg_temp.p6_call(v_clip_passed, 12400, 'Creator studio insights, 12 Oct, reach tab.', v_token);
  perform pg_temp.ok('clipping p6: a verified figure is recorded',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'valid_views')::numeric = 12400
    and (v_r ->> 'changed')::boolean is true, v_r::text);
  perform pg_temp.ok('clipping p6: the clip now holds the figure',
    (select valid_views = 12400 from public.clips where id = v_clip_passed),
    (select coalesce(valid_views::text, 'null') from public.clips where id = v_clip_passed));

  -- (5) The trail row the Phase 1 schema reserved for exactly this.
  select count(*) into v_trail
  from public.clip_reviews
  where clip_id = v_clip_passed and action = 'set_views'
    and valid_views_after = 12400
    and note = 'Creator studio insights, 12 Oct, reach tab.'
    and admin_id = v_admin;
  perform pg_temp.ok('clipping p6 trail: a set_views row records before, after and note',
    v_trail = 1, 'rows ' || v_trail::text);

  -- (6) The audit row, same transaction as the update.
  perform pg_temp.ok('clipping p6 audit: an admin.clip.set_views row exists with before/after',
    exists (
      select 1 from public.admin_audit_log
      where action = 'admin.clip.set_views' and entity_type = 'clips'
        and entity_id = v_clip_passed
        and details ->> 'before' is distinct from details ->> 'after'
        and (details ->> 'after')::numeric = 12400
        and details ->> 'source_note' is not null),
    'no matching audit row');

  -- (7) Re-entering the same figure is allowed, answers changed:false, and is
  -- still recorded - the second admin act is the point of a trail.
  v_r := pg_temp.p6_call(v_clip_passed, 12400, 'Re-read the same screen, same figure.', v_token);
  select count(*) into v_trail
  from public.clip_reviews where clip_id = v_clip_passed and action = 'set_views';
  perform pg_temp.ok('clipping p6: re-entering the same figure answers changed:false',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'changed')::boolean is false, v_r::text);
  perform pg_temp.ok('clipping p6: the deliberate re-entry is still trailed',
    v_trail = 2, 'rows ' || v_trail::text);

  -- (8)-(12) The input rejections, each returned as {error, field} rather than
  -- raised, so the drawer can put the sentence next to the offending field.
  v_r := pg_temp.p6_call(v_clip_passed, 1.5, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a fractional figure is refused as a whole-number problem',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'valid_views', v_r::text);

  -- Null is refused rather than treated as "clear it": a wrong number is
  -- replaced by the right one, never deleted.
  v_r := pg_temp.p6_call(v_clip_passed, null, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a null figure is refused, not stored as a clear',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'valid_views', v_r::text);

  v_r := pg_temp.p6_call(v_clip_passed, -1, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a negative figure is refused',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'valid_views', v_r::text);

  v_r := pg_temp.p6_call(v_clip_passed, 100000001, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a figure past the ceiling is refused',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'valid_views', v_r::text);

  v_r := pg_temp.p6_call(v_clip_passed, 9999, 'ig', v_token);
  perform pg_temp.ok('clipping p6: a note shorter than the minimum is refused',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'source_note', v_r::text);

  v_r := pg_temp.p6_call(v_clip_passed, 9999, repeat('x', 501), v_token);
  perform pg_temp.ok('clipping p6: a note over the maximum is refused',
    (v_r ->> 'error') = 'validation_error' and (v_r ->> 'field') = 'source_note', v_r::text);

  -- None of the refusals above may have written anything.
  select valid_views into v_before_views from public.clips where id = v_clip_passed;
  perform pg_temp.ok('clipping p6: a refused call leaves the stored figure alone',
    v_before_views = 12400, coalesce(v_before_views::text, 'null'));

  -- (13)-(15) Status, existence and authorisation.
  v_r := pg_temp.p6_call(v_clip_rejected, 500, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a rejected clip is frozen',
    (v_r ->> 'error') = 'invalid_status', v_r::text);

  v_r := pg_temp.p6_call('00000000-0000-0000-0000-000000000000', 500,
                         'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: an unknown clip is clip_not_found',
    (v_r ->> 'error') = 'clip_not_found', v_r::text);

  v_r := pg_temp.p6_call(v_clip_passed, 500, 'Creator studio insights, 12 Oct.', 'not-a-real-token');
  perform pg_temp.ok('clipping p6: a bad PIN is not_authorized',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  -- (16) A creator - right role in auth, but not an admin - reaches the
  -- is_admin() gate before anything else and gets the same refusal.
  perform pg_temp.impersonate(v_creator);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := pg_temp.p6_call(v_clip_passed, 500, 'Creator studio insights, 12 Oct.', v_token);
  perform pg_temp.ok('clipping p6: a non-admin cannot record views',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  -- Return to the admin for the remaining reads.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- (16b) A clip from a different campaign is not special-cased: an admin is an
  -- admin for every campaign, so the write succeeds there too. Zero is used
  -- because this fixture's checklist has never been completed, and the gate
  -- above already proved a positive figure would be refused there.
  select id into v_other_clip from public.clips
  where campaign_id <> v_campaign and status in ('pending', 'approved')
  order by created_at limit 1;
  if v_other_clip is not null then
    v_r := pg_temp.p6_call(v_other_clip, 0, 'Different campaign, same admin act.', v_token);
    perform pg_temp.ok('clipping p6: a clip in another campaign is not special-cased',
      (v_r ->> 'ok')::boolean is true, v_r::text);
  end if;

  -- (17)-(18) The function itself: admin-only grant shape, and a DEFINER with a
  -- pinned search_path so a caller cannot redirect the search.
  select has_function_privilege('anon',
    'public.admin_clip_set_views(uuid,numeric,text,text)', 'execute') into v_priv;
  perform pg_temp.ok('clipping p6: anon holds no execute on the write RPC', not v_priv);

  perform pg_temp.ok('clipping p6: authenticated holds execute on the write RPC',
    has_function_privilege('authenticated',
      'public.admin_clip_set_views(uuid,numeric,text,text)', 'execute'));

  perform pg_temp.ok('clipping p6: the RPC is SECURITY DEFINER with a pinned search_path',
    (select prosecdef from pg_proc
     where proname = 'admin_clip_set_views' and pronamespace = 'public'::regnamespace)
    and (select coalesce(proconfig, '{}') @> array['search_path=public']
         from pg_proc
         where proname = 'admin_clip_set_views' and pronamespace = 'public'::regnamespace),
    'check prosecdef / proconfig');

  -- (19) The queue and the drawer both read what was written.
  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign));
  perform pg_temp.ok('clipping p6 queue: the recorded figure reaches the queue row',
    (select (c ->> 'valid_views')::numeric = 12400
     from jsonb_array_elements(v_r -> 'data') c
     where c ->> 'id' = v_clip_passed::text),
    coalesce(v_r::text, 'null'));

  v_r := pg_temp.p5_call('detail', jsonb_build_object('clip_id', v_clip_passed));
  perform pg_temp.ok('clipping p6 detail: the drawer trail carries the set_views row',
    exists (select 1 from jsonb_array_elements(v_r -> 'reviews') e
            where e ->> 'action' = 'set_views'
              and (e ->> 'valid_views_after')::numeric = 12400
              and (e ->> 'note') is not null),
    coalesce(v_r::text, 'null'));

  -- (19b) The audit sequence. Three writes have now happened to this clip
  -- (12400, the same 12400 again, and this correction), and the set of
  -- before/after pairs must let a reader reconstruct the whole history: the
  -- first row starts from null, every later before matches an earlier after,
  -- and the last after is the stored value. now() is the transaction clock, so
  -- the rows carry no usable timestamp ordering - the chain itself is the proof,
  -- compared as a set under jsonb's own ordering (hence 9000 before 12400).
  v_r := pg_temp.p6_call(v_clip_passed, 9000, 'Second reading, corrected from 12,400.', v_token);
  perform pg_temp.ok('clipping p6: a correction replaces the figure',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'valid_views')::numeric = 9000
    and (v_r ->> 'previous_valid_views')::numeric = 12400
    and (v_r ->> 'changed')::boolean is true, v_r::text);

  perform pg_temp.ok('clipping p6 audit chain: the before/after pairs reconstruct every step',
    (select jsonb_agg(distinct jsonb_build_array(details -> 'before', details -> 'after')
                       order by jsonb_build_array(details -> 'before', details -> 'after'))
     from public.admin_audit_log
     where action = 'admin.clip.set_views' and entity_id = v_clip_passed)
      = '[[null,12400],[12400,9000],[12400,12400]]'::jsonb,
    (select coalesce(jsonb_agg(distinct jsonb_build_array(details -> 'before', details -> 'after')
                               order by jsonb_build_array(details -> 'before', details -> 'after'))::text, 'no rows')
     from public.admin_audit_log
     where action = 'admin.clip.set_views' and entity_id = v_clip_passed));

  perform pg_temp.ok('clipping p6: the stored figure is the last one written',
    (select valid_views = 9000 from public.clips where id = v_clip_passed),
    (select coalesce(valid_views::text, 'null') from public.clips where id = v_clip_passed));

  -- (20) Nothing was paid. This is the assertion that makes Phase 7's input
  -- trustworthy rather than merely present.
  perform pg_temp.ok('clipping p6: no reward row was created',
    (select count(*) from public.clip_rewards) = v_rewards_before,
    'before ' || v_rewards_before::text);
  perform pg_temp.ok('clipping p6: no clip_reward ledger entry was written',
    (select count(*) from public.ledger_entries where type = 'clip_reward') = v_ledger_before,
    'before ' || v_ledger_before::text);
  perform pg_temp.ok('clipping p6: the campaign budget did not move',
    (select budget_committed from public.clip_campaigns where id = v_campaign) = v_budget_before,
    'before ' || coalesce(v_budget_before::text, 'null'));
end $t26$;
reset role;

-- ===========================================================================
-- PHASE 7: REWARD ENGINE, BUDGET ENFORCEMENT, LEDGER & LOCKED EARNINGS
-- ===========================================================================
-- The approve path is the only place clipping money is created, so the group
-- proves the whole of it: the calculation (rate, cap, threshold, ₹0), every
-- refusal gate and what a refusal does NOT write, idempotency, failure
-- atomicity, the balance chain, the campaign counters and the frozen rate,
-- and that the credited figures reach the queue, the admin ledger feeds and
-- the creator's own surfaces.
--
-- Fixtures are seeded as postgres (authenticated holds no INSERT on clips);
-- every RPC call below runs as authenticated, impersonating the admin, exactly
-- as the Phase 5 and 6 groups do.

create temp table pg_temp.p7_ids (
  p7_admin            uuid,
  p7_creator          uuid,
  p7_campaign         uuid,
  p7_clip             uuid,
  p7_clip_noviews     uuid,
  p7_clip_unchecked   uuid,
  p7_clip_rejected    uuid,
  p7_clip_budget      uuid,
  p7_campaign_cap     uuid,
  p7_clip_cap         uuid,
  p7_campaign_thresh  uuid,
  p7_clip_thresh      uuid,
  p7_token            text
) on commit drop;
grant select on pg_temp.p7_ids to authenticated;

do $p7_setup$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_cap uuid;
  v_thresh uuid;
  v_part uuid;
  v_part_cap uuid;
  v_part_thresh uuid;
  v_clip uuid;
  v_noviews uuid;
  v_unchecked uuid;
  v_rejected uuid;
  v_budget uuid;
  v_clip_cap uuid;
  v_clip_thresh uuid;
  v_token text;
  v_pass constant jsonb := '{"no_watermark":"yes","code_in_caption":"yes","publicly_visible":"yes","content_quality":"yes","platform_instagram":"yes"}'::jsonb;
begin
  -- The admin every prior group used (T9's PIN sits on this id): picking by
  -- created_at alone could land on the second admin Phase 5 created and mint
  -- nothing, so test_ids is the authority with a plain lookup as fallback.
  select admin_uuid into v_admin
  from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p7: no admin profile exists';
    insert into pg_temp.p7_ids values (null,null,null,null,null,null,null,null,null,null,null,null,null);
    return;
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p7-creator@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator7"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day'
  ) returning id into v_creator;
  update public.profiles set name = 'Clip P7 Creator' where id = v_creator;

  -- T9's stored token is preferred when it exists: it is bound to auth.uid(),
  -- so the impersonation has to happen before it is read. The PIN itself is the
  -- fallback, and no token at all self-skips the groups below - an environment
  -- fact, not a failure.
  select pin_token into v_token from pg_temp.p3_ids where pin_token is not null limit 1;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if v_token is null or public.admin_token_valid(v_token) is not true then
    v_token := public.admin_verify_access('604913') ->> 'token';
  end if;

  -- Main campaign: ₹50/1,000 views, ₹10,000 budget, no cap, no threshold.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values (
    'Phase 7 Approval Campaign', 'Reward engine fixture for the Clipping Phase 7 regression suite.',
    'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p7',
    array['instagram'], 10000.00, 50.0000, v_admin)
  returning id into v_campaign;

  -- Cap campaign: 25,400 views prices at ₹1,270.00 and must pay ₹300.00.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, max_reward_per_submission, created_by)
  values (
    'Phase 7 Cap Campaign', 'Cap fixture: gross ₹1,270.00 capped to ₹300.00.',
    'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p7cap',
    array['instagram'], 5000.00, 50.0000, 300.00, v_admin)
  returning id into v_cap;

  -- Threshold campaign: 999 views prices at ₹49.95, below the ₹50.00 floor,
  -- so the approval must be recorded and pay nothing at all.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, min_reward_threshold, created_by)
  values (
    'Phase 7 Threshold Campaign', 'Threshold fixture: ₹49.95 is below the ₹50.00 floor.',
    'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p7th',
    array['instagram'], 1000.00, 50.0000, 50.00, v_admin)
  returning id into v_thresh;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_campaign, v_creator, '700001') returning id into v_part;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_cap, v_creator, '700002') returning id into v_part_cap;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_thresh, v_creator, '700003') returning id into v_part_thresh;

  -- The clip that will be approved: 10,000 views at ₹50/1k = ₹500.00.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Approv1',
    'https://instagram.com/reel/P7Approv1', '700001', v_pass, 'passed', 10000)
  returning id into v_clip;

  -- Triage passed, views never recorded.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7NoViews',
    'https://instagram.com/reel/P7NoViews', '700001', v_pass, 'passed', null)
  returning id into v_noviews;

  -- Views recorded, triage never completed.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7NoCheck',
    'https://instagram.com/reel/P7NoCheck', '700001', 1000)
  returning id into v_unchecked;

  -- Terminal in the rejection direction, so its status must be refused.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views,
    status, rejection_reason, reviewed_by, reviewed_at)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Reject',
    'https://instagram.com/reel/P7Reject', '700001', v_pass, 'passed', 1000,
    'rejected', 'low_quality', v_admin, now())
  returning id into v_rejected;

  -- 500,000 views = ₹25,000.00 against whatever budget is left: this is the
  -- clip that must be refused without writing a single row.
  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Budget',
    'https://instagram.com/reel/P7Budget', '700001', v_pass, 'passed', 500000)
  returning id into v_budget;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_cap, v_part_cap, v_creator, 'instagram', 'https://instagram.com/reel/P7Capped1',
    'https://instagram.com/reel/P7Capped1', '700002', v_pass, 'passed', 25400)
  returning id into v_clip_cap;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_thresh, v_part_thresh, v_creator, 'instagram', 'https://instagram.com/reel/P7Below',
    'https://instagram.com/reel/P7Below', '700003', v_pass, 'passed', 999)
  returning id into v_clip_thresh;

  insert into pg_temp.p7_ids values (
    v_admin, v_creator, v_campaign, v_clip, v_noviews, v_unchecked, v_rejected,
    v_budget, v_cap, v_clip_cap, v_thresh, v_clip_thresh, v_token);
end $p7_setup$;

-- Canonicalises the approve RPC into either its payload or a value, so a raised
-- refusal (not_authorized) reads as one-liner data instead of killing the
-- transaction - the same convention p5_call uses.
create function pg_temp.p7_approve(p_clip uuid, p_pin text, p_verify jsonb, p_check jsonb, p_dry boolean)
returns jsonb language plpgsql as $p7_canon$
begin
  return public.admin_clip_approve_clip(p_clip, p_pin, p_verify, p_check, p_dry);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm, 'sqlstate', sqlstate);
end $p7_canon$;
grant execute on function pg_temp.p7_approve(uuid, text, jsonb, jsonb, boolean) to authenticated;

-- ===========================================================================
-- T27: DRY RUN - the preview computes the same figure the credit will, and
--      writes nothing at all
-- ===========================================================================
set role authenticated;
do $t27$
declare
  v_admin uuid;
  v_campaign uuid;
  v_clip uuid;
  v_noviews uuid;
  v_unchecked uuid;
  v_rejected uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
begin
  select p7_admin, p7_campaign, p7_clip, p7_clip_noviews, p7_clip_unchecked,
         p7_clip_rejected, p7_token
  into v_admin, v_campaign, v_clip, v_noviews, v_unchecked, v_rejected, v_token
  from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 dry run: no PIN token available in this environment';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  -- (1)-(3) The figure itself: 10,000 / 1,000 x 50 = 500.00, uncapped, with the
  -- campaign's budget position ahead of any approval.
  v_r := pg_temp.p7_approve(v_clip, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 dry run: the preview succeeds with the eight checks ticked',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'dry_run')::boolean is true
    and (v_r ->> 'would_succeed')::boolean is true, v_r::text);
  perform pg_temp.ok('clipping p7 dry run: 10,000 views at ₹50/1k previews ₹500.00',
    (v_r ->> 'amount')::numeric = 500.00
    and (v_r ->> 'gross')::numeric = 500.00
    and (v_r ->> 'capped')::boolean is false, v_r::text);
  perform pg_temp.ok('clipping p7 dry run: the budget position is ₹10,000 - ₹0 before any approval',
    (v_r ->> 'budget_total')::numeric = 10000.00
    and (v_r ->> 'budget_committed')::numeric = 0
    and (v_r ->> 'budget_remaining')::numeric = 10000.00
    and (v_r ->> 'budget_remaining_after')::numeric = 9500.00, v_r::text);
  perform pg_temp.ok('clipping p7 dry run: the preview writes nothing',
    (select count(*) from public.clip_rewards where clip_id = v_clip) = 0
    and (select status from public.clips where id = v_clip) = 'pending'
    and (select count(*) from public.clip_reviews where clip_id = v_clip and action = 'approve') = 0
    and (select budget_committed from public.clip_campaigns where id = v_campaign) = 0);

  -- (4) The eight checks gate the CALL, not the figure: they are unticked here,
  -- so the reason is incomplete while the money still previews.
  v_r := pg_temp.p7_approve(v_clip, v_token, null, null, true);
  perform pg_temp.ok('clipping p7 dry run: unticked checks are reported, not swallowed',
    (v_r ->> 'would_succeed')::boolean is false
    and (v_r ->> 'blocked_reason') = 'verification_incomplete'
    and (v_r ->> 'verification_ok')::boolean is false
    and (v_r ->> 'amount')::numeric = 500.00, v_r::text);

  -- (5)-(9) Every other gate, in the write path's own order, still previews the
  -- figure where a figure exists.
  v_r := pg_temp.p7_approve(v_noviews, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 dry run: no recorded views blocks the preview with no figure',
    (v_r ->> 'blocked_reason') = 'views_not_recorded'
    and (v_r ->> 'amount') is null, v_r::text);

  v_r := pg_temp.p7_approve(v_unchecked, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 dry run: an unreviewed triage checklist blocks the preview',
    (v_r ->> 'blocked_reason') = 'checklist_not_passed', v_r::text);

  v_r := pg_temp.p7_approve(v_rejected, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 dry run: a rejected clip is invalid_status',
    (v_r ->> 'blocked_reason') = 'invalid_status', v_r::text);

  v_r := pg_temp.p7_approve('00000000-0000-0000-0000-000000000000', v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 dry run: an unknown clip is clip_not_found',
    (v_r ->> 'blocked_reason') = 'clip_not_found', v_r::text);
end $t27$;
reset role;

-- ===========================================================================
-- T28: WRITE-PATH REFUSALS - every gate answers, and a refusal writes nothing
-- ===========================================================================
set role authenticated;
do $t28$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_clip uuid;
  v_noviews uuid;
  v_unchecked uuid;
  v_rejected uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
  v_rewards_before bigint;
  v_ledger_before bigint;
  v_budget_before numeric;
  v_reviews_before bigint;
  v_audit_before bigint;
begin
  select p7_admin, p7_creator, p7_campaign, p7_clip, p7_clip_noviews,
         p7_clip_unchecked, p7_clip_rejected, p7_token
  into v_admin, v_creator, v_campaign, v_clip, v_noviews, v_unchecked,
       v_rejected, v_token from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 refusals: no PIN token available in this environment';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  select count(*) into v_rewards_before from public.clip_rewards;
  select count(*) into v_ledger_before from public.ledger_entries where type = 'clip_reward';
  select budget_committed into v_budget_before from public.clip_campaigns where id = v_campaign;
  -- Delta guards, not zero: an approve committed outside this rollback lets a
  -- pre-existing row exist, and these two assertions are about what THIS
  -- refusal writes, not about the whole history of the tables.
  select count(*) into v_reviews_before from public.clip_reviews where action = 'approve';
  select count(*) into v_audit_before from public.admin_audit_log where action = 'admin.clip.approve';

  -- (1) Authorisation: a creator reaches is_admin() and is refused, and the
  -- refusal is a raise with the house 42501 code, not a business payload.
  perform pg_temp.impersonate(v_creator);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := pg_temp.p7_approve(v_clip, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: a creator cannot approve',
    (v_r ->> 'error') = 'not_authorized' and (v_r ->> 'sqlstate') = '42501', v_r::text);

  -- (2) Back to the admin: a wrong PIN is the same refusal.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := pg_temp.p7_approve(v_clip, 'not-the-token', v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: a wrong PIN is not_authorized',
    (v_r ->> 'error') = 'not_authorized', v_r::text);

  -- (3)-(7) The business gates, each answered as a value with its context.
  v_r := pg_temp.p7_approve('00000000-0000-0000-0000-000000000000', v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: an unknown clip is clip_not_found',
    (v_r ->> 'error') = 'clip_not_found', v_r::text);

  v_r := pg_temp.p7_approve(v_clip, v_token, null, null, false);
  perform pg_temp.ok('clipping p7 approve: an incomplete verification is refused',
    (v_r ->> 'error') = 'verification_incomplete', v_r::text);

  v_r := pg_temp.p7_approve(v_noviews, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: views that were never recorded are refused',
    (v_r ->> 'error') = 'views_not_recorded', v_r::text);

  v_r := pg_temp.p7_approve(v_unchecked, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: an unfinished triage checklist is refused',
    (v_r ->> 'error') = 'checklist_not_passed', v_r::text);

  v_r := pg_temp.p7_approve(v_rejected, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: a rejected clip is invalid_status',
    (v_r ->> 'error') = 'invalid_status' and (v_r ->> 'status') = 'rejected', v_r::text);

  -- (8) Failure atomicity: seven refusals later, not one money-shaped row exists
  -- and the campaign has not moved a paisa.
  perform pg_temp.ok('clipping p7 approve: seven refusals write no reward, no ledger row and no budget',
    (select count(*) from public.clip_rewards) = v_rewards_before
    and (select count(*) from public.ledger_entries where type = 'clip_reward') = v_ledger_before
    and (select budget_committed from public.clip_campaigns where id = v_campaign) = v_budget_before,
    'rewards before ' || v_rewards_before::text || ', ledger before ' || v_ledger_before::text);

  perform pg_temp.ok('clipping p7 approve: a refused clip is still pending',
    (select status from public.clips where id = v_clip) = 'pending'
    and (select status from public.clips where id = v_unchecked) = 'pending');

  perform pg_temp.ok('clipping p7 approve: no approve trail row exists for a refusal',
    (select count(*) from public.clip_reviews where action = 'approve') = v_reviews_before);

  perform pg_temp.ok('clipping p7 approve: no approve audit row exists for a refusal',
    (select count(*) from public.admin_audit_log where action = 'admin.clip.approve') = v_audit_before);
end $t28$;
reset role;

-- ===========================================================================
-- T29: THE APPROVAL - one transaction, one ledger row, one reward, the trail,
--      the audit, the counters and the frozen rate
-- ===========================================================================
set role authenticated;
do $t29$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
  v_reward_id uuid;
  v_ledger_id uuid;
  v_reward_count bigint;
  v_ledger_count bigint;
  v_trail_count bigint;
  v_audit_count bigint;
  v_verify_keys int;
begin
  select p7_admin, p7_creator, p7_campaign, p7_clip, p7_token
  into v_admin, v_creator, v_campaign, v_clip, v_token from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 approve: no PIN token available in this environment';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  -- (1) The write itself.
  v_r := pg_temp.p7_approve(v_clip, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 approve: 10,000 views approve for ₹500.00 and are locked',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'already_approved')::boolean is false
    and (v_r ->> 'amount')::numeric = 500.00
    and (v_r ->> 'status') = 'approved'
    and (v_r ->> 'locked')::boolean is true
    and (v_r ->> 'budget_remaining')::numeric = 9500.00, v_r::text);
  v_reward_id := (v_r ->> 'clip_rewards_id')::uuid;
  v_ledger_id := (v_r ->> 'ledger_entry_id')::uuid;

  -- (2) The clip: decided, stamped, claim cleared, evidence untouched.
  perform pg_temp.ok('clipping p7 approve: the clip becomes approved and reviewed by the admin',
    (select status = 'approved' and reviewed_by = v_admin and reviewed_at is not null
            and reviewer_id is null and valid_views = 10000
            and checklist_outcome = 'passed'
     from public.clips where id = v_clip));

  -- (3) Exactly one reward, holding every snapshot it was priced on.
  select count(*), (array_agg(r.id))[1] into v_reward_count, v_reward_id
  from public.clip_rewards r where r.clip_id = v_clip;
  perform pg_temp.ok('clipping p7 approve: exactly one reward row exists for the clip',
    v_reward_count = 1, 'found ' || v_reward_count::text);

  perform pg_temp.ok('clipping p7 approve: the reward snapshots views, rate, amount and lock state',
    (select reward_amount = 500.00 and valid_views = 10000
            and payout_per_1k_views = 50.0000 and capped is false
            and status = 'locked' and unlocked_at is null and unlock_reason is null
            and campaign_title = 'Phase 7 Approval Campaign'
            and platform = 'instagram' and created_by = v_admin
            and credited_at is not null
     from public.clip_rewards where clip_id = v_clip));

  -- (4) Exactly one ledger row, chained from zero, pointing at that reward.
  select count(*), (array_agg(l.id))[1] into v_ledger_count, v_ledger_id
  from public.ledger_entries l
  where l.type = 'clip_reward'
    and exists (select 1 from public.clip_rewards r
                where r.ledger_entry_id = l.id and r.clip_id = v_clip);
  perform pg_temp.ok('clipping p7 approve: exactly one clip_reward ledger entry exists',
    v_ledger_count = 1, 'found ' || v_ledger_count::text);

  perform pg_temp.ok('clipping p7 approve: the ledger entry credits ₹500.00 from a zero balance',
    (select amount = 500.00 and creator_id = v_creator
            and reference_type = 'clip_reward' and reference_id = v_reward_id
            and balance_before = 0 and balance_after = 500.00
     from public.ledger_entries
     where id = (select ledger_entry_id from public.clip_rewards where clip_id = v_clip)));

  -- (5) The trail row: the eight checks, the count and the amount it paid.
  select count(*) into v_trail_count
  from public.clip_reviews where clip_id = v_clip and action = 'approve';
  perform pg_temp.ok('clipping p7 approve: one approve trail row is appended',
    v_trail_count = 1, 'found ' || v_trail_count::text);

  select count(*) into v_verify_keys
  from public.clip_reviews rv, jsonb_object_keys(rv.verification) k
  where rv.clip_id = v_clip and rv.action = 'approve';
  perform pg_temp.ok('clipping p7 approve: the trail carries all eight verification checks as true',
    v_verify_keys = 8
    and (select bool_and((rv.verification ->> k.key)::boolean)
         from public.clip_reviews rv, jsonb_each(rv.verification) k
         where rv.clip_id = v_clip and rv.action = 'approve'),
    'keys ' || v_verify_keys::text);

  perform pg_temp.ok('clipping p7 approve: the trail stores the paid figure and no rejection reason',
    (select reward_amount = 500.00 and valid_views_after = 10000
            and valid_views_before is null and rejection_reason is null
            and admin_id = v_admin
     from public.clip_reviews where clip_id = v_clip and action = 'approve'));

  -- (6) The audit row, with enough in it to re-derive the money.
  select count(*) into v_audit_count
  from public.admin_audit_log
  where action = 'admin.clip.approve' and entity_type = 'clips' and entity_id = v_clip;
  perform pg_temp.ok('clipping p7 approve: one audit row is written',
    v_audit_count = 1, 'found ' || v_audit_count::text);

  perform pg_temp.ok('clipping p7 approve: the audit carries views, rate, amount, ledger id and budget',
    (select (details ->> 'valid_views')::numeric = 10000
            and (details ->> 'payout_per_1k_views')::numeric = 50.0000
            and (details ->> 'gross')::numeric = 500.00
            and (details ->> 'amount')::numeric = 500.00
            and (details ->> 'budget_before')::numeric = 0
            and (details ->> 'budget_after')::numeric = 500.00
            and (details ->> 'ledger_entry_id')::uuid is not null
            and (details ->> 'clip_rewards_id')::uuid is not null
     from public.admin_audit_log
     where action = 'admin.clip.approve' and entity_id = v_clip));

  -- (7) Campaign counters, maintained by the trigger from the reward ledger.
  perform pg_temp.ok('clipping p7 approve: the campaign counters move to the reward ledger',
    (select reward_totals = 500.00 and views_total = 10000
            and rewarded_clips_count = 1 and budget_committed = 500.00
            and budget_total = 10000.00
     from public.clip_campaigns where id = v_campaign),
    (select 'totals ' || reward_totals::text || ', committed ' || budget_committed::text
     from public.clip_campaigns where id = v_campaign));

  -- (8) The first credit froze the rate. The proof that the guard refuses to
  -- un-set it runs in T34 as postgres: authenticated holds only SELECT on
  -- clip_campaigns, so a direct update here would be a privilege error, not the
  -- trigger under test.
  perform pg_temp.ok('clipping p7 approve: the first credit freezes the campaign rate',
    (select rate_locked_at is not null from public.clip_campaigns where id = v_campaign));

  -- (9) The balance chain: every entry for this creator still reconciles, and
  -- the creator's balance is exactly the one credit.
  perform pg_temp.ok('clipping p7 approve: every ledger row still satisfies the balance invariant',
    (select count(*) from public.ledger_entries l
     where l.creator_id = v_creator
       and l.balance_after <> round(l.balance_before + l.amount, 2)) = 0);

  perform pg_temp.ok('clipping p7 approve: the creator balance is exactly the credit',
    (select round(coalesce(sum(amount), 0), 2) from public.ledger_entries
     where creator_id = v_creator) = 500.00,
    (select coalesce(sum(amount), 0)::text from public.ledger_entries where creator_id = v_creator));

  -- (10) Budget moved by exactly the amount credited, derived not incremented.
  perform pg_temp.ok('clipping p7 approve: budget_committed equals the reward sum',
    (select budget_committed = 500.00 and reward_totals = 500.00
            and views_total = 10000 and rewarded_clips_count = 1
     from public.clip_campaigns where id = v_campaign));
end $t29$;
reset role;

-- ===========================================================================
-- T30: IDEMPOTENCY AND FAILURE ATOMICITY - a retry is a success, a refusal
--      writes nothing, and the schema blocks a duplicate credit
-- ===========================================================================
set role authenticated;
do $t30$
declare
  v_admin uuid;
  v_campaign uuid;
  v_clip uuid;
  v_budget uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
  v_rewards bigint;
  v_ledger bigint;
  v_committed numeric;
  v_trail bigint;
  v_audit bigint;
  v_rewards_all bigint;
  v_ledger_all bigint;
begin
  select p7_admin, p7_campaign, p7_clip, p7_clip_budget, p7_token
  into v_admin, v_campaign, v_clip, v_budget, v_token from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 idempotency: no PIN token available in this environment';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  select count(*), count(*) filter (where l.type = 'clip_reward')
    into v_rewards, v_ledger
  from public.clip_rewards r
  left join public.ledger_entries l on l.id = r.ledger_entry_id
  where r.clip_id = v_clip;
  select budget_committed into v_committed from public.clip_campaigns where id = v_campaign;
  select count(*) into v_rewards_all from public.clip_rewards;
  select count(*) into v_ledger_all from public.ledger_entries where type = 'clip_reward';

  -- (1) The retry is the documented already_approved answer, with the reward it
  -- created - not an error, and not a second credit.
  v_r := pg_temp.p7_approve(v_clip, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 idempotency: a second approve answers already_approved',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'already_approved')::boolean is true
    and (v_r ->> 'amount')::numeric = 500.00
    and (v_r ->> 'status') = 'approved'
    and (v_r ->> 'locked')::boolean is true, v_r::text);

  perform pg_temp.ok('clipping p7 idempotency: the retry added nothing at all',
    (select count(*) from public.clip_rewards where clip_id = v_clip) = 1
    and (select count(*) from public.ledger_entries where type = 'clip_reward'
         and exists (select 1 from public.clip_rewards r
                     where r.ledger_entry_id = public.ledger_entries.id and r.clip_id = v_clip)) = 1
    and (select budget_committed from public.clip_campaigns where id = v_campaign) = v_committed);

  -- (2) The preview of a decided clip says so rather than pricing it twice.
  v_r := pg_temp.p7_approve(v_clip, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 idempotency: the dry run of an approved clip reports already_approved',
    (v_r ->> 'blocked_reason') = 'already_approved'
    and (v_r ->> 'would_succeed')::boolean is false, v_r::text);

  select budget_committed into v_committed from public.clip_campaigns where id = v_campaign;
  select count(*) into v_trail from public.clip_reviews where action = 'approve';
  select count(*) into v_audit from public.admin_audit_log where action = 'admin.clip.approve';

  -- (3) Budget: 500,000 views price at ₹25,000.00 against ₹9,500.00 left. The
  -- refusal carries every figure needed to explain itself.
  v_r := pg_temp.p7_approve(v_budget, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 budget: an approval beyond the remaining budget is refused',
    (v_r ->> 'error') = 'budget_exceeded', v_r::text);
  perform pg_temp.ok('clipping p7 budget: the refusal states the amount and the whole budget position',
    (v_r ->> 'amount')::numeric = 25000.00
    and (v_r ->> 'budget_total')::numeric = 10000.00
    and (v_r ->> 'budget_committed')::numeric = 500.00
    and (v_r ->> 'budget_remaining')::numeric = 9500.00, v_r::text);

  -- (4) Failure atomicity: budget_exceeded wrote nothing anywhere - no reward,
  -- no ledger row, no campaign movement, counted against the whole database so
  -- a write on another campaign could not hide behind this one.
  perform pg_temp.ok('clipping p7 budget: the refused approve wrote no reward and no ledger row',
    (select count(*) from public.clip_rewards) = v_rewards_all
    and (select count(*) from public.ledger_entries where type = 'clip_reward') = v_ledger_all);

  perform pg_temp.ok('clipping p7 budget: the refused clip is untouched and still pending',
    (select status = 'pending' and valid_views = 500000 and reviewed_at is null
     from public.clips where id = v_budget));

  perform pg_temp.ok('clipping p7 budget: no trail row and no audit row for the refusal',
    (select count(*) from public.clip_reviews where action = 'approve') = v_trail
    and (select count(*) from public.admin_audit_log where action = 'admin.clip.approve') = v_audit);

  perform pg_temp.ok('clipping p7 budget: the campaign budget did not move',
    (select budget_committed from public.clip_campaigns where id = v_campaign) = v_committed);

  -- The schema-level unique guard on a duplicate credit, the sign guard and the
  -- rate lock all live in T34: they insert into or update tables authenticated
  -- holds no privilege on, so they have to run as postgres to reach the
  -- constraint instead of failing on the grant.
end $t30$;
reset role;

-- ===========================================================================
-- T31: CAP, THRESHOLD AND THE ₹0.00 APPROVAL - the whole §12 table, proven
--      in rows: capped amounts clamp, sub-threshold amounts vanish, and a
--      zero credit is still a reward, a ledger row, a trail row and an audit
-- ===========================================================================
set role authenticated;
do $t31$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign_cap uuid;
  v_clip_cap uuid;
  v_campaign_thresh uuid;
  v_clip_thresh uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
  v_balance_before numeric;
  v_ledger_id uuid;
begin
  select p7_admin, p7_creator, p7_campaign_cap, p7_clip_cap,
         p7_campaign_thresh, p7_clip_thresh, p7_token
  into v_admin, v_creator, v_campaign_cap, v_clip_cap,
       v_campaign_thresh, v_clip_thresh, v_token from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 cap/threshold: no PIN token available in this environment';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  select round(coalesce(sum(amount), 0), 2) into v_balance_before
  from public.ledger_entries where creator_id = v_creator;

  -- (1)-(2) Cap: 25,400 views gross ₹1,270.00, paid ₹300.00, flagged capped.
  v_r := pg_temp.p7_approve(v_clip_cap, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 cap: ₹1,270.00 gross is paid as the ₹300.00 cap',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'amount')::numeric = 300.00
    and (v_r ->> 'gross')::numeric = 1270.00
    and (v_r ->> 'capped')::boolean is true, v_r::text);

  perform pg_temp.ok('clipping p7 cap: the reward row records the cap',
    (select reward_amount = 300.00 and capped is true and valid_views = 25400
     from public.clip_rewards where clip_id = v_clip_cap));

  perform pg_temp.ok('clipping p7 cap: the cap campaign counters follow the credit',
    (select reward_totals = 300.00 and budget_committed = 300.00
            and views_total = 25400 and rewarded_clips_count = 1
     from public.clip_campaigns where id = v_campaign_cap));

  -- (3)-(4) Threshold: 999 views prices at ₹49.95, below the ₹50.00 floor, so
  -- the approval is recorded and pays nothing.
  v_r := pg_temp.p7_approve(v_clip_thresh, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 threshold: a sub-threshold approval pays ₹0.00',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'amount')::numeric = 0
    and (v_r ->> 'gross')::numeric = 49.95
    and (v_r ->> 'status') = 'approved', v_r::text);

  perform pg_temp.ok('clipping p7 threshold: the ₹0.00 approval still gets its reward row',
    (select count(*) = 1 and min(reward_amount) = 0 and min(status) = 'locked'
     from public.clip_rewards where clip_id = v_clip_thresh));

  -- The zero ledger row exists, chains balance_after = balance_before, and
  -- leaves the creator's balance exactly where it was.
  select l.id into v_ledger_id from public.ledger_entries l
  join public.clip_rewards r on r.ledger_entry_id = l.id
  where r.clip_id = v_clip_thresh;
  perform pg_temp.ok('clipping p7 threshold: the ₹0.00 approval still gets its ledger row',
    v_ledger_id is not null
    and (select amount = 0 and balance_before = balance_after
         from public.ledger_entries where id = v_ledger_id));

  perform pg_temp.ok('clipping p7 threshold: a ₹0.00 credit leaves the balance unchanged',
    (select round(coalesce(sum(amount), 0), 2) from public.ledger_entries
     where creator_id = v_creator) = v_balance_before + 300.00,
    'balance ' || v_balance_before::text || ' -> 300 more');

  -- Counters, trail and audit all count the decision even though no money moved.
  perform pg_temp.ok('clipping p7 threshold: the campaign counts the clip but commits no budget',
    (select reward_totals = 0 and budget_committed = 0
            and views_total = 999 and rewarded_clips_count = 1
     from public.clip_campaigns where id = v_campaign_thresh));

  perform pg_temp.ok('clipping p7 threshold: the trail and audit record the ₹0.00 decision',
    (select reward_amount = 0 and valid_views_after = 999
     from public.clip_reviews where clip_id = v_clip_thresh and action = 'approve')
    and (select (details ->> 'amount')::numeric = 0
         from public.admin_audit_log
         where action = 'admin.clip.approve' and entity_id = v_clip_thresh));

  -- The two ledger-level guards (a negative credit is still refused, a ₹0.00
  -- row is allowed) run in T34 as postgres: authenticated holds no INSERT on
  -- ledger_entries, so an insert here would fail on the grant, not the check.
end $t31$;
reset role;

-- ===========================================================================
-- T32: READ SURFACES - the figures reach the queue, the admin ledger feeds,
--      the balance sheet and every creator-facing projection
-- ===========================================================================
set role authenticated;
do $t32$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_clip uuid;
  v_token text;
  v_r jsonb;
  v_x numeric;
  v_title text;
  v_status text;
begin
  select p7_admin, p7_creator, p7_campaign, p7_clip, p7_token
  into v_admin, v_creator, v_campaign, v_clip, v_token from pg_temp.p7_ids;
  if v_token is null then
    raise notice 'SKIP p7 read surfaces: no PIN token available in this environment';
    return;
  end if;

  -- The admin's own views of the credit.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := pg_temp.p5_call('list', jsonb_build_object('campaign_id', v_campaign));
  perform pg_temp.ok('clipping p7 queue: the stats carry the campaign budget position',
    (v_r -> 'stats' ->> 'budget_total')::numeric = 10000.00
    and (v_r -> 'stats' ->> 'budget_committed')::numeric = 500.00
    and (v_r -> 'stats' ->> 'approved')::numeric = 1, v_r::text);

  perform pg_temp.ok('clipping p7 queue: the approved row carries its ₹500.00',
    (select (c ->> 'reward_amount')::numeric = 500.00
     from jsonb_array_elements(v_r -> 'data') c
     where c ->> 'id' = v_clip::text), v_r::text);

  -- Unfiltered, the same envelope totals every campaign in the database: the
  -- Phase 7 fixtures alone carry ₹16,000 of budget and ₹800 of committed
  -- credit, on top of whatever the earlier phases seeded.
  v_r := pg_temp.p5_call('list', '{}'::jsonb);
  perform pg_temp.ok('clipping p7 queue: an unfiltered list still totals every campaign budget',
    (v_r -> 'stats' ->> 'budget_total')::numeric > 10000.00
    and (v_r -> 'stats' ->> 'budget_committed')::numeric >= 800.00, (v_r -> 'stats')::text);

  -- The admin ledger feed titles THIS creator's credit from the campaign
  -- snapshot; the creator filter keeps the other fixture creators' rows out.
  select item_title into v_title
  from public.admin_transactions(p_type => 'clip_reward', p_limit => 100)
  where creator_id = v_creator and amount = 500.00;
  perform pg_temp.ok('clipping p7 ledger: the admin feed titles the credit from the campaign snapshot',
    v_title = 'Campaign reward — Phase 7 Approval Campaign', coalesce(v_title, 'null'));

  v_x := (public.admin_transactions_totals(p_type => 'clip_reward', p_creator => v_creator)
          ->> 'credits')::numeric;
  perform pg_temp.ok('clipping p7 ledger: the totals feed counts the clipping credits of this creator',
    v_x = 800.00, coalesce(v_x::text, 'null'));

  select locked_clips into v_x
  from public.admin_balances(p_search => 'clipcreator7')
  where creator_id = v_creator;
  perform pg_temp.ok('clipping p7 balances: locked clips show the ₹800.00 still locked',
    v_x = 800.00, coalesce(v_x::text, 'null'));

  v_x := (public.admin_creator(v_creator) ->> 'locked_clips')::numeric;
  perform pg_temp.ok('clipping p7 creator detail: the locked figure is on the creator page',
    v_x = 800.00, coalesce(v_x::text, 'null'));

  -- The creator's own views of the same credit.
  perform pg_temp.impersonate(v_creator);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.clip_my_clips();
  perform pg_temp.ok('clipping p7 my clips: the approved row carries amount, snapshot rate and lock state',
    (select (c ->> 'reward_amount')::numeric = 500.00
            and (c ->> 'reward_rate')::numeric = 50.0000
            and (c ->> 'reward_status') = 'locked'
            and (c ->> 'reward_capped')::boolean is false
     from jsonb_array_elements(v_r -> 'clips') c
     where c ->> 'id' = v_clip::text), v_r::text);

  perform pg_temp.ok('clipping p7 my clips: an unapproved row shows no money yet',
    (select bool_and((c ->> 'reward_amount') is null and (c ->> 'reward_status') is null)
     from jsonb_array_elements(v_r -> 'clips') c
     where c ->> 'campaign_id' = (select p7_campaign from pg_temp.p7_ids)::text
       and c ->> 'status' = 'pending'), v_r::text);

  v_r := public.clip_clip_history(v_clip);
  perform pg_temp.ok('clipping p7 history: the clip projection carries its reward and lock state',
    (v_r -> 'clip' ->> 'reward_amount')::numeric = 500.00
    and (v_r -> 'clip' ->> 'reward_rate')::numeric = 50.0000
    and (v_r -> 'clip' ->> 'reward_status') = 'locked', (v_r -> 'clip')::text);

  perform pg_temp.ok('clipping p7 history: the approve row is on the trail with its figure',
    (select exists (
      select 1 from jsonb_array_elements(v_r -> 'reviews') e
      where e ->> 'action' = 'approve'
        and (e ->> 'reward_amount')::numeric = 500.00
        and (e ->> 'valid_views_after')::numeric = 10000)), v_r::text);

  select item_title, reward_views, reward_status into v_title, v_x, v_status
  from public.creator_transactions(v_creator, 50, 0)
  where type = 'clip_reward' and amount = 500.00;
  perform pg_temp.ok('clipping p7 creator ledger: the credit is titled, with its views and lock state',
    v_title = 'Campaign reward — Phase 7 Approval Campaign'
    and v_x = 10000 and v_status = 'locked', coalesce(v_title, 'null'));

  select reward_status into v_status
  from public.creator_transactions(v_creator, 50, 0)
  where type = 'clip_reward' and amount = 0;
  perform pg_temp.ok('clipping p7 creator ledger: the ₹0.00 credit is listed as locked money too',
    v_status = 'locked', coalesce(v_status, 'null'));
end $t32$;
reset role;

-- ===========================================================================
-- T33: FUNCTION SHAPE - admin-only, DEFINER, pinned search path, and no
--      direct path to the money tables
-- ===========================================================================
do $t33$
declare
  v_priv boolean;
begin
  select has_function_privilege('anon',
    'public.admin_clip_approve_clip(uuid,text,jsonb,jsonb,boolean)', 'execute') into v_priv;
  perform pg_temp.ok('clipping p7: anon holds no execute on the approve RPC', not v_priv);

  perform pg_temp.ok('clipping p7: authenticated holds execute on the approve RPC',
    has_function_privilege('authenticated',
      'public.admin_clip_approve_clip(uuid,text,jsonb,jsonb,boolean)', 'execute'));

  perform pg_temp.ok('clipping p7: the approve RPC is SECURITY DEFINER with a pinned search_path',
    (select prosecdef from pg_proc
     where proname = 'admin_clip_approve_clip' and pronamespace = 'public'::regnamespace)
    and (select coalesce(proconfig, '{}') @> array['search_path=public']
         from pg_proc
         where proname = 'admin_clip_approve_clip' and pronamespace = 'public'::regnamespace),
    'check prosecdef / proconfig');

  -- The money tables stay unreachable: only the security-definer functions
  -- above may write them, and no client role holds a direct handle.
  select has_table_privilege('authenticated', 'public.clip_rewards', 'insert') into v_priv;
  perform pg_temp.ok('clipping p7: authenticated cannot insert rewards directly', not v_priv);

  select has_table_privilege('authenticated', 'public.clip_rewards', 'update') into v_priv;
  perform pg_temp.ok('clipping p7: authenticated cannot update rewards directly', not v_priv);

  select has_table_privilege('authenticated', 'public.ledger_entries', 'insert') into v_priv;
  perform pg_temp.ok('clipping p7: authenticated cannot insert ledger rows directly', not v_priv);

  select has_table_privilege('authenticated', 'public.ledger_entries', 'update') into v_priv;
  perform pg_temp.ok('clipping p7: authenticated cannot rewrite ledger rows directly', not v_priv);

  select has_table_privilege('anon', 'public.clip_rewards', 'insert') into v_priv;
  perform pg_temp.ok('clipping p7: anon holds nothing on the money tables', not v_priv);

  -- The trigger that maintains the counters exists on the reward table.
  perform pg_temp.ok('clipping p7: the reward counter trigger is installed',
    exists (select 1 from pg_trigger
            where tgrelid = 'public.clip_rewards'::regclass
              and tgname = 'clip_campaigns_apply_reward'
              and tgenabled <> 'D'));

  perform pg_temp.ok('clipping p7: the clip_reward ledger rows carry a partial unique index',
    exists (select 1 from pg_indexes
            where schemaname = 'public'
              and indexname = 'ledger_clip_reward_reference_unique'));
end $t33$;
reset role;

-- ===========================================================================
-- T34: SCHEMA-LEVEL MONEY GUARDS - the rate lock, the duplicate-credit index
--      and the sign check, proven as postgres. These tests insert into
--      ledger_entries or update clip_campaigns, tables authenticated holds no
--      INSERT/UPDATE on at all, so running them as a client role would fail on
--      the grant instead of reaching the constraint under test.
-- ===========================================================================
do $t34$
declare
  v_campaign uuid;
  v_creator  uuid;
begin
  select p7_campaign, p7_creator into v_campaign, v_creator
  from pg_temp.p7_ids;
  if v_campaign is null and v_creator is null then
    raise notice 'SKIP p7 schema guards: no Phase 7 fixtures exist';
    return;
  end if;

  -- (1) The frozen rate: once a credit landed, un-setting rate_locked_at is
  -- refused by the lifecycle guard whatever the caller's role.
  if v_campaign is not null
     and exists (select 1 from public.clip_campaigns
                 where id = v_campaign and rate_locked_at is not null) then
    begin
      update public.clip_campaigns set rate_locked_at = null where id = v_campaign;
      perform pg_temp.ok('clipping p7: the rate lock cannot be un-set', false, 'update succeeded');
    exception when others then
      perform pg_temp.ok('clipping p7: the rate lock cannot be un-set',
        sqlerrm = 'clip_campaign_rate_lock_immutable', sqlerrm);
    end;
  end if;

  if v_creator is null then
    return;
  end if;

  -- (2) A second ledger row pointing at a credit that already exists is a
  -- unique violation, so no path can credit the same reward twice.
  if exists (select 1 from public.ledger_entries where type = 'clip_reward') then
    begin
      insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
        balance_before, balance_after)
      select creator_id, type, amount, reference_type, reference_id, balance_after, balance_after + amount
      from public.ledger_entries where type = 'clip_reward' limit 1;
      perform pg_temp.ok('clipping p7: a second ledger row for the same reward is blocked', false,
        'insert succeeded');
    exception when unique_violation then
      perform pg_temp.ok('clipping p7: a second ledger row for the same reward is blocked', true);
    end;
  end if;

  -- (3) The relaxed sign check still refuses a negative clipping credit: money
  -- only ever arrives through the approve function.
  begin
    insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
      balance_before, balance_after)
    values (v_creator, 'clip_reward', -1.00, 'clip_reward', gen_random_uuid(), 0, -1.00);
    perform pg_temp.ok('clipping p7: a negative clip_reward credit is still refused', false,
      'insert succeeded');
  exception when check_violation then
    perform pg_temp.ok('clipping p7: a negative clip_reward credit is still refused', true);
  end;

  -- (4) A ₹0.00 row is allowed - the Phase 1 `amount > 0` bound that would
  -- have refused it is exactly what Phase 7 relaxed.
  begin
    insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
      balance_before, balance_after)
    values (v_creator, 'clip_reward', 0, 'clip_reward', gen_random_uuid(), 0, 0);
    perform pg_temp.ok('clipping p7: a ₹0.00 clip_reward ledger row is allowed', true);
  exception when others then
    perform pg_temp.ok('clipping p7: a ₹0.00 clip_reward ledger row is allowed', false, sqlerrm);
  end;
end $t34$;

-- ===========================================================================
-- T35: CONCURRENCY - the serialiser, the stale claimant and the schema
--      ceiling. The dry run locks nothing; the write path takes the
--      creator advisory lock and holds it for the whole transaction; a
--      third claimant against a fully-committed budget fails cleanly with
--      budget_exceeded and writes nothing; sum(clip_rewards) equals
--      budget_committed and never exceeds budget_total; and the CHECK
--      constraint under the lifecycle guard refuses an over-committed
--      campaign even when the money flag is lifted. The true two-session
--      race is Playwright's (clippingphase.md 16: "the genuine parallel
--      case is proved in Playwright"); this group proves the serialised
--      interleave and the lock machinery SQL can observe in one
--      transaction.
-- ===========================================================================
create temp table pg_temp.p7_race (
  p7r_creator uuid,
  p7r_campaign uuid,
  p7r_clip1 uuid,
  p7r_clip2 uuid,
  p7r_clip3 uuid
) on commit drop;
grant select on pg_temp.p7_race to authenticated;

do $t35_setup$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_part uuid;
  v_clip1 uuid;
  v_clip2 uuid;
  v_clip3 uuid;
  v_pass constant jsonb := '{"no_watermark":"yes","code_in_caption":"yes","publicly_visible":"yes","content_quality":"yes","platform_instagram":"yes"}'::jsonb;
begin
  select admin_uuid into v_admin
  from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p7 concurrency: no admin profile exists';
    insert into pg_temp.p7_race values (null,null,null,null,null);
    return;
  end if;

  -- A creator the earlier groups never touched, so their advisory lock key
  -- starts provably cold: the dry run below must leave it at zero and the
  -- first write-path approval must be what warms it.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p7-race@test.local', crypt('cr-pw', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipracerace"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day'
  ) returning id into v_creator;
  update public.profiles set name = 'Clip P7 Race Creator' where id = v_creator;

  -- Rs1,000 of budget, Rs50/1k. Clip 1 (12,000 views = Rs600) plus clip 2
  -- (8,000 views = Rs400) fill it exactly; clip 3 (8,000 views = Rs400) is
  -- the claimant that must lose, cleanly.
  insert into public.clip_campaigns (
    title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values (
    'Phase 7 Race Campaign', 'Concurrency fixture: Rs1,000 that three clips race for.',
    'Post a reel with your 6-digit code in the caption.',
    'https://drive.google.com/drive/folders/clip-p7race',
    array['instagram'], 1000.00, 50.0000, v_admin)
  returning id into v_campaign;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_campaign, v_creator, '700007') returning id into v_part;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Race1',
    'https://instagram.com/reel/P7Race1', '700007', v_pass, 'passed', 12000)
  returning id into v_clip1;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Race2',
    'https://instagram.com/reel/P7Race2', '700007', v_pass, 'passed', 8000)
  returning id into v_clip2;

  insert into public.clips (campaign_id, participation_id, creator_id, platform, url,
    canonical_url, clip_code_snapshot, checklist, checklist_outcome, valid_views)
  values (v_campaign, v_part, v_creator, 'instagram', 'https://instagram.com/reel/P7Race3',
    'https://instagram.com/reel/P7Race3', '700007', v_pass, 'passed', 8000)
  returning id into v_clip3;

  insert into pg_temp.p7_race values (v_creator, v_campaign, v_clip1, v_clip2, v_clip3);
end $t35_setup$;

set role authenticated;
do $t35$
declare
  v_admin uuid;
  v_creator uuid;
  v_campaign uuid;
  v_clip1 uuid;
  v_clip2 uuid;
  v_clip3 uuid;
  v_token text;
  v_r jsonb;
  v_verify jsonb;
  v_adv bigint;
  v_key_hi oid;
  v_key_lo oid;
  v_rewards_all bigint;
  v_ledger_all bigint;
  v_trail bigint;
  v_audit bigint;
  v_committed numeric;
begin
  select p7_admin, p7_token into v_admin, v_token from pg_temp.p7_ids;
  select p7r_creator, p7r_campaign, p7r_clip1, p7r_clip2, p7r_clip3
  into v_creator, v_campaign, v_clip1, v_clip2, v_clip3
  from pg_temp.p7_race;
  if v_campaign is null then
    raise notice 'SKIP p7 concurrency: no race fixtures exist';
    return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if v_token is null or public.admin_token_valid(v_token) is not true then
    v_token := public.admin_verify_access('604913') ->> 'token';
  end if;
  if v_token is null then
    raise notice 'SKIP p7 concurrency: no PIN token available in this environment';
    return;
  end if;

  v_verify := jsonb_build_object(
    'url_opened', true, 'platform_correct', true, 'content_matches_brief', true,
    'ownership_confirmed', true, 'code_present', true, 'code_matches', true,
    'requirements_met', true, 'views_counted', true);

  v_key_hi := ((hashtextextended(v_creator::text, 0) >> 32) & 4294967295)::oid;
  v_key_lo := (hashtextextended(v_creator::text, 0) & 4294967295)::oid;

  -- (1)-(2) The preview prices Rs600 against the untouched Rs1,000 and takes
  -- no lock at all: the creator's advisory key is still cold afterwards,
  -- because the dry-run branch returns before every lock in the function.
  v_r := pg_temp.p7_approve(v_clip1, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 concurrency: the dry run previews Rs600 with the whole budget ahead',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'would_succeed')::boolean is true
    and (v_r ->> 'amount')::numeric = 600.00
    and (v_r ->> 'budget_committed')::numeric = 0
    and (v_r ->> 'budget_remaining_after')::numeric = 400.00, v_r::text);

  select count(*) into v_adv
  from pg_locks
  where locktype = 'advisory' and granted
    and classid = v_key_hi and objid = v_key_lo;
  perform pg_temp.ok('clipping p7 concurrency: the dry run took no advisory lock',
    v_adv = 0, 'held ' || v_adv::text);

  -- (3) The write path credits and warms the serialiser: exactly one
  -- ExclusiveLock on the creator's key, held by this backend for the rest
  -- of the transaction - the campaign row lock serialises on the same path.
  v_r := pg_temp.p7_approve(v_clip1, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 concurrency: the first approval credits Rs600',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'amount')::numeric = 600.00
    and (v_r ->> 'status') = 'approved', v_r::text);

  select count(*) into v_adv
  from pg_locks
  where locktype = 'advisory' and granted and mode = 'ExclusiveLock'
    and classid = v_key_hi and objid = v_key_lo;
  perform pg_temp.ok('clipping p7 concurrency: the write path holds the creator advisory lock',
    v_adv >= 1, 'held ' || v_adv::text);

  -- (4) The second approval fills the budget exactly: committed = total,
  -- the trigger-maintained reward sum equals it, and neither drifts.
  v_r := pg_temp.p7_approve(v_clip2, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 concurrency: the second approval fills the budget exactly',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'amount')::numeric = 400.00
    and (select budget_committed = 1000.00 and reward_totals = 1000.00
         from public.clip_campaigns where id = v_campaign), v_r::text);

  -- (5)-(6) The loser: a third claimant whose dry run would have said yes
  -- before the race now fails cleanly with the whole budget position, and
  -- the refusal is a pure no-op anywhere in the database.
  select count(*)
  into v_rewards_all from public.clip_rewards;
  select count(*) into v_ledger_all
  from public.ledger_entries where type = 'clip_reward';
  select count(*) into v_trail from public.clip_reviews where action = 'approve';
  select count(*) into v_audit
  from public.admin_audit_log where action = 'admin.clip.approve';
  select budget_committed into v_committed
  from public.clip_campaigns where id = v_campaign;

  v_r := pg_temp.p7_approve(v_clip3, v_token, v_verify, null, false);
  perform pg_temp.ok('clipping p7 concurrency: the losing claimant fails cleanly with budget_exceeded',
    (v_r ->> 'error') = 'budget_exceeded'
    and (v_r ->> 'amount')::numeric = 400.00
    and (v_r ->> 'budget_total')::numeric = 1000.00
    and (v_r ->> 'budget_committed')::numeric = 1000.00
    and (v_r ->> 'budget_remaining')::numeric = 0, v_r::text);

  perform pg_temp.ok('clipping p7 concurrency: the refusal wrote nothing anywhere',
    (select count(*) from public.clip_rewards) = v_rewards_all
    and (select count(*) from public.ledger_entries where type = 'clip_reward') = v_ledger_all
    and (select count(*) from public.clip_reviews where action = 'approve') = v_trail
    and (select count(*) from public.admin_audit_log where action = 'admin.clip.approve') = v_audit
    and (select budget_committed from public.clip_campaigns where id = v_campaign) = v_committed);

  perform pg_temp.ok('clipping p7 concurrency: the losing clip is untouched and still pending',
    (select status = 'pending' and valid_views = 8000 and reviewed_at is null
     from public.clips where id = v_clip3));

  -- (7) The ceiling itself: the reward sum equals the committed figure and
  -- the pair never exceeds the budget they came from.
  perform pg_temp.ok('clipping p7 concurrency: reward sum equals committed and never exceeds budget_total',
    (select budget_committed = reward_totals
            and budget_committed <= budget_total
            and reward_totals = 1000.00
            and (select count(*) from public.clip_rewards r
                 join public.clips c on c.id = r.clip_id
                 where c.campaign_id = v_campaign) = 2
     from public.clip_campaigns where id = v_campaign));

  -- (8) The preview never lies after the race either: it re-reads the fresh
  -- budget and reports the block instead of the stale Rs400 figure.
  v_r := pg_temp.p7_approve(v_clip3, v_token, v_verify, null, true);
  perform pg_temp.ok('clipping p7 concurrency: the preview after the race reports budget_exceeded',
    (v_r ->> 'would_succeed')::boolean is false
    and (v_r ->> 'blocked_reason') = 'budget_exceeded'
    and (v_r ->> 'budget_remaining')::numeric = 0, v_r::text);
end $t35$;
reset role;

-- T34 proved the guard refuses direct budget writes; this lifts the money
-- flag the approve function carries and proves the layer beneath it - the
-- CHECK constraint - still refuses an over-committed campaign. Runs as
-- postgres: authenticated holds no UPDATE on clip_campaigns at all.
do $t35_schema$
declare
  v_campaign uuid;
  v_committed numeric;
begin
  select p7r_campaign into v_campaign from pg_temp.p7_race;
  if v_campaign is null then
    raise notice 'SKIP p7 concurrency schema ceiling: no race fixtures exist';
    return;
  end if;
  select budget_committed into v_committed
  from public.clip_campaigns where id = v_campaign;

  perform set_config('paypage.clip_money', '1', true);
  begin
    update public.clip_campaigns
    set budget_committed = budget_total + 0.01
    where id = v_campaign;
    perform pg_temp.ok('clipping p7 concurrency: the CHECK constraint refuses an over-committed campaign',
      false, 'update succeeded');
  exception when check_violation then
    perform pg_temp.ok('clipping p7 concurrency: the CHECK constraint refuses an over-committed campaign',
      sqlerrm like '%clip_campaigns_budget_committed_check%', sqlerrm);
  end;

  perform pg_temp.ok('clipping p7 concurrency: the refused ceiling write left the figure untouched',
    (select budget_committed from public.clip_campaigns where id = v_campaign) = v_committed);

  perform set_config('paypage.clip_money', '0', true);
  perform pg_temp.ok('clipping p7 concurrency: the money flag is handed back clean',
    coalesce(current_setting('paypage.clip_money', true), '0') = '0');
end $t35_schema$;
-- ============================================================================
-- PHASE 8: STOP, CLOSE, UNLOCK -- clippingphase.md section 17 regression groups.
--
-- Exercises the Phase 8 RPCs end to end on a self-contained fixture: stop
-- (creator self-serve unlock), close (admin cascade unlock + lapse + audit),
-- post-close immutability, the three balance helpers, stop-then-close
-- idempotency and authorization. The functional groups run as postgres with
-- the JWT claim GUCs set to simulate each user (auth.uid() reads
-- request.jwt.claim.sub); the groups that must prove the privilege floor
-- switch to `set role authenticated` / `set role anon`.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Phase 8 fixtures.
-- ---------------------------------------------------------------------------
create temp table pg_temp.p8_ids (
  admin_id           uuid,
  creator_a          uuid,
  creator_b          uuid,  -- suspended: proves the stop guard, admin reads still work
  creator_c          uuid,
  creator_d          uuid,  -- no clipping history at all
  camp_stop          uuid,
  camp_close         uuid,
  camp_draft         uuid,
  camp_idem          uuid,
  part_stop_a        uuid,
  part_stop_b        uuid,
  part_close_a       uuid,
  part_close_b       uuid,  -- removed_by_admin
  part_close_c       uuid,  -- stopped
  part_idem_a        uuid,
  clip_stop_a        uuid,
  clip_stop_b        uuid,
  clip_close_a       uuid,
  clip_close_b       uuid,
  clip_close_c       uuid,
  clip_close_pending uuid,
  clip_idem_a        uuid,
  rew_stop_a         uuid,
  rew_stop_b         uuid,
  rew_close_a        uuid,
  rew_close_b        uuid,
  rew_close_c        uuid,
  rew_idem_a         uuid,
  pin_token          text
) on commit drop;
grant select, insert, update on pg_temp.p8_ids to authenticated, anon;

do $p8_setup$
declare
  v_admin uuid;
  v_pin   text;
  v_a uuid; v_b uuid; v_c uuid; v_d uuid;
  v_stop uuid; v_close uuid; v_draft uuid; v_idem uuid;
  v_psa uuid; v_psb uuid; v_pca uuid; v_pcb uuid; v_pcc uuid; v_pia uuid;
  v_csa uuid; v_csb uuid; v_cca uuid; v_ccb uuid; v_ccc uuid; v_ccp uuid; v_cia uuid;
  v_rsa uuid; v_rsb uuid; v_rca uuid; v_rcb uuid; v_rcc uuid; v_ria uuid;
  v_l uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p8: no admin profile exists.';
    insert into pg_temp.p8_ids values
      (null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,
       null,null,null,null,null,null,null,null,null,null,null,null,null,null);
    return;
  end if;

  -- Reuse the Phase 3 token; fall back to the known PIN.
  select pin_token into v_pin from pg_temp.p3_ids where pin_token is not null limit 1;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if v_pin is null or public.admin_token_valid(v_pin) is not true then
    v_pin := public.admin_verify_access('604913') ->> 'token';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p8-creator-a@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatora8"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days')
  returning id into v_a;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p8-creator-b@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorb8"}'::jsonb,
    now() - interval '3 days', now() - interval '3 days')
  returning id into v_b;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p8-creator-c@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorc8"}'::jsonb,
    now() - interval '2 days', now() - interval '2 days')
  returning id into v_c;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p8-creator-d@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator8"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_d;

  update public.profiles set name = 'Clip P8 Creator A' where id = v_a;
  update public.profiles set name = 'Clip P8 Creator B' where id = v_b;
  update public.profiles set name = 'Clip P8 Creator C' where id = v_c;
  update public.profiles set name = 'Clip P8 Creator D' where id = v_d;
  update public.profiles set is_suspended = true where id = v_b;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 8 Stop Campaign', 'Phase 8 stop/close fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p8-stop',
    array['instagram','youtube'], 10000.00, 50.0000, v_admin)
  returning id into v_stop;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 8 Close Campaign', 'Phase 8 stop/close fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p8-close',
    array['instagram','youtube','tiktok'], 10000.00, 50.0000, v_admin)
  returning id into v_close;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 8 Draft Campaign', 'Phase 8 stop/close fixtures.', 'Never published.',
    'https://drive.google.com/drive/folders/clip-p8-draft',
    array['instagram'], 10000.00, 50.0000, v_admin)
  returning id into v_draft;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 8 Idem Campaign', 'Phase 8 stop/close fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p8-idem',
    array['instagram'], 10000.00, 50.0000, v_admin)
  returning id into v_idem;

  update public.clip_campaigns set status = 'published', published_at = now()
   where id in (v_stop, v_close, v_idem);

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_stop, v_a, '830001') returning id into v_psa;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_stop, v_b, '830002') returning id into v_psb;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_close, v_a, '840001') returning id into v_pca;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_close, v_b, '840002') returning id into v_pcb;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_close, v_c, '840003') returning id into v_pcc;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_idem, v_a, '850001') returning id into v_pia;

  update public.clip_campaign_participants set status = 'removed_by_admin' where id = v_pcb;
  update public.clip_campaign_participants set status = 'stopped', stopped_at = now() where id = v_pcc;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_stop, v_psa, v_a, '830001', 'instagram',
    'https://instagram.com/reel/STOPA1', 'approved', 10000, v_admin, now())
  returning id into v_csa;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_stop, v_psb, v_b, '830002', 'youtube',
    'https://youtube.com/shorts/STOPB1', 'approved', 10000, v_admin, now())
  returning id into v_csb;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_close, v_pca, v_a, '840001', 'tiktok',
    'https://tiktok.com/@p8a/video/7000000000000000001', 'approved', 12000, v_admin, now())
  returning id into v_cca;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_close, v_pcb, v_b, '840002', 'instagram',
    'https://instagram.com/reel/CLOSEB1', 'approved', 8000, v_admin, now())
  returning id into v_ccb;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_close, v_pcc, v_c, '840003', 'youtube',
    'https://youtube.com/shorts/CLOSEC1', 'approved', 6000, v_admin, now())
  returning id into v_ccc;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url)
  values (v_close, v_pca, v_a, '840001', 'instagram', 'https://instagram.com/reel/PENDC1')
  returning id into v_ccp;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_idem, v_pia, v_a, '850001', 'instagram',
    'https://instagram.com/reel/IDEMA1', 'approved', 4000, v_admin, now())
  returning id into v_cia;

  -- Reward + backing ledger row for each approved clip (as approve would have).
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 0, 500.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_stop, v_psa, v_csa, v_a, v_l, 10000, 50.0000, 500.00,
    'Phase 8 Stop Campaign', 'instagram', v_admin, 'locked') returning id into v_rsa;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_b, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 0, 500.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_stop, v_psb, v_csb, v_b, v_l, 10000, 50.0000, 500.00,
    'Phase 8 Stop Campaign', 'youtube', v_admin, 'locked') returning id into v_rsb;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 600.00, 'clip_reward', gen_random_uuid(), 500, 1100)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_close, v_pca, v_cca, v_a, v_l, 12000, 50.0000, 600.00,
    'Phase 8 Close Campaign', 'tiktok', v_admin, 'locked') returning id into v_rca;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_b, 'clip_reward', 400.00, 'clip_reward', gen_random_uuid(), 500, 900)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_close, v_pcb, v_ccb, v_b, v_l, 8000, 50.0000, 400.00,
    'Phase 8 Close Campaign', 'instagram', v_admin, 'locked') returning id into v_rcb;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_c, 'clip_reward', 300.00, 'clip_reward', gen_random_uuid(), 0, 300.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_close, v_pcc, v_ccc, v_c, v_l, 6000, 50.0000, 300.00,
    'Phase 8 Close Campaign', 'youtube', v_admin, 'locked') returning id into v_rcc;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 200.00, 'clip_reward', gen_random_uuid(), 1100, 1300)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_idem, v_pia, v_cia, v_a, v_l, 4000, 50.0000, 200.00,
    'Phase 8 Idem Campaign', 'instagram', v_admin, 'locked') returning id into v_ria;

  -- Creator D: a non-clipping ledger balance, so the helpers have a no-history case.
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_d, 'adjustment', 250.00, 'adjustment', gen_random_uuid(), 0, 250.00);

  insert into pg_temp.p8_ids values
    (v_admin, v_a, v_b, v_c, v_d, v_stop, v_close, v_draft, v_idem,
     v_psa, v_psb, v_pca, v_pcb, v_pcc, v_pia,
     v_csa, v_csb, v_cca, v_ccb, v_ccc, v_ccp, v_cia,
     v_rsa, v_rsb, v_rca, v_rcb, v_rcc, v_ria, v_pin);
end $p8_setup$;

-- ===========================================================================
-- T9a: STOP -- self-serve unlock of exactly this creator's reward in exactly
--      this campaign, zero ledger rows, zero audit rows, idempotent.
-- ===========================================================================
do $p8_stop$
declare
  v_a uuid; v_admin uuid; v_camp uuid; v_part uuid; v_rew uuid;
  v_r jsonb;
  v_ledger_before bigint; v_ledger_after bigint;
  v_audit_before bigint; v_audit_after bigint;
begin
  select creator_a, admin_id, camp_stop, part_stop_a, rew_stop_a
    into v_a, v_admin, v_camp, v_part, v_rew from pg_temp.p8_ids;
  if v_a is null then raise notice 'SKIP p8 stop: fixtures unavailable.'; return; end if;

  select count(*) into v_ledger_before from public.ledger_entries;
  select count(*) into v_audit_before from public.admin_audit_log;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(v_part, 'done with this one');

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  perform pg_temp.ok('clipping p8 stop: a fresh stop unlocks this creator''s own reward',
    (v_r->>'ok')::boolean is true
    and (v_r->>'unchanged')::boolean is false
    and (v_r->>'already_stopped')::boolean is false
    and (v_r->>'status') = 'stopped'
    and (v_r->>'participation_status') = 'stopped'
    and (v_r->>'campaign_id')::uuid = v_camp
    and (v_r->>'participation_id')::uuid = v_part
    and (v_r->>'unlocked_count')::int = 1
    and (v_r->>'unlocked_amount')::numeric = 500.00,
    v_r::text);

  perform pg_temp.ok('clipping p8 stop: the participation is stopped with a reason and timestamp',
    (select status = 'stopped' and stopped_at is not null and stop_reason = 'done with this one'
       from public.clip_campaign_participants where id = v_part));

  perform pg_temp.ok('clipping p8 stop: the reward unlocks with reason creator_stopped',
    (select status = 'unlocked' and unlock_reason = 'creator_stopped' and unlocked_at is not null
       from public.clip_rewards where id = v_rew));

  perform pg_temp.ok('clipping p8 stop: the other creator''s reward in the same campaign stays locked',
    (select status = 'locked' from public.clip_rewards
      where id = (select rew_stop_b from pg_temp.p8_ids)));

  perform pg_temp.ok('clipping p8 stop: this creator''s reward in another campaign stays locked',
    (select status = 'locked' from public.clip_rewards
      where id = (select rew_close_a from pg_temp.p8_ids)));

  perform pg_temp.ok('clipping p8 stop: the stop reports the new spendable balance',
    (v_r->>'spendable_balance')::numeric = 500.00, v_r->>'spendable_balance');

  select count(*) into v_ledger_after from public.ledger_entries;
  select count(*) into v_audit_after from public.admin_audit_log;
  perform pg_temp.ok('clipping p8 stop: a stop writes zero ledger and zero audit rows',
    v_ledger_after = v_ledger_before and v_audit_after = v_audit_before,
    format('ledger %s->%s audit %s->%s', v_ledger_before, v_ledger_after, v_audit_before, v_audit_after));

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(v_part, 'again');
  perform pg_temp.ok('clipping p8 stop: a second stop is idempotent already_stopped',
    (v_r->>'ok')::boolean is true
    and (v_r->>'unchanged')::boolean is true
    and (v_r->>'already_stopped')::boolean is true
    and (v_r->>'unlocked_count')::int = 0
    and (v_r->>'unlocked_amount')::numeric = 0,
    v_r::text);
end $p8_stop$;

-- ===========================================================================
-- T9b: CLOSE -- published -> closed, lapse + complete + cascade unlock,
--      exactly one audit row, zero ledger rows, idempotent, draft refused.
-- ===========================================================================
do $p8_close$
declare
  v_admin uuid; v_close uuid; v_draft uuid; v_pin text; v_pending uuid;
  v_r jsonb;
  v_ledger_before bigint; v_ledger_after bigint;
  v_audit_before bigint; v_audit_after bigint;
begin
  select admin_id, camp_close, camp_draft, pin_token, clip_close_pending
    into v_admin, v_close, v_draft, v_pin, v_pending from pg_temp.p8_ids;
  if v_admin is null or v_pin is null then
    raise notice 'SKIP p8 close: fixtures or PIN unavailable.'; return;
  end if;

  select count(*) into v_ledger_before from public.ledger_entries;
  select count(*) into v_audit_before
    from public.admin_audit_log where action = 'campaign.clip.close';

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_clip_close_campaign(v_close, v_pin);

  perform pg_temp.ok('clipping p8 close: a fresh close closes and reports the cascade',
    (v_r->>'ok')::boolean is true
    and (v_r->>'unchanged')::boolean is false
    and (v_r->>'status') = 'closed'
    and (v_r->>'campaign_id')::uuid = v_close
    and (v_r->>'unlocked_count')::int = 3
    and (v_r->>'unlocked_amount')::numeric = 1300.00
    and (v_r->>'stopped_participants')::int = 1
    and (v_r->>'lapsed_clips')::int = 1,
    v_r::text);

  perform pg_temp.ok('clipping p8 close: the campaign records closed_at and closed_by',
    (select status = 'closed' and closed_at is not null and closed_by = v_admin
       from public.clip_campaigns where id = v_close));

  perform pg_temp.ok('clipping p8 close: all locked rewards unlock including removed and stopped participants',
    (select count(*) = 3
        and bool_and(status = 'unlocked' and unlock_reason = 'campaign_closed' and unlocked_at is not null)
       from public.clip_rewards
      where id in ((select rew_close_a from pg_temp.p8_ids),
                   (select rew_close_b from pg_temp.p8_ids),
                   (select rew_close_c from pg_temp.p8_ids))));

  perform pg_temp.ok('clipping p8 close: the pending clip is lapsed with a cleared claim',
    (select status = 'lapsed' and lapse_reason = 'campaign_closed' and reviewer_id is null
       from public.clips where id = v_pending));

  perform pg_temp.ok('clipping p8 close: the active participation completed',
    (select status = 'completed' from public.clip_campaign_participants
      where id = (select part_close_a from pg_temp.p8_ids)));

  select count(*) into v_ledger_after from public.ledger_entries;
  select count(*) into v_audit_after from public.admin_audit_log where action = 'campaign.clip.close';
  perform pg_temp.ok('clipping p8 close: a close writes zero ledger rows',
    v_ledger_after = v_ledger_before, format('ledger %s->%s', v_ledger_before, v_ledger_after));
  perform pg_temp.ok('clipping p8 close: a close writes exactly one audit row',
    v_audit_after = v_audit_before + 1, format('audit %s->%s', v_audit_before, v_audit_after));

  v_r := public.admin_clip_close_campaign(v_close, v_pin);
  perform pg_temp.ok('clipping p8 close: a second close is unchanged already_closed',
    (v_r->>'ok')::boolean is true
    and (v_r->>'unchanged')::boolean is true
    and (v_r->>'already_closed')::boolean is true
    and (v_r->>'status') = 'closed',
    v_r::text);
  perform pg_temp.ok('clipping p8 close: the second close writes no second audit row',
    (select count(*) from public.admin_audit_log where action = 'campaign.clip.close') = v_audit_before + 1);

  v_r := public.admin_clip_close_campaign(v_draft, v_pin);
  perform pg_temp.ok('clipping p8 close: a draft campaign answers invalid_status',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'invalid_status', v_r::text);
  perform pg_temp.ok('clipping p8 close: the draft campaign is untouched',
    (select status = 'draft' from public.clip_campaigns where id = v_draft));
end $p8_close$;

-- ===========================================================================
-- T9c: POST-CLOSE IMMUTABILITY -- every write path refuses a closed campaign
--      with campaign_closed and changes nothing.
-- ===========================================================================
do $p8_imm$
declare
  v_admin uuid; v_close uuid; v_part uuid; v_clip uuid; v_pending uuid; v_pin text;
  v_r jsonb;
begin
  select admin_id, camp_close, part_close_a, clip_close_a, clip_close_pending, pin_token
    into v_admin, v_close, v_part, v_clip, v_pending, v_pin from pg_temp.p8_ids;
  if v_admin is null or v_pin is null then raise notice 'SKIP p8 immutability.'; return; end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.admin_clip_update_campaign(v_close, '{"title":"renamed"}'::jsonb, v_pin);
  perform pg_temp.ok('clipping p8 immutability: update_campaign refuses a closed campaign',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'campaign_closed', v_r::text);

  v_r := public.admin_clip_rotate_code(v_part, v_pin);
  perform pg_temp.ok('clipping p8 immutability: rotate_code refuses a closed campaign',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'campaign_closed', v_r::text);

  v_r := public.admin_clip_remove_participant(v_part, 'because', v_pin);
  perform pg_temp.ok('clipping p8 immutability: remove_participant refuses a closed campaign',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'campaign_closed', v_r::text);

  v_r := public.admin_clip_set_views(v_clip, 5000, 'manual', v_pin);
  perform pg_temp.ok('clipping p8 immutability: set_views refuses a closed campaign',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'campaign_closed', v_r::text);

  v_r := public.admin_clip_approve_clip(v_pending, v_pin, null, null, false);
  perform pg_temp.ok('clipping p8 immutability: approve refuses a closed campaign',
    (v_r->>'ok')::boolean is false and (v_r->>'error') = 'campaign_closed', v_r::text);

  perform pg_temp.ok('clipping p8 immutability: the closed campaign and its money are untouched',
    (select status = 'closed' from public.clip_campaigns where id = v_close)
    and (select status = 'unlocked' from public.clip_rewards
          where id = (select rew_close_a from pg_temp.p8_ids)));
end $p8_imm$;

-- ===========================================================================
-- T9d: BALANCE HELPERS -- locked total, ledger balance and spendable balance
--      agree with independent sums for every creator, including a no-history
--      creator.
-- ===========================================================================
do $p8_bal$
declare
  v_admin uuid; v_creators uuid[]; v_cid uuid;
  v_locked_fn numeric; v_locked_sql numeric; v_ledger_fn numeric; v_ledger_sql numeric;
  v_sp jsonb;
begin
  select admin_id, array[creator_a, creator_b, creator_c, creator_d]
    into v_admin, v_creators from pg_temp.p8_ids;
  if v_admin is null then raise notice 'SKIP p8 balance.'; return; end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  foreach v_cid in array v_creators loop
    v_locked_fn := (public.creator_clipped_locked_total(v_cid)->>'locked_total')::numeric;
    select coalesce(sum(reward_amount), 0) into v_locked_sql
      from public.clip_rewards where creator_id = v_cid and status = 'locked';
    v_ledger_fn := public.current_ledger_balance(v_cid);
    select coalesce(sum(amount), 0) into v_ledger_sql
      from public.ledger_entries where creator_id = v_cid;
    v_sp := public.creator_spendable_balance(v_cid);

    perform pg_temp.ok(format('clipping p8 balance: locked total equals the independent sum (%s)', v_cid),
      v_locked_fn = round(v_locked_sql, 2), format('fn %s sql %s', v_locked_fn, v_locked_sql));
    perform pg_temp.ok(format('clipping p8 balance: ledger balance equals the ledger sum (%s)', v_cid),
      v_ledger_fn = round(v_ledger_sql, 2), format('fn %s sql %s', v_ledger_fn, v_ledger_sql));
    perform pg_temp.ok(format('clipping p8 balance: available is ledger minus locked, floored at zero (%s)', v_cid),
      (v_sp->>'available')::numeric = greatest(round(v_ledger_sql - v_locked_sql, 2), 0),
      format('available %s', v_sp->>'available'));
    perform pg_temp.ok(format('clipping p8 balance: the breakdown is internally consistent (%s)', v_cid),
      (v_sp->>'ledger_balance')::numeric = v_ledger_fn
      and (v_sp->>'locked_clips')::numeric = v_locked_fn
      and (v_sp->>'available')::numeric = greatest(round(v_ledger_fn - v_locked_fn, 2), 0));
  end loop;

  perform pg_temp.ok('clipping p8 balance: a creator with no clipping history has zero locked and a full balance',
    (public.creator_clipped_locked_total((select creator_d from pg_temp.p8_ids))->>'locked_total')::numeric = 0
    and (public.creator_spendable_balance((select creator_d from pg_temp.p8_ids))->>'available')::numeric = 250.00);
end $p8_bal$;

-- ===========================================================================
-- T9e: IDEMPOTENCY -- stop then close unlocks nothing twice and re-values
--      nothing.
-- ===========================================================================
do $p8_idem$
declare
  v_admin uuid; v_a uuid; v_camp uuid; v_part uuid; v_rew uuid; v_pin text;
  v_r jsonb;
  v_amount numeric; v_views bigint; v_rate numeric; v_ledger uuid;
  v_unlock_stop timestamptz; v_unlock_after timestamptz;
  v_sum_before numeric; v_sum_after numeric;
begin
  select admin_id, creator_a, camp_idem, part_idem_a, rew_idem_a, pin_token
    into v_admin, v_a, v_camp, v_part, v_rew, v_pin from pg_temp.p8_ids;
  if v_admin is null or v_pin is null then raise notice 'SKIP p8 idempotency.'; return; end if;

  select reward_amount, valid_views, payout_per_1k_views, ledger_entry_id
    into v_amount, v_views, v_rate, v_ledger from public.clip_rewards where id = v_rew;
  select coalesce(sum(reward_amount), 0) into v_sum_before from public.clip_rewards;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(v_part, null);
  perform pg_temp.ok('clipping p8 idem: the stop unlocks the only reward',
    (v_r->>'unlocked_count')::int = 1 and (v_r->>'unlocked_amount')::numeric = 200.00, v_r::text);
  select unlocked_at into v_unlock_stop from public.clip_rewards where id = v_rew;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_clip_close_campaign(v_camp, v_pin);
  perform pg_temp.ok('clipping p8 idem: the close finds nothing left to unlock',
    (v_r->>'ok')::boolean is true and (v_r->>'unlocked_count')::int = 0
    and (v_r->>'unlocked_amount')::numeric = 0, v_r::text);

  select unlocked_at into v_unlock_after from public.clip_rewards where id = v_rew;
  select coalesce(sum(reward_amount), 0) into v_sum_after from public.clip_rewards;
  perform pg_temp.ok('clipping p8 idem: stop-then-close never unlocks or re-values twice',
    (select reward_amount = v_amount and valid_views = v_views and payout_per_1k_views = v_rate
            and ledger_entry_id = v_ledger and status = 'unlocked' and unlock_reason = 'creator_stopped'
       from public.clip_rewards where id = v_rew)
    and v_unlock_after = v_unlock_stop
    and v_sum_after = v_sum_before);
end $p8_idem$;

-- ===========================================================================
-- T9f: AUTHORIZATION -- ownership, suspension, and the privilege floor.
-- ===========================================================================
do $p8_auth$
declare
  v_admin uuid; v_a uuid; v_b uuid; v_part_b uuid;
  v_r jsonb;
begin
  select admin_id, creator_a, creator_b, part_stop_b
    into v_admin, v_a, v_b, v_part_b from pg_temp.p8_ids;
  if v_admin is null then raise notice 'SKIP p8 authorization.'; return; end if;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_stop_campaign(v_part_b, 'sneaky');
    perform pg_temp.ok('clipping p8 auth: a creator cannot stop another creator''s participation',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: a creator cannot stop another creator''s participation', true);
  end;

  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_stop_campaign(v_part_b, 'let me out');
    perform pg_temp.ok('clipping p8 auth: a suspended creator cannot stop', false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: a suspended creator cannot stop', true);
  end;

  begin
    v_r := public.creator_spendable_balance(v_b);
    perform pg_temp.ok('clipping p8 auth: a suspended creator''s own read helper is refused',
      false, coalesce(v_r::text, ''));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: a suspended creator''s own read helper is refused', true);
  end;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.creator_spendable_balance(v_b);
  perform pg_temp.ok('clipping p8 auth: an admin can still read a suspended creator''s balance',
    (v_r->>'ok')::boolean is true and (v_r->>'creator_id')::uuid = v_b, v_r::text);
end $p8_auth$;

set role authenticated;
do $p8_dml$
declare
  v_rew uuid;
begin
  select rew_idem_a into v_rew from pg_temp.p8_ids;
  if v_rew is null then return; end if;
  begin
    update public.clip_rewards
       set status = 'unlocked', unlock_reason = 'creator_stopped', unlocked_at = now()
     where id = v_rew;
    perform pg_temp.ok('clipping p8 auth: authenticated cannot update clip_rewards directly',
      false, 'update succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: authenticated cannot update clip_rewards directly', true);
  end;
end $p8_dml$;
reset role;

set role anon;
do $p8_anon$
declare
  v_n bigint;
begin
  begin
    select count(*) into v_n from public.clip_rewards;
    perform pg_temp.ok('clipping p8 auth: anon holds no SELECT on clip_rewards',
      false, format('read %s rows', v_n));
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: anon holds no SELECT on clip_rewards', true);
  end;

  begin
    perform public.creator_spendable_balance();
    perform pg_temp.ok('clipping p8 auth: anon cannot call a balance helper', false, 'call succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p8 auth: anon cannot call a balance helper', true);
  end;
end $p8_anon$;
reset role;

-- ============================================================================
-- PHASE 9 - WITHDRAWAL ELIGIBILITY & CREATOR MONEY SURFACES
-- (docs/clippingphase.md lines 3110-3439)
--
-- The lock becomes a hard FLOOR on what a creator can withdraw:
--   spendable = greatest(ledger - locked clip rewards, 0)
-- applied by create_withdrawal_reservation() at BOTH balance checks, and read
-- through the new zero-argument creator_locked_clips_balance() helper. This
-- group proves the acceptance matrix on dedicated fixtures:
--
--   creator_e  ledger 1240 / locked 600 / spendable 640  - the doc's worked
--              example: 641 refused at available 640, 640.00 succeeds
--   creator_f  ledger 2000 / locked 0                     - no clipping history:
--              the payse/amount boundary is pre-Phase-9 byte-identical
--   creator_g  ledger 500  / locked 600 / spendable 0     - locked exceeds the
--              ledger: the floor clamps at 0.00, never negative
--   creator_h  ledger 700  / locked 600 / spendable 100   - a stop unlocks the
--              previously refused amount
--   creator_i  suspended creator, for the authorization group
--
-- Parity group: for every seeded state the reservation's refusal payload
-- {available, locked_clips} agrees with creator_spendable_balance().available
-- and creator_locked_clips_balance().locked_clips, which in turn equals
-- greatest(current_ledger_balance() - locked, 0). The in-advisory-lock refusal
-- branch of the RPC is only reachable under a concurrent approval, which one
-- transaction cannot fake, so the reachable pre-lock branch is the one parity
-- asserts; the two branches are structurally identical (same expressions, same
-- jsonb_build_object), which is a documented migration-deviation.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Phase 9 fixtures.
-- ---------------------------------------------------------------------------
create temp table pg_temp.p9_ids (
  admin_id  uuid,
  creator_e uuid,
  creator_f uuid,
  creator_g uuid,
  creator_h uuid,
  creator_i uuid,  -- suspended: proves the helper guard refuses it
  camp_e    uuid,
  camp_g    uuid,
  camp_h    uuid,
  part_e    uuid,
  part_g    uuid,
  part_h    uuid,
  clip_e    uuid,
  clip_g    uuid,
  clip_h    uuid,
  rew_e     uuid,
  rew_g     uuid,
  rew_h     uuid
) on commit drop;
grant select, insert, update on pg_temp.p9_ids to authenticated, anon;

do $p9_setup$
declare
  v_admin uuid;
  v_e uuid; v_f uuid; v_g uuid; v_h uuid; v_i uuid;
  v_ce uuid; v_cg uuid; v_ch uuid;
  v_pe uuid; v_pg uuid; v_ph uuid;
  v_xe uuid; v_xg uuid; v_xh uuid;
  v_re uuid; v_rg uuid; v_rh uuid;
  v_l uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p9: no admin profile exists.';
    insert into pg_temp.p9_ids values
      (null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null);
    return;
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p9-creator-e@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatore9"}'::jsonb,
    now() - interval '6 days', now() - interval '6 days')
  returning id into v_e;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p9-creator-f@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorf9"}'::jsonb,
    now() - interval '5 days', now() - interval '5 days')
  returning id into v_f;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p9-creator-g@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorg9"}'::jsonb,
    now() - interval '4 days', now() - interval '4 days')
  returning id into v_g;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p9-creator-h@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatorh9"}'::jsonb,
    now() - interval '3 days', now() - interval '3 days')
  returning id into v_h;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p9-creator-i@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreatori9"}'::jsonb,
    now() - interval '2 days', now() - interval '2 days')
  returning id into v_i;

  update public.profiles set name = 'Clip P9 Creator E' where id = v_e;
  update public.profiles set name = 'Clip P9 Creator F' where id = v_f;
  update public.profiles set name = 'Clip P9 Creator G' where id = v_g;
  update public.profiles set name = 'Clip P9 Creator H' where id = v_h;
  update public.profiles set name = 'Clip P9 Creator I' where id = v_i;
  update public.profiles set is_suspended = true where id = v_i;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 9 Earn Campaign', 'Phase 9 locked-money fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p9-earn',
    array['instagram','youtube'], 10000.00, 50.0000, v_admin)
  returning id into v_ce;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 9 Over-Lock Campaign', 'Phase 9 locked-money fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p9-over',
    array['instagram'], 10000.00, 50.0000, v_admin)
  returning id into v_cg;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 9 Stop Campaign', 'Phase 9 locked-money fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p9-stop',
    array['youtube','tiktok'], 10000.00, 50.0000, v_admin)
  returning id into v_ch;

  update public.clip_campaigns set status = 'published', published_at = now()
   where id in (v_ce, v_cg, v_ch);

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_ce, v_e, '900001') returning id into v_pe;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_cg, v_g, '900002') returning id into v_pg;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_ch, v_h, '900003') returning id into v_ph;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_ce, v_pe, v_e, '900001', 'instagram',
    'https://instagram.com/reel/P9EARN1', 'approved', 12000, v_admin, now())
  returning id into v_xe;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_cg, v_pg, v_g, '900002', 'instagram',
    'https://instagram.com/reel/P9OVER1', 'approved', 12000, v_admin, now())
  returning id into v_xg;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at)
  values (v_ch, v_ph, v_h, '900003', 'youtube',
    'https://youtube.com/shorts/P9STOP1', 'approved', 12000, v_admin, now())
  returning id into v_xh;

  -- Reward + backing ledger row for each approved clip, plus the adjustment
  -- that shapes the ledger without touching the lock:
  --   E: +600 clip (0->600) then +640 adjustment -> ledger 1240, locked 600
  --   G: +600 clip (0->600) then -100 adjustment -> ledger 500,  locked 600
  --   H: +600 clip (0->600) then +100 adjustment -> ledger 700,  locked 600
  --   F: +2000 adjustment -> ledger 2000, locked 0 (no clipping history)
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_e, 'clip_reward', 600.00, 'clip_reward', gen_random_uuid(), 0, 600.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_ce, v_pe, v_xe, v_e, v_l, 12000, 50.0000, 600.00,
    'Phase 9 Earn Campaign', 'instagram', v_admin, 'locked') returning id into v_re;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_g, 'clip_reward', 600.00, 'clip_reward', gen_random_uuid(), 0, 600.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_cg, v_pg, v_xg, v_g, v_l, 12000, 50.0000, 600.00,
    'Phase 9 Over-Lock Campaign', 'instagram', v_admin, 'locked') returning id into v_rg;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_h, 'clip_reward', 600.00, 'clip_reward', gen_random_uuid(), 0, 600.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_ch, v_ph, v_xh, v_h, v_l, 12000, 50.0000, 600.00,
    'Phase 9 Stop Campaign', 'youtube', v_admin, 'locked') returning id into v_rh;

  -- Adjustments that shape the ledger without touching the lock term:
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_e, 'adjustment', 640.00, 'adjustment', gen_random_uuid(), 600.00, 1240.00);
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_g, 'adjustment', -100.00, 'adjustment', gen_random_uuid(), 600.00, 500.00);
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_h, 'adjustment', 100.00, 'adjustment', gen_random_uuid(), 600.00, 700.00);
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_f, 'adjustment', 2000.00, 'adjustment', gen_random_uuid(), 0, 2000.00);
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_i, 'adjustment', 50.00, 'adjustment', gen_random_uuid(), 0, 50.00);

  insert into pg_temp.p9_ids values
    (v_admin, v_e, v_f, v_g, v_h, v_i, v_ce, v_cg, v_ch,
     v_pe, v_pg, v_ph, v_xe, v_xg, v_xh, v_re, v_rg, v_rh);
end $p9_setup$;

-- ---------------------------------------------------------------------------
-- Parity: for every seeded state the refusal payload reproduces the helpers,
-- and the helper figures reproduce the ledger-to-lock subtraction.
-- ---------------------------------------------------------------------------
do $p9_parity$
declare
  rec record;
  v_ledger numeric(12,2);
  v_locked numeric(12,2);
  v_spend  numeric(12,2);
  v_r      jsonb;
  v_amount numeric(12,2);
begin
  for rec in
    select creator_e as cid from pg_temp.p9_ids
    union all select creator_f from pg_temp.p9_ids
    union all select creator_g from pg_temp.p9_ids
    union all select creator_h from pg_temp.p9_ids
  loop
    if rec.cid is null then continue; end if;
    perform pg_temp.impersonate(rec.cid);
    perform set_config('request.jwt.claim.role', 'authenticated', true);

    v_ledger := public.current_ledger_balance();
    v_locked := (public.creator_locked_clips_balance() ->> 'locked_clips')::numeric;
    v_spend  := (public.creator_spendable_balance() ->> 'available')::numeric;

    perform pg_temp.ok(format('clipping p9 parity (%s): spendable = greatest(ledger - locked, 0)', rec.cid),
      v_spend = greatest(round(v_ledger - v_locked, 2), 0),
      format('ledger=%s locked=%s spendable=%s', v_ledger, v_locked, v_spend));

    -- A whole-rupee probe one rupee past spendable (floor 100 for the zero
    -- states): refused with exactly the payload the client renders, and a
    -- refused reservation writes no rows.
    v_amount := floor(v_spend) + 1;
    if v_amount < 100 then v_amount := 100; end if;
    v_r := public.create_withdrawal_reservation(rec.cid, v_amount, 'p9-parity-' || rec.cid::text);
    perform pg_temp.ok(format('clipping p9 parity (%s): the refusal payload matches the helpers', rec.cid),
      (v_r ->> 'error') = 'insufficient_balance'
      and (v_r ->> 'available')::numeric = v_spend
      and (v_r ->> 'locked_clips')::numeric = v_locked,
      v_r::text);
  end loop;
end $p9_parity$;

-- ---------------------------------------------------------------------------
-- The worked example (creator_e): 641 refused at available 640, the paisa over
-- the whole-rupee line is still whole_rupee, exactly 640.00 succeeds with the
-- ledger-chain totals, and once the strong balance has been spent every later
-- request is refused at available 0.00 - never a negative figure.
-- ---------------------------------------------------------------------------
do $p9_main$
declare
  v_e uuid;
  v_ledger_before bigint; v_ledger_after bigint;
  v_wd_before bigint; v_wd_after bigint;
  v_r jsonb;
begin
  select creator_e into v_e from pg_temp.p9_ids;
  if v_e is null then raise notice 'SKIP p9 main: fixtures unavailable.'; return; end if;

  perform pg_temp.impersonate(v_e);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select count(*) into v_ledger_before from public.ledger_entries where creator_id = v_e;
  select count(*) into v_wd_before from public.withdrawals where creator_id = v_e;

  v_r := public.create_withdrawal_reservation(v_e, 641, 'p9-e-641');
  perform pg_temp.ok('clipping p9: a request one rupee past the spendable floor is refused at available 640',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'insufficient_balance'
    and (v_r ->> 'available')::numeric = 640.00
    and (v_r ->> 'locked_clips')::numeric = 600.00,
    v_r::text);

  v_r := public.create_withdrawal_reservation(v_e, 640.01, 'p9-e-paise');
  perform pg_temp.ok('clipping p9: the whole-rupee guard still fires before the balance check',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'whole_rupee', v_r::text);

  v_r := public.create_withdrawal_reservation(v_e, 640, 'p9-e-640');
  perform pg_temp.ok('clipping p9: exactly the spendable figure succeeds with ledger-chain totals',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'withdrawal_id') is not null
    and (v_r ->> 'balance_before')::numeric = 1240.00
    and (v_r ->> 'balance_after')::numeric = 600.00,
    v_r::text);

  select count(*) into v_ledger_after from public.ledger_entries where creator_id = v_e;
  select count(*) into v_wd_after from public.withdrawals where creator_id = v_e;
  perform pg_temp.ok('clipping p9: only the single successful request wrote its two rows',
    v_ledger_after = v_ledger_before + 1 and v_wd_after = v_wd_before + 1,
    format('ledger %s->%s withdrawals %s->%s', v_ledger_before, v_ledger_after, v_wd_before, v_wd_after));

  v_r := public.create_withdrawal_reservation(v_e, 100, 'p9-e-empty');
  perform pg_temp.ok('clipping p9: after the withdrawal the creator has nothing spendable to take',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'insufficient_balance'
    and (v_r ->> 'available')::numeric = 0.00
    and (v_r ->> 'locked_clips')::numeric = 600.00,
    v_r::text);
end $p9_main$;

-- ---------------------------------------------------------------------------
-- Non-regression (creator_f, no clipping history): the pre-Phase-9 boundary is
-- byte-identical - a paisa over the whole-rupee line is whole_rupee, one rupee
-- over the balance is insufficient at that balance (now with locked_clips 0),
-- and the full ledger figure still succeeds.
-- ---------------------------------------------------------------------------
do $p9_plain$
declare
  v_f uuid;
  v_ledger_before bigint; v_ledger_after bigint;
  v_r jsonb;
begin
  select creator_f into v_f from pg_temp.p9_ids;
  if v_f is null then raise notice 'SKIP p9 plain: fixtures unavailable.'; return; end if;

  perform pg_temp.impersonate(v_f);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select count(*) into v_ledger_before from public.ledger_entries where creator_id = v_f;

  v_r := public.create_withdrawal_reservation(v_f, 2001, 'p9-f-2001');
  perform pg_temp.ok('clipping p9: a no-history creator keeps the pre-Phase-9 refusal boundary',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'insufficient_balance'
    and (v_r ->> 'available')::numeric = 2000.00
    and (v_r ->> 'locked_clips')::numeric = 0.00,
    v_r::text);

  v_r := public.create_withdrawal_reservation(v_f, 2000.01, 'p9-f-paise');
  perform pg_temp.ok('clipping p9: a paisa over the whole-rupee line is still whole_rupee',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'whole_rupee', v_r::text);

  v_r := public.create_withdrawal_reservation(v_f, 2000, 'p9-f-2000');
  perform pg_temp.ok('clipping p9: the no-history creator withdraws the full ledger',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'balance_before')::numeric = 2000.00
    and (v_r ->> 'balance_after')::numeric = 0.00,
    v_r::text);

  select count(*) into v_ledger_after from public.ledger_entries where creator_id = v_f;
  perform pg_temp.ok('clipping p9: the no-history refusals wrote nothing, the success wrote one row',
    v_ledger_before = 1 and v_ledger_after = 2,
    format('ledger %s->%s', v_ledger_before, v_ledger_after));
end $p9_plain$;

-- ---------------------------------------------------------------------------
-- Locked-over-ledger (creator_g): the floor clamps at 0.00 and a request is
-- refused with available 0.00 - the client renders "no funds available"; the
-- subtraction is never offered as a negative. Already asserted generically by
-- the parity group (probe 100 -> refused at available 0 / locked 600).
-- ---------------------------------------------------------------------------
do $p9_overlock$
declare
  v_g uuid;
  v_locked numeric(12,2);
  v_spend numeric(12,2);
  v_ledger numeric(12,2);
  v_r jsonb;
begin
  select creator_g into v_g from pg_temp.p9_ids;
  if v_g is null then raise notice 'SKIP p9 overlock: fixtures unavailable.'; return; end if;

  perform pg_temp.impersonate(v_g);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_ledger := public.current_ledger_balance();
  v_locked := (public.creator_locked_clips_balance() ->> 'locked_clips')::numeric;
  v_spend  := (public.creator_spendable_balance() ->> 'available')::numeric;
  perform pg_temp.ok('clipping p9: locked money exceeding the ledger yields a 0.00 floor, never negative',
    v_ledger = 500.00 and v_locked = 600.00 and v_spend = 0.00,
    format('ledger=%s locked=%s spendable=%s', v_ledger, v_locked, v_spend));

  v_r := public.create_withdrawal_reservation(v_g, 100, 'p9-g-100');
  perform pg_temp.ok('clipping p9: the over-locked creator is refused at available 0.00',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'insufficient_balance'
    and (v_r ->> 'available')::numeric = 0.00
    and (v_r ->> 'locked_clips')::numeric = 600.00,
    v_r::text);
end $p9_overlock$;

-- ---------------------------------------------------------------------------
-- Unlock flow (creator_h): the amount blocked by the lock is refused, a self-
-- serve stop frees the money (spendable 100 -> 700), and the SAME request then
-- succeeds. Phase 8 already proved the stop writes zero ledger rows.
-- ---------------------------------------------------------------------------
do $p9_unlock$
declare
  v_h uuid; v_part uuid; v_rew uuid;
  v_r jsonb;
begin
  select creator_h, part_h, rew_h into v_h, v_part, v_rew from pg_temp.p9_ids;
  if v_h is null then raise notice 'SKIP p9 unlock: fixtures unavailable.'; return; end if;

  perform pg_temp.impersonate(v_h);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  v_r := public.create_withdrawal_reservation(v_h, 500, 'p9-h-500-before');
  perform pg_temp.ok('clipping p9: a previously-blocked amount is refused while the money is locked',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'insufficient_balance'
    and (v_r ->> 'available')::numeric = 100.00
    and (v_r ->> 'locked_clips')::numeric = 600.00,
    v_r::text);

  v_r := public.clip_stop_campaign(v_part, 'unlock for withdrawal');
  perform pg_temp.ok('clipping p9: the stop unlocks the money and reports the higher spendable',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unlocked_count')::int = 1
    and (v_r ->> 'unlocked_amount')::numeric = 600.00
    and (v_r ->> 'spendable_balance')::numeric = 700.00,
    v_r::text);
  perform pg_temp.ok('clipping p9: the reward row unlocks with creator_stopped',
    (select status = 'unlocked' and unlock_reason = 'creator_stopped' from public.clip_rewards
      where id = v_rew));

  v_r := public.create_withdrawal_reservation(v_h, 500, 'p9-h-500-after');
  perform pg_temp.ok('clipping p9: the same request now succeeds once the lock is gone',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'balance_before')::numeric = 700.00
    and (v_r ->> 'balance_after')::numeric = 200.00,
    v_r::text);
end $p9_unlock$;

-- ---------------------------------------------------------------------------
-- Authorization: no identity parameter (feature 14 / phase 11 section 16),
-- suspended and null-identity refusals, and the helper reports exactly the
-- caller's own rows (locked_earnings is the count, locked_clips the sum).
-- ---------------------------------------------------------------------------
do $p9_auth$
declare
  v_e uuid; v_i uuid;
  v_locked numeric(12,2);
  v_r jsonb;
begin
  select creator_e, creator_i into v_e, v_i from pg_temp.p9_ids;
  if v_e is null then raise notice 'SKIP p9 auth: fixtures unavailable.'; return; end if;

  begin
    perform public.creator_locked_clips_balance(gen_random_uuid());
    perform pg_temp.ok('clipping p9 auth: no uuid-argument overload of the helper exists',
      false, 'the call resolved');
  exception when undefined_function then
    perform pg_temp.ok('clipping p9 auth: no uuid-argument overload of the helper exists', true);
  end;

  perform pg_temp.impersonate(v_i);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    perform public.creator_locked_clips_balance();
    perform pg_temp.ok('clipping p9 auth: a suspended creator is refused', false, 'the call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p9 auth: a suspended creator is refused', true);
  end;

  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.creator_locked_clips_balance();
    perform pg_temp.ok('clipping p9 auth: a null-identity call is refused', false, 'the call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p9 auth: a null-identity call is refused', true);
  end;

  perform pg_temp.impersonate(v_e);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.creator_locked_clips_balance();
  select coalesce(sum(r.reward_amount), 0)::numeric(12,2) into v_locked
    from public.clip_rewards r
   where r.creator_id = v_e and r.status = 'locked';
  perform pg_temp.ok('clipping p9 auth: the helper reports only the caller''s own locked money',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'creator_id')::uuid = v_e
    and (v_r ->> 'locked_clips')::numeric = v_locked
    and (v_r ->> 'locked_earnings')::bigint = 1,
    v_r::text);
end $p9_auth$;

-- ---------------------------------------------------------------------------
-- Privilege floor: R9 stays closed (authenticated has no EXECUTE on the
-- reservation function), the helper IS granted to authenticated, and anon
-- holds neither.
-- ---------------------------------------------------------------------------
set role authenticated;
do $p9_dml$
declare
  v_e uuid;
  v_r jsonb;
begin
  select creator_e into v_e from pg_temp.p9_ids;
  if v_e is null then return; end if;

  perform pg_temp.impersonate(v_e);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.create_withdrawal_reservation(v_e, 100, 'p9-rtdeny');
    perform pg_temp.ok('clipping p9 auth: authenticated cannot call create_withdrawal_reservation',
      false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p9 auth: authenticated cannot call create_withdrawal_reservation', true);
  end;

  v_r := public.creator_locked_clips_balance();
  perform pg_temp.ok('clipping p9 auth: authenticated can read its own locked money through the helper',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'creator_id')::uuid = v_e, v_r::text);
end $p9_dml$;
reset role;

set role anon;
do $p9_anon$
declare
  v_e uuid;
begin
  select creator_e into v_e from pg_temp.p9_ids;
  if v_e is null then return; end if;

  begin
    perform public.creator_locked_clips_balance();
    perform pg_temp.ok('clipping p9 auth: anon holds no EXECUTE on the helper', false, 'the call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p9 auth: anon holds no EXECUTE on the helper', true);
  end;

  begin
    perform public.create_withdrawal_reservation(v_e, 100, 'p9-anon-denied');
    perform pg_temp.ok('clipping p9 auth: anon holds no EXECUTE on the reservation function',
      false, 'the call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p9 auth: anon holds no EXECUTE on the reservation function', true);
  end;
end $p9_anon$;
reset role;

-- ===========================================================================
-- T36: VIEWS RECALC -- admin_clip_set_views re-prices an approved clip's
--      locked reward, posts the delta as one adjustment ledger row, and
--      refreshes the derived budget. Self-contained fixtures (own campaign,
--      participation, approved + pending clips), same impersonation + PIN
--      pattern as the Phase 8 groups.
-- ===========================================================================
do $p36_setup$
declare
  v_admin uuid;
  v_pin   text;
  v_a uuid;
  v_camp uuid; v_camp_small uuid;
  v_part uuid; v_part_small uuid;
  v_clip uuid; v_clip_pending uuid; v_clip_small uuid;
  v_l uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p36: no admin profile exists.';
    return;
  end if;

  select pin_token into v_pin from pg_temp.p3_ids where pin_token is not null limit 1;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  if v_pin is null or public.admin_token_valid(v_pin) is not true then
    v_pin := public.admin_verify_access('604913') ->> 'token';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p36-creator@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator36"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_a;
  update public.profiles set name = 'Clip P36 Creator' where id = v_a;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 36 Recalc Campaign', 'Views-recalc fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p36',
    array['instagram'], 10000.00, 50.0000, v_admin)
  returning id into v_camp;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 36 Small Campaign', 'Budget-gate fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p36-small',
    array['instagram'], 600.00, 50.0000, v_admin)
  returning id into v_camp_small;

  update public.clip_campaigns set status = 'published', published_at = now()
   where id in (v_camp, v_camp_small);

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_camp, v_a, '910001') returning id into v_part;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_camp_small, v_a, '920001') returning id into v_part_small;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_camp, v_part, v_a, '910001', 'instagram',
    'https://instagram.com/reel/P36A1', 'approved', 10000, 'passed', v_admin, now())
  returning id into v_clip;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, checklist_outcome)
  values (v_camp, v_part, v_a, '910001', 'instagram',
    'https://instagram.com/reel/P36PEND1', 'passed')
  returning id into v_clip_pending;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_camp_small, v_part_small, v_a, '920001', 'instagram',
    'https://instagram.com/reel/P36S1', 'approved', 10000, 'passed', v_admin, now())
  returning id into v_clip_small;

  -- Reward + backing ledger row for each approved clip (as approve would have).
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 0, 500.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_camp, v_part, v_clip, v_a, v_l, 10000, 50.0000, 500.00,
    'Phase 36 Recalc Campaign', 'instagram', v_admin, 'locked');

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 500.00, 1000.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_camp_small, v_part_small, v_clip_small, v_a, v_l, 10000, 50.0000, 500.00,
    'Phase 36 Small Campaign', 'instagram', v_admin, 'locked');

  create temp table pg_temp.p36_ids (
    admin_id uuid, creator_a uuid, camp uuid, camp_small uuid,
    part uuid, clip uuid, clip_pending uuid, clip_small uuid, pin_token text
  ) on commit drop;
  grant select, insert, update on pg_temp.p36_ids to authenticated, anon;
  insert into pg_temp.p36_ids values
    (v_admin, v_a, v_camp, v_camp_small, v_part, v_clip, v_clip_pending, v_clip_small, v_pin);
end $p36_setup$;

set role authenticated;
do $p36_recalc$
declare
  v_admin uuid; v_a uuid; v_camp uuid; v_camp_small uuid;
  v_part uuid; v_clip uuid; v_clip_pending uuid; v_clip_small uuid; v_pin text;
  v_r jsonb;
  v_ledger_before bigint; v_ledger_after bigint;
  v_trail_before bigint; v_trail_after bigint;
  v_audit_before bigint; v_audit_after bigint;
begin
  select admin_id, creator_a, camp, camp_small, part, clip, clip_pending, clip_small, pin_token
    into v_admin, v_a, v_camp, v_camp_small, v_part, v_clip, v_clip_pending, v_clip_small, v_pin
    from pg_temp.p36_ids;
  if v_admin is null or v_pin is null then
    raise notice 'SKIP p36 recalc: fixtures unavailable.'; return;
  end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- (1) Upward recalc: 10,000 -> 12,000 views re-prices ₹500.00 -> ₹600.00.
  v_r := public.admin_clip_set_views(v_clip, 12000, 'Rechecked insights, reach tab.', v_pin);
  perform pg_temp.ok('clipping p36 recalc: an upward edit recalculates the locked reward',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'changed')::boolean is true
    and (v_r ->> 'reward_recalculated')::boolean is true
    and (v_r ->> 'previous_reward_amount')::numeric = 500.00
    and (v_r ->> 'reward_amount')::numeric = 600.00
    and (v_r ->> 'reward_delta')::numeric = 100.00
    and (v_r ->> 'locked')::boolean is true
    and (v_r ->> 'ledger_delta_id') is not null, v_r::text);

  perform pg_temp.ok('clipping p36 recalc: the clip and the reward hold the new figure',
    (select valid_views = 12000 from public.clips where id = v_clip)
    and (select valid_views = 12000 and reward_amount = 600.00 and status = 'locked'
         from public.clip_rewards where clip_id = v_clip));

  perform pg_temp.ok('clipping p36 recalc: one adjustment ledger row chains the +₹100.00 delta',
    (select amount = 100.00 and type = 'adjustment'
            and creator_id = v_a and reference_type = 'clip_reward'
            and balance_before = 1000.00 and balance_after = 1100.00
     from public.ledger_entries where id = (v_r ->> 'ledger_delta_id')::uuid),
    coalesce(v_r ->> 'ledger_delta_id', 'no delta id'));

  perform pg_temp.ok('clipping p36 recalc: the derived budget follows the reward',
    (select budget_committed = 600.00 and reward_totals = 600.00 and views_total = 12000
     from public.clip_campaigns where id = v_camp));

  perform pg_temp.ok('clipping p36 recalc: a set_views trail row records before and after',
    exists (select 1 from public.clip_reviews
            where clip_id = v_clip and action = 'set_views'
              and valid_views_before = 10000 and valid_views_after = 12000));

  perform pg_temp.ok('clipping p36 recalc: the audit row carries the money movement',
    exists (select 1 from public.admin_audit_log
            where action = 'admin.clip.set_views' and entity_id = v_clip
              and (details ->> 'reward_recalculated')::boolean is true
              and (details ->> 'reward_amount')::numeric = 600.00
              and (details ->> 'reward_delta')::numeric = 100.00));

  -- (2) Downward recalc: 12,000 -> 5,000 views re-prices ₹600.00 -> ₹250.00
  -- with a negative adjustment delta.
  v_r := public.admin_clip_set_views(v_clip, 5000, 'Corrected: wrong post checked.', v_pin);
  perform pg_temp.ok('clipping p36 recalc: a downward edit recalculates with a negative delta',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'reward_recalculated')::boolean is true
    and (v_r ->> 'previous_reward_amount')::numeric = 600.00
    and (v_r ->> 'reward_amount')::numeric = 250.00
    and (v_r ->> 'reward_delta')::numeric = -350.00, v_r::text);

  perform pg_temp.ok('clipping p36 recalc: the negative delta chains the ledger down',
    (select amount = -350.00 and type = 'adjustment'
            and balance_before = 1100.00 and balance_after = 750.00
     from public.ledger_entries where id = (v_r ->> 'ledger_delta_id')::uuid)
    and (select reward_amount = 250.00 and valid_views = 5000
         from public.clip_rewards where clip_id = v_clip)
    and (select budget_committed = 250.00 from public.clip_campaigns where id = v_camp));

  -- (3) Same figure: changed:false writes no money.
  select count(*) into v_ledger_before from public.ledger_entries;
  v_r := public.admin_clip_set_views(v_clip, 5000, 'Same screen, same figure.', v_pin);
  select count(*) into v_ledger_after from public.ledger_entries;
  perform pg_temp.ok('clipping p36 recalc: re-entering the figure recalculates nothing',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'changed')::boolean is false
    and (v_r ->> 'reward_recalculated')::boolean is false
    and v_ledger_after = v_ledger_before, v_r::text);

  -- (4) Pending clips behave as before: no reward, no recalculation fields.
  v_r := public.admin_clip_set_views(v_clip_pending, 3000, 'Insights screen, reach tab.', v_pin);
  perform pg_temp.ok('clipping p36 recalc: a pending edit records views without money',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'changed')::boolean is true
    and (v_r ->> 'reward_recalculated')::boolean is false
    and (v_r ->> 'reward_amount') is null
    and not exists (select 1 from public.clip_rewards where clip_id = v_clip_pending), v_r::text);

  -- (5) Budget gate: ₹700.00 wanted against the ₹600.00 left refuses everything.
  -- (The small campaign holds one ₹500.00 reward against a ₹600.00 budget;
  -- repricing to 14,000 views wants ₹700.00, which does not fit.)
  select count(*) into v_ledger_before from public.ledger_entries;
  select count(*) into v_trail_before from public.clip_reviews where clip_id = v_clip_small;
  select count(*) into v_audit_before from public.admin_audit_log where entity_id = v_clip_small;
  v_r := public.admin_clip_set_views(v_clip_small, 14000, 'Insights screen, reach tab.', v_pin);
  select count(*) into v_ledger_after from public.ledger_entries;
  select count(*) into v_trail_after from public.clip_reviews where clip_id = v_clip_small;
  select count(*) into v_audit_after from public.admin_audit_log where entity_id = v_clip_small;
  perform pg_temp.ok('clipping p36 recalc: a positive delta that exceeds the budget is refused',
    (v_r ->> 'ok')::boolean is false
    and (v_r ->> 'error') = 'budget_exceeded'
    and (v_r ->> 'amount')::numeric = 700.00, v_r::text);
  perform pg_temp.ok('clipping p36 recalc: the refused edit writes nothing anywhere',
    (select valid_views = 10000 from public.clips where id = v_clip_small)
    and (select reward_amount = 500.00 from public.clip_rewards where clip_id = v_clip_small)
    and v_ledger_after = v_ledger_before
    and v_trail_after = v_trail_before
    and v_audit_after = v_audit_before);

  -- (6) Post-stop recalc: the stopped creator's reward is unlocked, and later
  -- view growth still recalculates into spendable money.
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(v_part, 'done clipping');
  perform pg_temp.ok('clipping p36 recalc: the creator stops and unlocks ₹250.00',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unlocked_amount')::numeric = 250.00, v_r::text);

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_clip_set_views(v_clip, 14000, 'Viral since the stop, reach tab.', v_pin);
  perform pg_temp.ok('clipping p36 recalc: views still recalculate after the stop',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'reward_recalculated')::boolean is true
    and (v_r ->> 'reward_amount')::numeric = 700.00
    and (v_r ->> 'reward_delta')::numeric = 450.00
    and (v_r ->> 'locked')::boolean is false, v_r::text);
  perform pg_temp.ok('clipping p36 recalc: the unlocked reward row and ledger follow',
    (select reward_amount = 700.00 and valid_views = 14000 and status = 'unlocked'
     from public.clip_rewards where clip_id = v_clip)
    and (select amount = 450.00 and type = 'adjustment'
         from public.ledger_entries where id = (v_r ->> 'ledger_delta_id')::uuid)
    and (select budget_committed = 700.00 from public.clip_campaigns where id = v_camp));
  v_r := public.creator_spendable_balance(v_a);
  perform pg_temp.ok('clipping p36 recalc: the post-stop growth is spendable',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'available')::numeric = 700.00, v_r::text);
end $p36_recalc$;
reset role;

-- ===========================================================================
-- PHASE 12: AUTHORIZATION SWEEP, MONEY INVARIANTS, RECONCILIATION FINDINGS,
--           PUBLICATION HYGIENE, PERFORMANCE
-- ===========================================================================
-- The terminal gate (docs/clippingphase.md §14). Every earlier group proved
-- its own phase; this block proves the whole feature at once:
--   S1 static gates — all 30 clip RPC signatures resolve, every clip function
--      is SECURITY DEFINER with search_path=public, anon executes none,
--      authenticated executes all, and authenticated holds no DML on the 5
--      tables (the Phase 1 revoke discipline, re-asserted after 11 phases).
--   S2 creator reads  — browse/my_campaigns/my_clips/history/summary/locked/
--      spendable/balance across anon, owner, other creator, suspended, admin.
--   S3 creator writes — join/submit/stop across anon, owner, other creator,
--      suspended, admin. Writer controls use inert ids (random uuids, duplicate
--      URLs, invalid enums) so the sweep proves the guard without side effects.
--   S4 admin non-PIN reads/writes — the five PIN-less admin RPCs across anon,
--      creator, admin.
--   S5 admin PIN-gated writes — all fourteen PIN functions across creator
--      (42501), admin-without-PIN (not_authorized) and admin-with-PIN on an
--      inert id (the business code, proving the gate passed with no write).
--      The conditional update gate is proved both ways on a live row.
--   S6 money invariants — identities 1-3 plus the no-ledger-row-at-unlock
--      proof on a populated fixture campaign.
--   S7 reconciliation — the five clip kinds fire on seeded anomalies, stay
--      silent on healthy data, and pass the kind filter allow-list.
--   S8 publication — all five tables in supabase_realtime.
--   S9 performance — 500-clip campaign: the five key RPCs under 2000 ms with
--      recorded plans proving index usage, and the five covering indexes exist.
--
-- Conventions: fixtures are seeded once as postgres in $p12_setup$ (never
-- reusing cross-group temp tables, so this block is self-contained); every
-- behavioral probe runs under `set role authenticated` (or anon) with the
-- established impersonate + role-claim pattern; the whole file still ends in
-- ROLLBACK, so nothing persists.
-- ===========================================================================

create temp table pg_temp.p12_ids (
  admin_id uuid,
  creator_a uuid,
  creator_b uuid,
  creator_c uuid,
  creator_s uuid,
  camp uuid,
  camp_b uuid,
  part_a uuid,
  part_b uuid,
  clip_pending uuid,
  clip_approved uuid,
  clip_b uuid,
  pin_token text
) on commit drop;
grant select, insert, update on pg_temp.p12_ids to authenticated;

do $p12_setup$
declare
  v_admin uuid;
  v_pin text;
  v_a uuid; v_b uuid; v_c uuid; v_s uuid;
  v_camp uuid; v_camp_b uuid;
  v_part_a uuid; v_part_b uuid;
  v_clip_pending uuid; v_clip_approved uuid; v_clip_b uuid;
  v_l uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids where admin_uuid is not null limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if v_admin is null then
    raise notice 'SKIP p12: no admin profile exists.';
    return;
  end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_pin := public.admin_verify_access('604913') ->> 'token';

  -- Four creators: A (full chain), B (own chain, other owner), C (plain, no
  -- rows — the non-admin authenticated caller), S (suspended).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-creator-a@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator12a"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_a;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-creator-b@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator12b"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_b;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-creator-c@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator12c"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_c;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-creator-s@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"clipcreator12s"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_s;
  update public.profiles set name = 'Clip P12 Creator A' where id = v_a;
  update public.profiles set name = 'Clip P12 Creator B' where id = v_b;
  update public.profiles set name = 'Clip P12 Creator C' where id = v_c;
  update public.profiles set name = 'Clip P12 Creator S', is_suspended = true where id = v_s;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 12 Sweep Campaign', 'Authorization-sweep fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p12',
    array['instagram','youtube','tiktok'], 10000.00, 50.0000, v_admin)
  returning id into v_camp;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 12 Sweep Campaign B', 'Second owner fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p12-b',
    array['instagram'], 5000.00, 50.0000, v_admin)
  returning id into v_camp_b;

  update public.clip_campaigns set status = 'published', published_at = now()
   where id in (v_camp, v_camp_b);

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_camp, v_a, '120001') returning id into v_part_a;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_camp_b, v_b, '120002') returning id into v_part_b;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, checklist_outcome)
  values (v_camp, v_part_a, v_a, '120001', 'instagram',
    'https://instagram.com/reel/P12PENDING1', 'passed')
  returning id into v_clip_pending;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_camp, v_part_a, v_a, '120001', 'instagram',
    'https://instagram.com/reel/P12APPROVED1', 'approved', 12000, 'passed', v_admin, now())
  returning id into v_clip_approved;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, checklist_outcome)
  values (v_camp_b, v_part_b, v_b, '120002', 'instagram',
    'https://instagram.com/reel/P12B1', 'passed')
  returning id into v_clip_b;

  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 600.00, 'clip_reward', gen_random_uuid(), 0, 600.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_camp, v_part_a, v_clip_approved, v_a, v_l, 12000, 50.0000, 600.00,
    'Phase 12 Sweep Campaign', 'instagram', v_admin, 'locked');

  insert into pg_temp.p12_ids values
    (v_admin, v_a, v_b, v_c, v_s, v_camp, v_camp_b, v_part_a, v_part_b,
     v_clip_pending, v_clip_approved, v_clip_b, v_pin);
end $p12_setup$;

-- ---------------------------------------------------------------------------
-- S1: static gates - signatures, SECURITY DEFINER hygiene, grants
-- ---------------------------------------------------------------------------
do $p12_static$
declare
  v_missing text;
  v_bad_secdef text;
  v_anon_exec text;
  v_auth_noexec text;
begin
  -- All 30 clip RPCs (+ the modified reservation function) resolve.
  select string_agg(sig, ', ' order by sig) into v_missing
  from unnest(array[
    'clip_browse_campaigns()',
    'clip_join_campaign(uuid,text)',
    'clip_my_campaigns()',
    'clip_submit_clip(uuid,text,text,text)',
    'clip_my_clips(uuid,text)',
    'clip_clip_history(uuid)',
    'clip_stop_campaign(uuid,text)',
    'creator_clipped_summary(uuid)',
    'creator_clipped_locked_total(uuid)',
    'creator_spendable_balance(uuid)',
    'creator_locked_clips_balance()',
    'admin_clip_list_campaigns(text)',
    'admin_clip_get_campaign(uuid)',
    'admin_clip_create_campaign(jsonb)',
    'admin_clip_update_campaign(uuid,jsonb,text)',
    'admin_clip_publish_campaign(uuid,text)',
    'admin_clip_pause_campaign(uuid,text)',
    'admin_clip_delete_campaign(uuid,text)',
    'admin_clip_rotate_code(uuid,text)',
    'admin_clip_remove_participant(uuid,text,text)',
    'admin_clip_list_clips(uuid,text,text,text,text,text,integer,integer)',
    'admin_clip_get_clip(uuid)',
    'admin_clip_claim_clip(uuid,text,jsonb)',
    'admin_clip_release_clip(uuid,text,jsonb)',
    'admin_clip_defer_clip(uuid,text,text,jsonb)',
    'admin_clip_reject_clip(uuid,text,text,text,jsonb)',
    'admin_clip_set_views(uuid,numeric,text,text)',
    'admin_clip_approve_clip(uuid,text,jsonb,jsonb,boolean)',
    'admin_clip_close_campaign(uuid,text)',
    'admin_clip_campaign_report(uuid)',
    'create_withdrawal_reservation(uuid,numeric,text)']) as sig
  where to_regprocedure('public.' || sig) is null;
  perform pg_temp.ok('clipping p12 static: all 30 clip RPCs + reservation resolve',
    v_missing is null, coalesce('missing: ' || v_missing, 'all 31 resolve'));

  -- Every clip RPC is SECURITY DEFINER with search_path=public: no RPC relies
  -- on the caller's search_path. Scoped to the RPC list by name: the pure
  -- helpers (clip_checklist_*, clip_canonicalize_url) and the trigger guards
  -- are deliberately not definer (they run inside RPC/trigger context).
  select string_agg(proname, ',' order by proname) into v_bad_secdef
  from pg_proc f join pg_namespace ns on ns.oid = f.pronamespace
  where ns.nspname = 'public'
    and f.proname in (
      'clip_browse_campaigns', 'clip_join_campaign', 'clip_my_campaigns',
      'clip_submit_clip', 'clip_my_clips', 'clip_clip_history',
      'clip_stop_campaign', 'creator_clipped_summary',
      'creator_clipped_locked_total', 'creator_spendable_balance',
      'creator_locked_clips_balance', 'admin_clip_list_campaigns',
      'admin_clip_get_campaign', 'admin_clip_create_campaign',
      'admin_clip_update_campaign', 'admin_clip_publish_campaign',
      'admin_clip_pause_campaign', 'admin_clip_delete_campaign',
      'admin_clip_rotate_code', 'admin_clip_remove_participant',
      'admin_clip_list_clips', 'admin_clip_get_clip', 'admin_clip_claim_clip',
      'admin_clip_release_clip', 'admin_clip_defer_clip', 'admin_clip_reject_clip',
      'admin_clip_set_views', 'admin_clip_approve_clip', 'admin_clip_close_campaign',
      'admin_clip_campaign_report')
    and (f.prosecdef is not true
         or coalesce(array_to_string(f.proconfig, ','), '') not like '%search_path=public%');
  perform pg_temp.ok('clipping p12 static: every clip RPC is SECURITY DEFINER + search_path=public',
    v_bad_secdef is null, coalesce('violations: ' || v_bad_secdef, 'all clean'));

  -- anon executes nothing clip-shaped; authenticated executes everything.
  select string_agg(sig, ',' order by sig) into v_anon_exec
  from unnest(array[
    'public.clip_browse_campaigns()', 'public.clip_join_campaign(uuid,text)',
    'public.clip_my_campaigns()', 'public.clip_submit_clip(uuid,text,text,text)',
    'public.clip_my_clips(uuid,text)', 'public.clip_clip_history(uuid)',
    'public.clip_stop_campaign(uuid,text)', 'public.creator_clipped_summary(uuid)',
    'public.creator_clipped_locked_total(uuid)', 'public.creator_spendable_balance(uuid)',
    'public.creator_locked_clips_balance()', 'public.admin_clip_list_campaigns(text)',
    'public.admin_clip_get_campaign(uuid)', 'public.admin_clip_create_campaign(jsonb)',
    'public.admin_clip_update_campaign(uuid,jsonb,text)',
    'public.admin_clip_publish_campaign(uuid,text)', 'public.admin_clip_pause_campaign(uuid,text)',
    'public.admin_clip_delete_campaign(uuid,text)', 'public.admin_clip_rotate_code(uuid,text)',
    'public.admin_clip_remove_participant(uuid,text,text)',
    'public.admin_clip_list_clips(uuid,text,text,text,text,text,integer,integer)',
    'public.admin_clip_get_clip(uuid)', 'public.admin_clip_claim_clip(uuid,text,jsonb)',
    'public.admin_clip_release_clip(uuid,text,jsonb)', 'public.admin_clip_defer_clip(uuid,text,text,jsonb)',
    'public.admin_clip_reject_clip(uuid,text,text,text,jsonb)',
    'public.admin_clip_set_views(uuid,numeric,text,text)',
    'public.admin_clip_approve_clip(uuid,text,jsonb,jsonb,boolean)',
    'public.admin_clip_close_campaign(uuid,text)', 'public.admin_clip_campaign_report(uuid)']) as sig
  where has_function_privilege('anon', sig, 'execute');
  perform pg_temp.ok('clipping p12 static: anon holds EXECUTE on no clip RPC',
    v_anon_exec is null, coalesce('leaked: ' || v_anon_exec, 'none leak'));

  select string_agg(sig, ',' order by sig) into v_auth_noexec
  from unnest(array[
    'public.clip_browse_campaigns()', 'public.clip_join_campaign(uuid,text)',
    'public.clip_my_campaigns()', 'public.clip_submit_clip(uuid,text,text,text)',
    'public.clip_my_clips(uuid,text)', 'public.clip_clip_history(uuid)',
    'public.clip_stop_campaign(uuid,text)', 'public.creator_clipped_summary(uuid)',
    'public.creator_clipped_locked_total(uuid)', 'public.creator_spendable_balance(uuid)',
    'public.creator_locked_clips_balance()', 'public.admin_clip_list_campaigns(text)',
    'public.admin_clip_get_campaign(uuid)', 'public.admin_clip_create_campaign(jsonb)',
    'public.admin_clip_update_campaign(uuid,jsonb,text)',
    'public.admin_clip_publish_campaign(uuid,text)', 'public.admin_clip_pause_campaign(uuid,text)',
    'public.admin_clip_delete_campaign(uuid,text)', 'public.admin_clip_rotate_code(uuid,text)',
    'public.admin_clip_remove_participant(uuid,text,text)',
    'public.admin_clip_list_clips(uuid,text,text,text,text,text,integer,integer)',
    'public.admin_clip_get_clip(uuid)', 'public.admin_clip_claim_clip(uuid,text,jsonb)',
    'public.admin_clip_release_clip(uuid,text,jsonb)', 'public.admin_clip_defer_clip(uuid,text,text,jsonb)',
    'public.admin_clip_reject_clip(uuid,text,text,text,jsonb)',
    'public.admin_clip_set_views(uuid,numeric,text,text)',
    'public.admin_clip_approve_clip(uuid,text,jsonb,jsonb,boolean)',
    'public.admin_clip_close_campaign(uuid,text)', 'public.admin_clip_campaign_report(uuid)']) as sig
  where not has_function_privilege('authenticated', sig, 'execute');
  perform pg_temp.ok('clipping p12 static: authenticated may execute all 30 clip RPCs',
    v_auth_noexec is null, coalesce('denied: ' || v_auth_noexec, 'all granted'));

  -- The reservation function stays closed (edge-function path only), exactly
  -- as Phase 9 left it: even authenticated cannot call it directly.
  perform pg_temp.ok('clipping p12 static: authenticated holds no EXECUTE on create_withdrawal_reservation',
    not has_function_privilege('authenticated', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));

  -- The Phase 1 revoke discipline holds after 11 phases: select-only for
  -- authenticated on all five tables, nothing at all for anon.
  perform pg_temp.ok('clipping p12 static: authenticated has no direct DML on any clipping table',
    not has_table_privilege('authenticated', 'public.clip_campaigns', 'insert, update, delete')
    and not has_table_privilege('authenticated', 'public.clip_campaign_participants', 'insert, update, delete')
    and not has_table_privilege('authenticated', 'public.clips', 'insert, update, delete')
    and not has_table_privilege('authenticated', 'public.clip_reviews', 'insert, update, delete')
    and not has_table_privilege('authenticated', 'public.clip_rewards', 'insert, update, delete')
    and not has_table_privilege('anon', 'public.clip_campaigns', 'select')
    and not has_table_privilege('anon', 'public.clip_campaign_participants', 'select')
    and not has_table_privilege('anon', 'public.clips', 'select')
    and not has_table_privilege('anon', 'public.clip_reviews', 'select')
    and not has_table_privilege('anon', 'public.clip_rewards', 'select'));
end $p12_static$;

-- ---------------------------------------------------------------------------
-- S1b: anon is refused on every clip RPC (no EXECUTE grant, no rows)
-- ---------------------------------------------------------------------------
set role anon;
do $p12_anon$
declare
  v_rid uuid := gen_random_uuid();
begin
  begin perform public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p12 anon: browse refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: browse refused', true); end;
  begin perform public.clip_join_campaign(v_rid);
    perform pg_temp.ok('clipping p12 anon: join refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: join refused', true); end;
  begin perform public.clip_my_campaigns();
    perform pg_temp.ok('clipping p12 anon: my_campaigns refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: my_campaigns refused', true); end;
  begin perform public.clip_submit_clip(v_rid, 'instagram', 'https://instagram.com/reel/P12ANON1');
    perform pg_temp.ok('clipping p12 anon: submit refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: submit refused', true); end;
  begin perform public.clip_my_clips();
    perform pg_temp.ok('clipping p12 anon: my_clips refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: my_clips refused', true); end;
  begin perform public.clip_clip_history(v_rid);
    perform pg_temp.ok('clipping p12 anon: history refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: history refused', true); end;
  begin perform public.clip_stop_campaign(v_rid);
    perform pg_temp.ok('clipping p12 anon: stop refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: stop refused', true); end;
  begin perform public.creator_clipped_summary();
    perform pg_temp.ok('clipping p12 anon: summary refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: summary refused', true); end;
  begin perform public.creator_clipped_locked_total();
    perform pg_temp.ok('clipping p12 anon: locked_total refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: locked_total refused', true); end;
  begin perform public.creator_spendable_balance();
    perform pg_temp.ok('clipping p12 anon: spendable refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: spendable refused', true); end;
  begin perform public.creator_locked_clips_balance();
    perform pg_temp.ok('clipping p12 anon: balance helper refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: balance helper refused', true); end;
  begin perform public.admin_clip_list_campaigns();
    perform pg_temp.ok('clipping p12 anon: list_campaigns refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: list_campaigns refused', true); end;
  begin perform public.admin_clip_get_campaign(v_rid);
    perform pg_temp.ok('clipping p12 anon: get_campaign refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: get_campaign refused', true); end;
  begin perform public.admin_clip_create_campaign('{}'::jsonb);
    perform pg_temp.ok('clipping p12 anon: create_campaign refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: create_campaign refused', true); end;
  begin perform public.admin_clip_update_campaign(v_rid, '{}'::jsonb, null);
    perform pg_temp.ok('clipping p12 anon: update_campaign refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: update_campaign refused', true); end;
  begin perform public.admin_clip_publish_campaign(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: publish refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: publish refused', true); end;
  begin perform public.admin_clip_pause_campaign(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: pause refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: pause refused', true); end;
  begin perform public.admin_clip_delete_campaign(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: delete refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: delete refused', true); end;
  begin perform public.admin_clip_rotate_code(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: rotate refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: rotate refused', true); end;
  begin perform public.admin_clip_remove_participant(v_rid, 'x', null);
    perform pg_temp.ok('clipping p12 anon: remove refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: remove refused', true); end;
  begin perform public.admin_clip_list_clips();
    perform pg_temp.ok('clipping p12 anon: list_clips refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: list_clips refused', true); end;
  begin perform public.admin_clip_get_clip(v_rid);
    perform pg_temp.ok('clipping p12 anon: get_clip refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: get_clip refused', true); end;
  begin perform public.admin_clip_claim_clip(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: claim refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: claim refused', true); end;
  begin perform public.admin_clip_release_clip(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: release refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: release refused', true); end;
  begin perform public.admin_clip_defer_clip(v_rid, 'x', null);
    perform pg_temp.ok('clipping p12 anon: defer refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: defer refused', true); end;
  begin perform public.admin_clip_reject_clip(v_rid, 'code_missing', 'x', null);
    perform pg_temp.ok('clipping p12 anon: reject refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: reject refused', true); end;
  begin perform public.admin_clip_set_views(v_rid, 100, 'x', null);
    perform pg_temp.ok('clipping p12 anon: set_views refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: set_views refused', true); end;
  begin perform public.admin_clip_approve_clip(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: approve refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: approve refused', true); end;
  begin perform public.admin_clip_close_campaign(v_rid, null);
    perform pg_temp.ok('clipping p12 anon: close refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: close refused', true); end;
  begin perform public.admin_clip_campaign_report(v_rid);
    perform pg_temp.ok('clipping p12 anon: report refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: report refused', true); end;
  begin perform public.create_withdrawal_reservation(v_rid, 100, 'p12-anon');
    perform pg_temp.ok('clipping p12 anon: reservation refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 anon: reservation refused', true); end;
end $p12_anon$;
reset role;

-- ---------------------------------------------------------------------------
-- S2: creator reads across the five identities
-- ---------------------------------------------------------------------------
set role authenticated;
do $p12_creator_reads$
declare
  v_a uuid; v_b uuid; v_c uuid; v_s uuid; v_admin uuid;
  v_clip_pending uuid; v_clip_b uuid; v_camp uuid;
  v_r jsonb;
begin
  select creator_a, creator_b, creator_c, creator_s, admin_id, clip_pending, clip_b, camp
    into v_a, v_b, v_c, v_s, v_admin, v_clip_pending, v_clip_b, v_camp from pg_temp.p12_ids;
  if v_a is null then raise notice 'SKIP p12 creator reads: fixtures unavailable.'; return; end if;

  -- Owner reads succeed.
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_browse_campaigns();
  perform pg_temp.ok('clipping p12 reads: owner browses', (v_r ->> 'ok')::boolean is true);
  v_r := public.clip_my_campaigns();
  perform pg_temp.ok('clipping p12 reads: owner lists own campaigns',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.clip_my_clips();
  perform pg_temp.ok('clipping p12 reads: owner lists own clips', (v_r ->> 'ok')::boolean is true);
  v_r := public.clip_clip_history(v_clip_pending);
  perform pg_temp.ok('clipping p12 reads: owner reads own clip history',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.creator_clipped_summary();
  perform pg_temp.ok('clipping p12 reads: owner reads own money summary',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'locked_total')::numeric = 600.00, v_r::text);
  v_r := public.creator_clipped_locked_total();
  perform pg_temp.ok('clipping p12 reads: owner reads own locked total',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'locked_total')::numeric = 600.00, v_r::text);
  v_r := public.creator_spendable_balance();
  perform pg_temp.ok('clipping p12 reads: owner reads own spendable',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'available')::numeric = 0.00, v_r::text);
  v_r := public.creator_locked_clips_balance();
  perform pg_temp.ok('clipping p12 reads: owner reads own balance helper',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  -- Creator B cannot reach creator A's rows: history answers clip_not_found,
  -- the list scopes to B's own rows, and the money helpers refuse a foreign id.
  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_clip_history(v_clip_pending);
  perform pg_temp.ok('clipping p12 reads: B on A clip history is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.clip_my_clips(v_camp, null);
  perform pg_temp.ok('clipping p12 reads: B scoped to A campaign sees no rows',
    (v_r ->> 'ok')::boolean is true and jsonb_array_length(v_r -> 'clips') = 0, v_r::text);
  begin
    v_r := public.creator_clipped_summary(v_a);
    perform pg_temp.ok('clipping p12 reads: B on A money summary is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: B on A money summary is refused', true);
  end;
  begin
    v_r := public.creator_spendable_balance(v_a);
    perform pg_temp.ok('clipping p12 reads: B on A spendable is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: B on A spendable is refused', true);
  end;
  begin
    v_r := public.creator_clipped_locked_total(v_a);
    perform pg_temp.ok('clipping p12 reads: B on A locked total is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: B on A locked total is refused', true);
  end;

  -- A suspended creator reads nothing.
  perform pg_temp.impersonate(v_s);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p12 reads: suspended browse is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: suspended browse is refused', true);
  end;
  begin
    v_r := public.clip_my_clips();
    perform pg_temp.ok('clipping p12 reads: suspended clip list is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: suspended clip list is refused', true);
  end;
  begin
    v_r := public.creator_locked_clips_balance();
    perform pg_temp.ok('clipping p12 reads: suspended balance helper is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: suspended balance helper is refused', true);
  end;

  -- An admin is not a creator: creator reads refuse.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_browse_campaigns();
    perform pg_temp.ok('clipping p12 reads: admin on creator browse is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: admin on creator browse is refused', true);
  end;
  begin
    v_r := public.clip_submit_clip((select part_a from pg_temp.p12_ids), 'instagram', 'https://instagram.com/reel/P12ADMIN1');
    perform pg_temp.ok('clipping p12 reads: admin on creator submit is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 reads: admin on creator submit is refused', true);
  end;
end $p12_creator_reads$;
reset role;

-- ---------------------------------------------------------------------------
-- S3: creator writes across the identities
-- ---------------------------------------------------------------------------
set role authenticated;
do $p12_creator_writes$
declare
  v_a uuid; v_b uuid; v_c uuid; v_s uuid; v_admin uuid;
  v_camp uuid; v_camp_b uuid; v_part_a uuid; v_part_b uuid;
  v_clip_pending uuid;
  v_r jsonb;
  v_code text;
begin
  select creator_a, creator_b, creator_c, creator_s, admin_id, camp, camp_b,
         part_a, part_b, clip_pending
    into v_a, v_b, v_c, v_s, v_admin, v_camp, v_camp_b, v_part_a, v_part_b, v_clip_pending
    from pg_temp.p12_ids;
  if v_a is null then raise notice 'SKIP p12 creator writes: fixtures unavailable.'; return; end if;

  -- Join: owner re-join is idempotent, unknown campaign is not found.
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_join_campaign(v_camp);
  perform pg_temp.ok('clipping p12 writes: owner re-join is unchanged with the same code',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'unchanged')::boolean is true
    and (v_r ->> 'clip_code') = '120001', v_r::text);
  v_r := public.clip_join_campaign(gen_random_uuid());
  perform pg_temp.ok('clipping p12 writes: join on an unknown campaign is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);

  -- Join: a fresh creator gets a well-formed code.
  perform pg_temp.impersonate(v_c);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_join_campaign(v_camp);
  perform pg_temp.ok('clipping p12 writes: a fresh join mints a 6-digit code',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'clip_code') ~ '^[0-9]{6}$', v_r::text);

  -- Submit: B on A's participation is refused; A re-submitting the same video
  -- is a duplicate; an unknown platform and an off-target platform refuse.
  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_submit_clip(v_part_a, 'instagram', 'https://instagram.com/reel/P12XB1');
  perform pg_temp.ok('clipping p12 writes: B on A participation is not_participant',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'not_participant', v_r::text);
  v_r := public.clip_submit_clip(v_part_b, 'youtube', 'https://youtu.be/P12YTB12345');
  perform pg_temp.ok('clipping p12 writes: off-target platform is platform_not_in_campaign',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'platform_not_in_campaign', v_r::text);

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_submit_clip(v_part_a, 'instagram', 'https://instagram.com/reel/P12PENDING1');
  perform pg_temp.ok('clipping p12 writes: re-submitting the same video is duplicate_clip',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'duplicate_clip', v_r::text);

  perform pg_temp.impersonate(v_c);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_submit_clip(
      (select id from public.clip_campaign_participants where campaign_id = v_camp and creator_id = v_c),
      'facebook', 'https://facebook.com/reel/P12FB1');
    perform pg_temp.ok('clipping p12 writes: unknown platform is invalid_platform', false, v_r::text);
  exception when invalid_parameter_value then
    -- invalid_platform is raised (22023), not returned: the platform enum is a
    -- hard domain violation, unlike the business-code returns above.
    perform pg_temp.ok('clipping p12 writes: unknown platform is invalid_platform', true);
  end;

  -- Stop: B on A's participation is refused; unknown participation is not found.
  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_stop_campaign(v_part_a);
    perform pg_temp.ok('clipping p12 writes: B stopping A participation is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 writes: B stopping A participation is refused', true);
  end;

  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(gen_random_uuid());
  perform pg_temp.ok('clipping p12 writes: stop on an unknown participation is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);

  -- Suspended creator writes nothing.
  perform pg_temp.impersonate(v_s);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.clip_join_campaign(v_camp);
    perform pg_temp.ok('clipping p12 writes: suspended join is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 writes: suspended join is refused', true);
  end;
  begin
    v_r := public.clip_stop_campaign(v_part_a);
    perform pg_temp.ok('clipping p12 writes: suspended stop is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 writes: suspended stop is refused', true);
  end;
end $p12_creator_writes$;
reset role;

-- ---------------------------------------------------------------------------
-- S4: admin non-PIN reads (and the PIN-less create) across identities
-- ---------------------------------------------------------------------------
set role authenticated;
do $p12_admin_reads$
declare
  v_a uuid; v_c uuid; v_admin uuid;
  v_camp uuid; v_clip_pending uuid;
  v_before bigint; v_after bigint;
  v_r jsonb;
  v_payload jsonb;
begin
  select creator_a, creator_c, admin_id, camp, clip_pending
    into v_a, v_c, v_admin, v_camp, v_clip_pending from pg_temp.p12_ids;
  if v_a is null then raise notice 'SKIP p12 admin reads: fixtures unavailable.'; return; end if;

  -- A creator on any admin read RPC is refused.
  perform pg_temp.impersonate(v_c);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.admin_clip_list_campaigns();
    perform pg_temp.ok('clipping p12 admin reads: creator on list_campaigns is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on list_campaigns is refused', true);
  end;
  begin
    v_r := public.admin_clip_get_campaign(v_camp);
    perform pg_temp.ok('clipping p12 admin reads: creator on get_campaign is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on get_campaign is refused', true);
  end;
  begin
    v_r := public.admin_clip_list_clips();
    perform pg_temp.ok('clipping p12 admin reads: creator on list_clips is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on list_clips is refused', true);
  end;
  begin
    v_r := public.admin_clip_get_clip(v_clip_pending);
    perform pg_temp.ok('clipping p12 admin reads: creator on get_clip is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on get_clip is refused', true);
  end;
  begin
    v_r := public.admin_clip_campaign_report(v_camp);
    perform pg_temp.ok('clipping p12 admin reads: creator on campaign_report is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on campaign_report is refused', true);
  end;

  -- The admin reads succeed and the report carries the sweep campaign's money.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_clip_list_campaigns();
  perform pg_temp.ok('clipping p12 admin reads: admin lists campaigns',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_clip_get_campaign(v_camp);
  perform pg_temp.ok('clipping p12 admin reads: admin gets the campaign',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_clip_list_clips(v_camp);
  perform pg_temp.ok('clipping p12 admin reads: admin lists the queue',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_clip_get_clip(v_clip_pending);
  perform pg_temp.ok('clipping p12 admin reads: admin gets the clip',
    (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_clip_campaign_report(v_camp);
  perform pg_temp.ok('clipping p12 admin reads: admin gets the report with locked liability',
    (v_r ->> 'ok')::boolean is true
    and (v_r -> 'campaign' ->> 'pending_liability')::numeric = 600.00
    and (v_r -> 'campaign' ->> 'budget_remaining')::numeric = 9400.00, v_r::text);
  v_r := public.admin_clip_campaign_report(gen_random_uuid());
  perform pg_temp.ok('clipping p12 admin reads: report on an unknown campaign is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);

  -- Create: a creator with a valid payload is refused before validation; an
  -- admin with an empty payload fails validation with no insert.
  v_payload := jsonb_build_object(
    'title', 'P12 Sweep Created',
    'description', 'Created by the sweep, rolled back.',
    'instructions', 'Post one reel.',
    'drive_url', 'https://drive.google.com/drive/folders/clip-p12-sweep',
    'platforms', jsonb_build_array('instagram'),
    'budget_total', 1000.00,
    'payout_per_1k_views', 50.0000);
  perform pg_temp.impersonate(v_c);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin
    v_r := public.admin_clip_create_campaign(v_payload);
    perform pg_temp.ok('clipping p12 admin reads: creator on create_campaign is refused', false, v_r::text);
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 admin reads: creator on create_campaign is refused', true);
  end;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  select count(*) into v_before from public.clip_campaigns;
  v_r := public.admin_clip_create_campaign('{}'::jsonb);
  select count(*) into v_after from public.clip_campaigns;
  perform pg_temp.ok('clipping p12 admin reads: admin with an empty payload fails validation, no insert',
    (v_r ->> 'ok')::boolean is false and v_after = v_before, v_r::text);
end $p12_admin_reads$;
reset role;

-- ---------------------------------------------------------------------------
-- S5: admin PIN-gated writes - creator refused, no-PIN refused, PIN passes
-- ---------------------------------------------------------------------------
set role authenticated;
do $p12_admin_pin$
declare
  v_c uuid; v_admin uuid; v_pin text;
  v_camp uuid; v_part_a uuid; v_clip_pending uuid;
  v_r jsonb;
  v_rid uuid := gen_random_uuid();
begin
  select creator_c, admin_id, pin_token, camp, part_a, clip_pending
    into v_c, v_admin, v_pin, v_camp, v_part_a, v_clip_pending from pg_temp.p12_ids;
  if v_c is null then raise notice 'SKIP p12 admin pin: fixtures unavailable.'; return; end if;

  -- A creator is refused on every PIN function, before any PIN is consulted.
  perform pg_temp.impersonate(v_c);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin perform public.admin_clip_update_campaign(v_camp, '{"title":"x"}'::jsonb, null);
    perform pg_temp.ok('clipping p12 pin: creator on update is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on update is refused', true); end;
  begin perform public.admin_clip_publish_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: creator on publish is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on publish is refused', true); end;
  begin perform public.admin_clip_pause_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: creator on pause is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on pause is refused', true); end;
  begin perform public.admin_clip_delete_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: creator on delete is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on delete is refused', true); end;
  begin perform public.admin_clip_rotate_code(v_part_a, null);
    perform pg_temp.ok('clipping p12 pin: creator on rotate is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on rotate is refused', true); end;
  begin perform public.admin_clip_remove_participant(v_part_a, 'sweep', null);
    perform pg_temp.ok('clipping p12 pin: creator on remove is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on remove is refused', true); end;
  begin perform public.admin_clip_claim_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: creator on claim is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on claim is refused', true); end;
  begin perform public.admin_clip_release_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: creator on release is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on release is refused', true); end;
  begin perform public.admin_clip_defer_clip(v_clip_pending, 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: creator on defer is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on defer is refused', true); end;
  begin perform public.admin_clip_reject_clip(v_clip_pending, 'code_missing', 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: creator on reject is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on reject is refused', true); end;
  begin perform public.admin_clip_set_views(v_clip_pending, 12000, 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: creator on set_views is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on set_views is refused', true); end;
  begin perform public.admin_clip_approve_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: creator on approve is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on approve is refused', true); end;
  begin perform public.admin_clip_close_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: creator on close is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: creator on close is refused', true); end;

  -- An admin without a token is refused on every PIN function, on live rows
  -- (so the refusal is the PIN gate, not a missing row).
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  begin perform public.admin_clip_update_campaign(v_camp, '{"budget_total":9999}'::jsonb, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN financial edit is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN financial edit is refused', true); end;
  begin perform public.admin_clip_publish_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN publish is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN publish is refused', true); end;
  begin perform public.admin_clip_pause_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN pause is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN pause is refused', true); end;
  begin perform public.admin_clip_delete_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN delete is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN delete is refused', true); end;
  begin perform public.admin_clip_rotate_code(v_part_a, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN rotate is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN rotate is refused', true); end;
  begin perform public.admin_clip_remove_participant(v_part_a, 'sweep', null);
    perform pg_temp.ok('clipping p12 pin: no-PIN remove is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN remove is refused', true); end;
  begin perform public.admin_clip_claim_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN claim is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN claim is refused', true); end;
  begin perform public.admin_clip_release_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN release is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN release is refused', true); end;
  begin perform public.admin_clip_defer_clip(v_clip_pending, 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: no-PIN defer is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN defer is refused', true); end;
  begin perform public.admin_clip_reject_clip(v_clip_pending, 'code_missing', 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: no-PIN reject is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN reject is refused', true); end;
  begin perform public.admin_clip_set_views(v_clip_pending, 12000, 'sweep note', null);
    perform pg_temp.ok('clipping p12 pin: no-PIN set_views is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN set_views is refused', true); end;
  begin perform public.admin_clip_approve_clip(v_clip_pending, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN approve is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN approve is refused', true); end;
  begin perform public.admin_clip_close_campaign(v_camp, null);
    perform pg_temp.ok('clipping p12 pin: no-PIN close is refused', false, 'call resolved');
  exception when insufficient_privilege then
    perform pg_temp.ok('clipping p12 pin: no-PIN close is refused', true); end;

  -- The conditional update gate: a non-financial patch needs no token.
  v_r := public.admin_clip_update_campaign(v_camp, '{"title":"Phase 12 Sweep Campaign (renamed)"}'::jsonb, null);
  perform pg_temp.ok('clipping p12 pin: non-financial edit succeeds without a token',
    (v_r ->> 'ok')::boolean is true
    and (select title = 'Phase 12 Sweep Campaign (renamed)' from public.clip_campaigns where id = v_camp),
    v_r::text);

  -- With a token, every PIN function reaches its business logic on an inert
  -- id: the specific not-found code (not not_authorized) proves the gate
  -- passed, and nothing is written.
  v_r := public.admin_clip_update_campaign(v_rid, '{"title":"x"}'::jsonb, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN update on unknown id is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);
  v_r := public.admin_clip_publish_campaign(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN publish on unknown id is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);
  v_r := public.admin_clip_pause_campaign(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN pause on unknown id is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);
  v_r := public.admin_clip_delete_campaign(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN delete on unknown id is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);
  v_r := public.admin_clip_rotate_code(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN rotate on unknown id is participation_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'participation_not_found', v_r::text);
  v_r := public.admin_clip_remove_participant(v_rid, 'sweep', v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN remove on unknown id is participation_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'participation_not_found', v_r::text);
  v_r := public.admin_clip_claim_clip(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN claim on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_release_clip(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN release on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_defer_clip(v_rid, 'sweep note', v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN defer on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_reject_clip(v_rid, 'code_missing', 'sweep note', v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN reject on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_set_views(v_rid, 12000, 'sweep note', v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN set_views on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_approve_clip(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN approve on unknown id is clip_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'clip_not_found', v_r::text);
  v_r := public.admin_clip_close_campaign(v_rid, v_pin);
  perform pg_temp.ok('clipping p12 pin: PIN close on unknown id is campaign_not_found',
    (v_r ->> 'ok')::boolean is false and (v_r ->> 'error') = 'campaign_not_found', v_r::text);
end $p12_admin_pin$;
reset role;

-- ---------------------------------------------------------------------------
-- S6: money invariants on a populated fixture campaign
-- ---------------------------------------------------------------------------
do $p12_money_setup$
declare
  v_admin uuid; v_a uuid;
  v_mcamp uuid; v_mpart uuid;
  v_clip1 uuid; v_clip2 uuid; v_l uuid;
begin
  select admin_id, creator_a into v_admin, v_a from pg_temp.p12_ids;
  if v_admin is null then raise notice 'SKIP p12 money: fixtures unavailable.'; return; end if;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 12 Money Campaign', 'Invariant fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p12-money',
    array['instagram'], 2000.00, 50.0000, v_admin)
  returning id into v_mcamp;
  update public.clip_campaigns set status = 'published', published_at = now()
   where id = v_mcamp;

  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_mcamp, v_a, '120099') returning id into v_mpart;

  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_mcamp, v_mpart, v_a, '120099', 'instagram',
    'https://instagram.com/reel/P12MONEY1', 'approved', 10000, 'passed', v_admin, now())
  returning id into v_clip1;
  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_mcamp, v_mpart, v_a, '120099', 'instagram',
    'https://instagram.com/reel/P12MONEY2', 'approved', 5000, 'passed', v_admin, now())
  returning id into v_clip2;

  -- Two rewards, ₹500.00 + ₹250.00, on a correct running chain (600 → 1100 → 1350).
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 600.00, 1100.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_mcamp, v_mpart, v_clip1, v_a, v_l, 10000, 50.0000, 500.00,
    'Phase 12 Money Campaign', 'instagram', v_admin, 'locked');
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_a, 'clip_reward', 250.00, 'clip_reward', gen_random_uuid(), 1100.00, 1350.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_mcamp, v_mpart, v_clip2, v_a, v_l, 5000, 50.0000, 250.00,
    'Phase 12 Money Campaign', 'instagram', v_admin, 'locked');

  perform set_config('paypage.p12_mcamp', v_mcamp::text, true);
  perform set_config('paypage.p12_mpart', v_mpart::text, true);
end $p12_money_setup$;

set role authenticated;
do $p12_money$
declare
  v_a uuid; v_admin uuid;
  v_mcamp uuid; v_mpart uuid;
  v_r jsonb;
  v_ledger_before bigint; v_ledger_after bigint;
begin
  select creator_a, admin_id into v_a, v_admin from pg_temp.p12_ids;
  v_mcamp := nullif(current_setting('paypage.p12_mcamp', true), '')::uuid;
  v_mpart := nullif(current_setting('paypage.p12_mpart', true), '')::uuid;
  if v_mcamp is null then raise notice 'SKIP p12 money: fixtures unavailable.'; return; end if;

  -- Identity 1+2: reward sums equal the trigger-maintained counters.
  perform pg_temp.ok('clipping p12 money: sum(rewards) = reward_totals = budget_committed = 750.00',
    (select coalesce(sum(reward_amount), 0) = 750.00 from public.clip_rewards where campaign_id = v_mcamp)
    and (select reward_totals = 750.00 and budget_committed = 750.00
         from public.clip_campaigns where id = v_mcamp));
  -- Identity 2b: the budget is never over-committed.
  perform pg_temp.ok('clipping p12 money: budget_committed <= budget_total on every campaign',
    not exists (select 1 from public.clip_campaigns where budget_committed > budget_total));
  -- Identity 3: ledger clip credits equal rewards, per campaign and per creator.
  perform pg_temp.ok('clipping p12 money: ledger clip sum = reward sum per campaign and per creator',
    (select coalesce(sum(le.amount), 0) from public.ledger_entries le
       join public.clip_rewards r on r.ledger_entry_id = le.id
      where r.campaign_id = v_mcamp) = 750.00
    and (select coalesce(sum(r.reward_amount), 0) from public.clip_rewards r
          where r.campaign_id = v_mcamp) = 750.00
    and (select coalesce(sum(le.amount), 0) from public.ledger_entries le
          where le.type = 'clip_reward' and le.creator_id = v_a) =
        (select coalesce(sum(r.reward_amount), 0) from public.clip_rewards r
          where r.creator_id = v_a));
  -- Identity 5: every approved clip has exactly one reward and one ledger row.
  perform pg_temp.ok('clipping p12 money: one reward + one ledger row per approved clip',
    (select count(*) from public.clip_rewards where campaign_id = v_mcamp) = 2
    and (select count(*) from public.ledger_entries le
           join public.clip_rewards r on r.ledger_entry_id = le.id
          where r.campaign_id = v_mcamp) = 2);
  -- Identity 6: unlocking writes no ledger row (proven by a real stop).
  select count(*) into v_ledger_before from public.ledger_entries;
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.clip_stop_campaign(v_mpart, 'money invariant proof');
  select count(*) into v_ledger_after from public.ledger_entries;
  perform pg_temp.ok('clipping p12 money: stop unlocks 750.00 with no new ledger row',
    (v_r ->> 'ok')::boolean is true
    and (v_r ->> 'unlocked_amount')::numeric = 750.00
    and v_ledger_after = v_ledger_before, v_r::text);
  perform pg_temp.ok('clipping p12 money: both rewards unlocked with unlock stamps, no ledger row',
    (select count(*) = 2 from public.clip_rewards
      where campaign_id = v_mcamp and status = 'unlocked'
        and unlocked_at is not null and unlock_reason = 'creator_stopped'));
  -- The same stop makes the money spendable: 600 locked + 750 unlocked = 750 available.
  v_r := public.creator_spendable_balance();
  perform pg_temp.ok('clipping p12 money: spendable = ledger - locked = 750.00 after the stop',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'available')::numeric = 750.00, v_r::text);
  -- The report agrees: pending liability drops to zero, funnel shows 2/2.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_r := public.admin_clip_campaign_report(v_mcamp);
  perform pg_temp.ok('clipping p12 money: report shows zero liability and a 2/2 funnel after unlock',
    (v_r ->> 'ok')::boolean is true
    and (v_r -> 'campaign' ->> 'pending_liability')::numeric = 0.00
    and (v_r -> 'funnel' ->> 'approved')::int = 2
    and (v_r -> 'campaign' ->> 'spend_per_1k')::numeric = 50.0000, v_r::text);
end $p12_money$;
reset role;

-- ---------------------------------------------------------------------------
-- S7: reconciliation - the five clip kinds fire on anomalies, silent on health
-- ---------------------------------------------------------------------------
do $p12_recon_setup$
declare
  v_admin uuid;
  v_r1 uuid; v_r2 uuid; v_r3 uuid;
  v_rcamp uuid; v_closed uuid;
  v_part uuid; v_clip uuid; v_l uuid; v_rew uuid;
begin
  select admin_id into v_admin from pg_temp.p12_ids;
  if v_admin is null then raise notice 'SKIP p12 recon: fixtures unavailable.'; return; end if;

  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 12 Recon Campaign', 'Anomaly fixtures.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p12-recon',
    array['instagram'], 5000.00, 50.0000, v_admin)
  returning id into v_rcamp;
  update public.clip_campaigns set status = 'published', published_at = now()
   where id = v_rcamp;

  -- Fresh creators keep every anomaly chain-valid, so only the intended clip
  -- finding fires (never a legacy ledger_invariant or dangling_identifier).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-recon-1@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"cliprecon1"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_r1;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-recon-2@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"cliprecon2"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_r2;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'clip-p12-recon-3@test.local', crypt('cr-pw', gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"username":"cliprecon3"}'::jsonb,
    now() - interval '1 day', now() - interval '1 day')
  returning id into v_r3;

  -- A1 clip_missing_ledger: the reward points at a valid sale row (right FK,
  -- wrong type), so the money looks credited until the kind is compared.
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_rcamp, v_r1, '120101') returning id into v_part;
  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_rcamp, v_part, v_r1, '120101', 'instagram',
    'https://instagram.com/reel/P12RECON1', 'approved', 2000, 'passed', v_admin, now())
  returning id into v_clip;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_r1, 'sale', 100.00, 'clip_reward', gen_random_uuid(), 0, 100.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_rcamp, v_part, v_clip, v_r1, v_l, 2000, 50.0000, 100.00,
    'Phase 12 Recon Campaign', 'instagram', v_admin, 'locked')
  returning id into v_rew;
  perform set_config('paypage.p12_a1_reward', v_rew::text, true);

  -- A2 clip_orphan_ledger: a clip_reward credit naming no reward.
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_r2, 'clip_reward', 300.00, 'clip_reward', gen_random_uuid(), 0, 300.00)
  returning id into v_l;
  perform set_config('paypage.p12_a2_ledger', v_l::text, true);

  -- A3 clip_reward_amount_mismatch: the pair exists but disagrees by a paise,
  -- with the chain kept valid so no legacy invariant fires alongside.
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_rcamp, v_r3, '120103') returning id into v_part;
  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_rcamp, v_part, v_r3, '120103', 'instagram',
    'https://instagram.com/reel/P12RECON3', 'approved', 10000, 'passed', v_admin, now())
  returning id into v_clip;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_r3, 'clip_reward', 500.00, 'clip_reward', gen_random_uuid(), 0, 500.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_rcamp, v_part, v_clip, v_r3, v_l, 10000, 50.0000, 500.00,
    'Phase 12 Recon Campaign', 'instagram', v_admin, 'locked')
  returning id into v_rew;
  update public.ledger_entries set amount = 499.99, balance_after = 499.99 where id = v_l;
  perform set_config('paypage.p12_a3_reward', v_rew::text, true);

  -- A4 clip_budget_mismatch: drift the derived counter by ₹1 under the
  -- money flag (the only path the lifecycle guard allows).
  perform set_config('paypage.clip_money', '1', true);
  update public.clip_campaigns
     set budget_committed = budget_committed + 1.00
   where id = v_rcamp;
  perform set_config('paypage.clip_money', '0', true);
  perform set_config('paypage.p12_rcamp', v_rcamp::text, true);

  -- A5 clip_locked_after_close: closed two hours ago, still holding a lock.
  insert into public.clip_campaigns (title, description, instructions, drive_url, platforms,
    budget_total, payout_per_1k_views, created_by)
  values ('Phase 12 Closed Stuck Campaign', 'Stuck-lock fixture.', 'Post one reel.',
    'https://drive.google.com/drive/folders/clip-p12-closed',
    array['instagram'], 5000.00, 50.0000, v_admin)
  returning id into v_closed;
  update public.clip_campaigns
     set status = 'closed', published_at = now() - interval '3 hours',
         closed_at = now() - interval '2 hours'
   where id = v_closed;
  insert into public.clip_campaign_participants (campaign_id, creator_id, clip_code)
  values (v_closed, v_r2, '120105') returning id into v_part;
  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, checklist_outcome, reviewed_by, reviewed_at)
  values (v_closed, v_part, v_r2, '120105', 'instagram',
    'https://instagram.com/reel/P12RECON5', 'approved', 4000, 'passed', v_admin, now())
  returning id into v_clip;
  insert into public.ledger_entries (creator_id, type, amount, reference_type, reference_id,
    balance_before, balance_after)
  values (v_r2, 'clip_reward', 200.00, 'clip_reward', gen_random_uuid(), 300.00, 500.00)
  returning id into v_l;
  insert into public.clip_rewards (campaign_id, participation_id, clip_id, creator_id,
    ledger_entry_id, valid_views, payout_per_1k_views, reward_amount, campaign_title,
    platform, created_by, status)
  values (v_closed, v_part, v_clip, v_r2, v_l, 4000, 50.0000, 200.00,
    'Phase 12 Closed Stuck Campaign', 'instagram', v_admin, 'locked');
  perform set_config('paypage.p12_closed', v_closed::text, true);
end $p12_recon_setup$;

set role authenticated;
do $p12_recon$
declare
  v_admin uuid;
  v_sweep jsonb;
  v_a1 uuid; v_a2 uuid; v_a3 uuid; v_rcamp uuid; v_closed uuid;
  v_bad bigint;
begin
  select admin_id into v_admin from pg_temp.p12_ids;
  v_a1 := nullif(current_setting('paypage.p12_a1_reward', true), '')::uuid;
  v_a2 := nullif(current_setting('paypage.p12_a2_ledger', true), '')::uuid;
  v_a3 := nullif(current_setting('paypage.p12_a3_reward', true), '')::uuid;
  v_rcamp := nullif(current_setting('paypage.p12_rcamp', true), '')::uuid;
  v_closed := nullif(current_setting('paypage.p12_closed', true), '')::uuid;
  if v_a1 is null then raise notice 'SKIP p12 recon: fixtures unavailable.'; return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_sweep := public.admin_run_reconciliation(null);

  perform pg_temp.ok('clipping p12 recon: the sweep succeeds and touches rows',
    (v_sweep ->> 'ok')::boolean is true and (v_sweep ->> 'found')::int >= 5, v_sweep ->> 'found');
  perform pg_temp.ok('clipping p12 recon: clip_missing_ledger fires on the wrong-type reward',
    exists (select 1 from jsonb_array_elements(v_sweep -> 'findings') f
            where f ->> 'kind' = 'clip_missing_ledger'
              and f -> 'details' ->> 'reward_id' = v_a1::text));
  perform pg_temp.ok('clipping p12 recon: clip_orphan_ledger fires on the reward-less credit',
    exists (select 1 from jsonb_array_elements(v_sweep -> 'findings') f
            where f ->> 'kind' = 'clip_orphan_ledger'
              and f -> 'details' ->> 'ledger_entry_id' = v_a2::text));
  perform pg_temp.ok('clipping p12 recon: clip_reward_amount_mismatch fires on the paise drift',
    exists (select 1 from jsonb_array_elements(v_sweep -> 'findings') f
            where f ->> 'kind' = 'clip_reward_amount_mismatch'
              and f -> 'details' ->> 'reward_id' = v_a3::text));
  perform pg_temp.ok('clipping p12 recon: clip_budget_mismatch fires on the drifted counter',
    exists (select 1 from jsonb_array_elements(v_sweep -> 'findings') f
            where f ->> 'kind' = 'clip_budget_mismatch'
              and f -> 'details' ->> 'campaign_id' = v_rcamp::text));
  perform pg_temp.ok('clipping p12 recon: clip_locked_after_close fires on the stuck campaign',
    exists (select 1 from jsonb_array_elements(v_sweep -> 'findings') f
            where f ->> 'kind' = 'clip_locked_after_close'
              and f -> 'details' ->> 'campaign_id' = v_closed::text));

  -- Healthy campaigns stay silent: every clip finding the sweep touched is one
  -- of the five seeded anomalies (the orphan carries no campaign_id, so the
  -- check allow-lists expected entities rather than campaign scope).
  select count(*) into v_bad
  from jsonb_array_elements(v_sweep -> 'findings') f
  where (f ->> 'kind') like 'clip\_%' escape '\'
    and not ((f -> 'details' ->> 'reward_id') in (v_a1::text, v_a3::text)
             or (f -> 'details' ->> 'ledger_entry_id') = v_a2::text
             or (f -> 'details' ->> 'campaign_id') in (v_rcamp::text, v_closed::text));
  perform pg_temp.ok('clipping p12 recon: only the five seeded anomalies fire, nothing else',
    v_bad = 0, 'stray=' || v_bad::text);

  -- The kind filter allow-list admits the clip kinds on the read path.
  perform pg_temp.ok('clipping p12 recon: the read path filters clip_missing_ledger',
    (select count(*) from public.admin_reconciliation_findings('open', 'clip_missing_ledger', 0, 20)) >= 1);
  perform pg_temp.ok('clipping p12 recon: the read path filters clip_locked_after_close',
    (select count(*) from public.admin_reconciliation_findings('open', 'clip_locked_after_close', 0, 20)) >= 1);
end $p12_recon$;
reset role;

-- ---------------------------------------------------------------------------
-- S8: realtime publication holds all five clipping tables
-- ---------------------------------------------------------------------------
do $p12_pub$
declare
  v_missing text;
begin
  select string_agg(t, ', ' order by t) into v_missing
  from unnest(array['clip_campaigns', 'clip_campaign_participants', 'clips',
                    'clip_reviews', 'clip_rewards']) as t
  where not exists (
    select 1 from pg_catalog.pg_publication_tables pt
    where pt.pubname = 'supabase_realtime'
      and pt.schemaname = 'public'
      and pt.tablename = t);
  perform pg_temp.ok('clipping p12 publication: all five tables in supabase_realtime',
    v_missing is null, coalesce('missing: ' || v_missing, 'all five present'));
end $p12_pub$;

-- ---------------------------------------------------------------------------
-- S9: performance - 500-clip campaign, five key RPCs under budget with
--     recorded plans proving index usage
-- ---------------------------------------------------------------------------
do $p12_perf_setup$
declare
  v_a uuid; v_camp uuid; v_part_a uuid;
begin
  select creator_a, camp, part_a into v_a, v_camp, v_part_a from pg_temp.p12_ids;
  if v_a is null then raise notice 'SKIP p12 perf: fixtures unavailable.'; return; end if;

  -- The seeded maximum: 500 clips in one campaign, mixed statuses so the
  -- selective filters have something to select. Approved rows carry the
  -- columns the shape check requires; rejected rows carry a reason.
  insert into public.clips (campaign_id, participation_id, creator_id, clip_code_snapshot,
    platform, url, status, valid_views, reviewed_by, reviewed_at, rejection_reason)
  select v_camp, v_part_a, v_a, '120001', 'instagram',
    'https://instagram.com/reel/P12PERF' || lpad(g::text, 4, '0'),
    case when g % 4 = 0 then 'approved' when g % 4 = 1 then 'rejected' else 'pending' end,
    case when g % 4 = 0 then 1000 + g end,
    case when g % 4 = 0 then (select admin_id from pg_temp.p12_ids) end,
    case when g % 4 = 0 then now() end,
    case when g % 4 = 1 then 'code_missing' end
  from generate_series(1, 500) g;

  analyze public.clips;
  analyze public.clip_rewards;
  analyze public.clip_campaign_participants;
  analyze public.reconciliation_findings;
end $p12_perf_setup$;

do $p12_perf_indexes$
begin
  perform pg_temp.ok('clipping p12 perf: the five key indexes exist',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'clips_campaign_status_submitted_idx')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'clips_creator_submitted_idx')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'clip_rewards_campaign_status_idx')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'clip_rewards_creator_locked_idx')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'reconciliation_findings_created_at_idx'));
  perform pg_temp.ok('clipping p12 perf: 500 clips seeded in one campaign',
    (select count(*) from public.clips
      where campaign_id = (select camp from pg_temp.p12_ids)
        and url like 'https://instagram.com/reel/P12PERF%') = 500);
end $p12_perf_indexes$;

set role authenticated;
do $p12_perf$
declare
  v_a uuid; v_admin uuid; v_camp uuid;
  t0 timestamptz; ms int;
  v_r jsonb; v_c bigint;
  v_plan text := '';
  v_line record;
begin
  select creator_a, admin_id, camp into v_a, v_admin, v_camp from pg_temp.p12_ids;
  if v_a is null then raise notice 'SKIP p12 perf: fixtures unavailable.'; return; end if;

  -- (1) Review queue with filters.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  t0 := clock_timestamp();
  v_r := public.admin_clip_list_clips(v_camp, 'pending', null, null, null, null, 20, 0);
  ms := (extract(epoch from (clock_timestamp() - t0)) * 1000)::int;
  perform pg_temp.ok('clipping p12 perf: queue page < 2000 ms at 500 clips',
    ms < 2000 and (v_r ->> 'ok')::boolean is true, ms::text || ' ms');
  for v_line in execute
    'explain (analyze, costs off, timing off, summary off) select c.id from public.clips c where c.campaign_id = '
    || quote_literal(v_camp) || ' and c.status = ' || quote_literal('approved')
    || ' order by c.submitted_at limit 20'
  loop v_plan := v_plan || v_line."QUERY PLAN" || ' '; end loop;
  perform pg_temp.ok('clipping p12 perf: queue plan uses the campaign/status index',
    v_plan like '%clips_campaign_status_submitted_idx%',
    left(v_plan, 400));

  -- (2) Campaign report. The aggregate reads one campaign's rewards - a small
  -- set by construction, so the plan is recorded rather than shape-asserted;
  -- the timing proves the budget, the covering index exists per S9's first
  -- assertion.
  t0 := clock_timestamp();
  v_r := public.admin_clip_campaign_report(v_camp);
  ms := (extract(epoch from (clock_timestamp() - t0)) * 1000)::int;
  perform pg_temp.ok('clipping p12 perf: campaign report < 2000 ms at 500 clips',
    ms < 2000 and (v_r ->> 'ok')::boolean is true, ms::text || ' ms');
  v_plan := '';
  for v_line in execute
    'explain (analyze, costs off, timing off, summary off) select coalesce(sum(r.reward_amount), 0) from public.clip_rewards r where r.campaign_id = '
    || quote_literal(v_camp)
  loop v_plan := v_plan || v_line."QUERY PLAN" || ' '; end loop;
  perform pg_temp.ok('clipping p12 perf: report aggregate plan recorded',
    v_plan <> '', left(v_plan, 400));

  -- (3) Creator clip list.
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  t0 := clock_timestamp();
  v_r := public.clip_my_clips();
  ms := (extract(epoch from (clock_timestamp() - t0)) * 1000)::int;
  perform pg_temp.ok('clipping p12 perf: creator clip list < 2000 ms at 500 clips',
    ms < 2000 and (v_r ->> 'ok')::boolean is true, ms::text || ' ms');
  v_plan := '';
  for v_line in execute
    'explain (analyze, costs off, timing off, summary off) select c.id from public.clips c where c.creator_id = '
    || quote_literal(v_a) || ' order by c.submitted_at desc limit 50'
  loop v_plan := v_plan || v_line."QUERY PLAN" || ' '; end loop;
  perform pg_temp.ok('clipping p12 perf: creator list plan uses the creator index',
    v_plan like '%clips_creator_submitted_idx%', left(v_plan, 400));

  -- (4) Locked-total aggregate.
  t0 := clock_timestamp();
  v_r := public.creator_locked_clips_balance();
  ms := (extract(epoch from (clock_timestamp() - t0)) * 1000)::int;
  perform pg_temp.ok('clipping p12 perf: locked-total helper < 2000 ms',
    ms < 2000 and (v_r ->> 'ok')::boolean is true, ms::text || ' ms');
  v_plan := '';
  for v_line in execute
    'explain (analyze, costs off, timing off, summary off) select coalesce(sum(r.reward_amount), 0) from public.clip_rewards r where r.creator_id = '
    || quote_literal(v_a) || ' and r.status = ' || quote_literal('locked')
  loop v_plan := v_plan || v_line."QUERY PLAN" || ' '; end loop;
  perform pg_temp.ok('clipping p12 perf: locked-total plan uses the partial locked index',
    v_plan like '%clip_rewards_creator_locked_idx%', left(v_plan, 400));

  -- (5) Reconciliation findings read.
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  t0 := clock_timestamp();
  select count(*) into v_c from public.admin_reconciliation_findings('open', 'all', 0, 20);
  ms := (extract(epoch from (clock_timestamp() - t0)) * 1000)::int;
  perform pg_temp.ok('clipping p12 perf: findings read < 2000 ms', ms < 2000, ms::text || ' ms');
  v_plan := '';
  for v_line in execute
    'explain (analyze, costs off, timing off, summary off) select f.id from public.reconciliation_findings f where f.resolved_at is null order by f.created_at desc limit 20'
  loop v_plan := v_plan || v_line."QUERY PLAN" || ' '; end loop;
  perform pg_temp.ok('clipping p12 perf: findings plan uses an index, never a bare seq scan',
    (v_plan like '%Index Scan%' or v_plan like '%Bitmap%')
    and v_plan not like '%Seq Scan on public.reconciliation_findings%', left(v_plan, 400));
end $p12_perf$;
reset role;

select n, ok, detail from pg_temp.t_results order by n;

rollback;
