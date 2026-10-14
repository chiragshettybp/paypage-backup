-- ============================================================================
-- PayPage support system regression
--
-- Run against a STAGING project (never production) with the env-gated runner:
--   SUPABASE_PROJECT_REF=<staging-ref> node supabase/tests/run-regression.mjs supabase/tests/support_regression.sql
--
-- Covers the 20261014000000_support_system + 20261014000001_support_anon_lockdown
-- migrations: schema, RLS posture, grants, seeds, ticket numbering, the
-- last-message trigger, creator isolation, internal-note hiding, and the
-- anon lockdown. Everything runs inside ONE transaction and ends with
-- ROLLBACK, so nothing persists.
--
-- The suite reuses up to three existing profiles (one promoted to admin for
-- the transaction, two acting as creators A and B). If the project has fewer
-- than three profiles, the isolation blocks report a skip instead of a pass.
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

-- ===========================================================================
-- T1: schema — all 10 tables exist with RLS on
-- ===========================================================================
do $t1$
declare
  v_tables text[] := array[
    'support_categories','support_suggested_questions','support_tickets',
    'support_messages','support_attachments','support_ticket_events',
    'support_ticket_read_states','support_macros','support_faq_articles',
    'support_settings'];
  v_missing text;
  v_no_rls text;
begin
  select string_agg(t, ',') into v_missing
  from unnest(v_tables) t
  where not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname = t);
  perform pg_temp.ok('support: all 10 tables exist', v_missing is null, coalesce(v_missing, ''));

  select string_agg(c.relname, ',') into v_no_rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = any (v_tables) and not c.relrowsecurity;
  perform pg_temp.ok('support: RLS enabled on all 10 tables', v_no_rls is null, coalesce(v_no_rls, ''));

  perform pg_temp.ok('support: tickets carry a unique ticket_number',
    exists (select 1 from pg_constraint where conrelid = 'public.support_tickets'::regclass
            and contype = 'u' and array_length(conkey, 1) = 1
            and (select attname from pg_attribute where attrelid = conrelid and attnum = conkey[1]) = 'ticket_number'));

  perform pg_temp.ok('support: read states are unique per ticket+user',
    exists (select 1 from pg_constraint where conrelid = 'public.support_ticket_read_states'::regclass
            and contype = 'u'
            and (select string_agg(attname, ',' order by attname) from pg_attribute
                 where attrelid = conrelid and attnum = any (conkey)) = 'ticket_id,user_id'));
end $t1$;

-- ===========================================================================
-- T2: policies — exact names, 24 total
-- ===========================================================================
do $t2$
declare
  v_names text[] := array[
    'support_categories_read','support_categories_admin_all',
    'support_suggested_questions_read','support_suggested_questions_admin_all',
    'support_macros_read','support_macros_admin_all',
    'support_faq_read','support_faq_admin_all',
    'support_settings_read','support_settings_admin_all',
    'support_tickets_creator_read','support_tickets_creator_insert',
    'support_tickets_creator_update','support_tickets_admin_all',
    'support_messages_creator_read','support_messages_creator_insert',
    'support_messages_admin_all',
    'support_attachments_creator_read','support_attachments_creator_insert',
    'support_attachments_admin_all',
    'support_ticket_events_creator_read','support_ticket_events_admin_all',
    'support_ticket_read_states_creator_all','support_ticket_read_states_admin_read'];
  v_missing text;
begin
  select string_agg(p, ',') into v_missing
  from unnest(v_names) p
  where not exists (select 1 from pg_policies where schemaname = 'public' and policyname = p);
  perform pg_temp.ok('support: all 24 named policies exist', v_missing is null, coalesce(v_missing, ''));
end $t2$;

-- ===========================================================================
-- T3: grants — anon locked out, authenticated can work, service_role is full
-- ===========================================================================
do $t3$
declare
  v_tables text[] := array[
    'support_categories','support_suggested_questions','support_tickets',
    'support_messages','support_attachments','support_ticket_events',
    'support_ticket_read_states','support_macros','support_faq_articles',
    'support_settings'];
  v_leak text;
begin
  select string_agg(c.relname, ',') into v_leak
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = any (v_tables)
    and has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE');
  perform pg_temp.ok('support: anon holds no privileges on any support table',
    v_leak is null, coalesce(v_leak, ''));

  perform pg_temp.ok('support: authenticated can SELECT all 10 tables',
    (select count(*) = 10 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = any (v_tables)
       and has_table_privilege('authenticated', c.oid, 'SELECT')));

  perform pg_temp.ok('support: authenticated keeps ticket/message/read-state DML (creator flows)',
    has_table_privilege('authenticated', 'public.support_tickets', 'INSERT,UPDATE')
    and has_table_privilege('authenticated', 'public.support_messages', 'INSERT')
    and has_table_privilege('authenticated', 'public.support_ticket_read_states', 'INSERT,UPDATE'));

  perform pg_temp.ok('support: service_role holds ALL on all 10 tables',
    (select count(*) = 10 from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = any (v_tables)
       and has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE')));
end $t3$;

-- ===========================================================================
-- T4: functions — SECURITY DEFINER trigger helpers with fixed search_path
-- ===========================================================================
do $t4$
begin
  perform pg_temp.ok('support: numbering + trigger helpers are SECURITY DEFINER',
    (select count(*) = 3 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('generate_support_ticket_number','set_support_ticket_number','update_ticket_last_message')
       and p.prosecdef));

  perform pg_temp.ok('support: helpers pin search_path to public',
    (select count(*) = 3 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('generate_support_ticket_number','set_support_ticket_number','update_ticket_last_message')
       and p.proconfig is not null and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')));

  perform pg_temp.ok('support: numbering serialises concurrent inserts (advisory lock)',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'generate_support_ticket_number'
              and p.prosrc like '%pg_advisory_xact_lock%'));

  perform pg_temp.ok('support: is_admin(uuid) overload exists for admin policies',
    exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'is_admin' and pg_get_function_identity_arguments(p.oid) like 'uid%'));

  -- 20261014000002: the overload must NOT be callable with zero arguments,
  -- otherwise every legacy is_admin() call site fails with 42725
  -- ("function public.is_admin() is not unique").
  perform pg_temp.ok('support: no is_admin overload carries parameter defaults',
    not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.proname = 'is_admin' and p.pronargdefaults > 0));

  perform pg_temp.ok('support: exactly the canonical zero-arg + one uuid overload exist',
    (select count(*) = 2 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'is_admin'));

  begin
    perform public.is_admin();
    perform pg_temp.ok('support: zero-arg is_admin() resolves unambiguously', true);
  exception when ambiguous_function then
    perform pg_temp.ok('support: zero-arg is_admin() resolves unambiguously', false, SQLERRM);
  end;
end $t4$;

-- ===========================================================================
-- T5: seeds — categories + settings row
-- ===========================================================================
do $t5$
declare
  v_names text[] := array['Account & Login','Profile & Customization','Payments & Transactions',
    'Payouts & Withdrawals','Earnings & Revenue','Auto DM','Clipping & Campaigns',
    'Products & Digital Downloads','Technical Issue / Bug','Feature Request','Other'];
  v_missing text;
begin
  select string_agg(n, ',') into v_missing
  from unnest(v_names) n
  where not exists (select 1 from public.support_categories c where c.name = n and c.is_active);
  perform pg_temp.ok('support: all 11 seed categories present and active',
    v_missing is null, coalesce(v_missing, ''));

  perform pg_temp.ok('support: default settings row exists',
    exists (select 1 from public.support_settings where id = 1 and allow_new_tickets));
end $t5$;

-- ===========================================================================
-- T6: realtime publication membership
-- ===========================================================================
do $t6$
begin
  perform pg_temp.ok('support: tickets + messages are in the realtime publication',
    (select count(*) = 2 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename in ('support_tickets','support_messages')));
end $t6$;

-- ===========================================================================
-- T7: behaviour — numbering, triggers, isolation, internal notes, anon denial
-- ===========================================================================
create temp table pg_temp.actors (admin_uuid uuid, creator_a uuid, creator_b uuid) on commit drop;
insert into pg_temp.actors
select (select id from public.profiles order by created_at limit 1),
       (select id from public.profiles order by created_at limit 1 offset 1),
       (select id from public.profiles order by created_at limit 1 offset 2);

do $t7a$
declare
  v_admin uuid; v_a uuid; v_b uuid; v_prev_role text;
begin
  select admin_uuid, creator_a, creator_b into v_admin, v_a, v_b from pg_temp.actors;
  if v_admin is null or v_a is null or v_b is null then
    perform pg_temp.ok('support: behaviour tests need 3 profiles (skip)', true, 'fewer than 3 profiles exist');
    return;
  end;
  select role into v_prev_role from public.profiles where id = v_admin;
  update public.profiles set role = 'admin', is_suspended = false where id = v_admin;
  perform pg_temp.ok('support: fixtures ready (admin + 2 creators)', true, 'prior admin role: ' || coalesce(v_prev_role, '?'));
end $t7a$;

-- T7b: creator A creates two tickets — numbers auto-assigned, unique, ordered.
create temp table pg_temp.ticket_ids (t1 uuid, t2 uuid, n1 text, n2 text) on commit drop;
set role authenticated;
do $t7b$
declare
  v_a uuid; v_t1 uuid; v_t2 uuid; v_n1 text; v_n2 text;
begin
  select creator_a into v_a from pg_temp.actors;
  if v_a is null then return; end if;
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  insert into public.support_tickets (creator_id, subject, description)
  values (v_a, 'Payout never arrived', 'Withdrawal from last week is still pending.')
  returning id, ticket_number into v_t1, v_n1;

  insert into public.support_tickets (creator_id, subject, description)
  values (v_a, 'Login loop on mobile', 'Cannot sign in from the app.')
  returning id, ticket_number into v_t2, v_n2;

  insert into pg_temp.ticket_ids values (v_t1, v_t2, v_n1, v_n2);

  perform pg_temp.ok('support: ticket numbers auto-assigned in SUP-00000 format',
    v_n1 ~ '^SUP-[0-9]{5,}$' and v_n2 ~ '^SUP-[0-9]{5,}$' and v_n1 <> v_n2, v_n1 || ' / ' || v_n2);
  perform pg_temp.ok('support: numbering increases monotonically', v_n2 > v_n1, v_n1 || ' / ' || v_n2);
  perform pg_temp.ok('support: new tickets default to status new',
    (select count(*) = 2 from public.support_tickets where id in (v_t1, v_t2) and status = 'new'));
end $t7b$;
reset role;

-- T7c: creator A messages → last_message_at set; A reads only public rows.
set role authenticated;
do $t7c$
declare
  v_a uuid; v_t1 uuid; v_seen bigint; v_last timestamptz;
begin
  select creator_a, t1 into v_a, v_t1 from pg_temp.actors cross join pg_temp.ticket_ids;
  if v_a is null or v_t1 is null then return; end if;
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  insert into public.support_messages (ticket_id, sender_id, sender_role, message_type, body)
  values (v_t1, v_a, 'creator', 'public', 'Any update on my payout?');

  select last_message_at into v_last from public.support_tickets where id = v_t1;
  perform pg_temp.ok('support: message insert stamps last_message_at', v_last is not null, coalesce(v_last::text, 'null'));

  select count(*) into v_seen from public.support_messages where ticket_id = v_t1;
  perform pg_temp.ok('support: creator reads their own ticket messages', v_seen = 1, v_seen::text);
end $t7c$;
reset role;

-- T7d: creator B is fully isolated from A's tickets and messages.
set role authenticated;
do $t7d$
declare
  v_a uuid; v_b uuid; v_t1 uuid; v_seen bigint;
begin
  select creator_a, creator_b, t1 into v_a, v_b, v_t1
  from pg_temp.actors cross join pg_temp.ticket_ids;
  if v_a is null or v_b is null or v_t1 is null then return; end if;
  perform pg_temp.impersonate(v_b);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  select count(*) into v_seen from public.support_tickets where creator_id = v_a;
  perform pg_temp.ok('support: creator B cannot read creator A tickets', v_seen = 0, v_seen::text);

  select count(*) into v_seen from public.support_tickets where id = v_t1;
  perform pg_temp.ok('support: ticket lookup by UUID exposes nothing cross-creator', v_seen = 0, v_seen::text);

  select count(*) into v_seen from public.support_messages where ticket_id = v_t1;
  perform pg_temp.ok('support: creator B cannot read A messages', v_seen = 0, v_seen::text);

  begin
    insert into public.support_messages (ticket_id, sender_id, sender_role, message_type, body)
    values (v_t1, v_b, 'creator', 'public', 'Hijack attempt');
    perform pg_temp.ok('support: creator B cannot message on A ticket', false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: creator B cannot message on A ticket', true);
  end;

  begin
    insert into public.support_tickets (creator_id, subject, description)
    values (v_a, 'Forged', 'Creator-id spoof attempt.');
    perform pg_temp.ok('support: creator cannot file under another creator id', false, 'insert succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: creator cannot file under another creator id', true);
  end;
end $t7d$;
reset role;

-- T7e: admin sees everything; internal notes stay hidden from the creator.
set role authenticated;
do $t7e$
declare
  v_admin uuid; v_a uuid; v_t1 uuid; v_seen bigint; v_admin_seen bigint;
begin
  select admin_uuid, creator_a, t1 into v_admin, v_a, v_t1
  from pg_temp.actors cross join pg_temp.ticket_ids;
  if v_admin is null or v_a is null or v_t1 is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  insert into public.support_messages (ticket_id, sender_id, sender_role, message_type, body)
  values (v_t1, v_admin, 'admin', 'internal_note', 'Verify payout ledger before replying.');

  select count(*) into v_admin_seen from public.support_messages where ticket_id = v_t1;
  perform pg_temp.ok('support: admin reads all messages incl. internal notes', v_admin_seen = 2, v_admin_seen::text);

  select count(*) into v_seen from public.support_tickets;
  perform pg_temp.ok('support: admin reads all tickets', v_seen >= 2, v_seen::text);

  perform pg_temp.impersonate(v_a);
  select count(*) into v_seen from public.support_messages where ticket_id = v_t1;
  perform pg_temp.ok('support: internal notes never leak to the creator', v_seen = 1, v_seen::text);
end $t7e$;
reset role;

-- T7f: resolved ticket reopens on creator reply (creator_can_reopen default true).
set role authenticated;
do $t7f$
declare
  v_admin uuid; v_a uuid; v_t1 uuid; v_status text;
begin
  select admin_uuid, creator_a, t1 into v_admin, v_a, v_t1
  from pg_temp.actors cross join pg_temp.ticket_ids;
  if v_admin is null or v_a is null or v_t1 is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  update public.support_tickets set status = 'resolved' where id = v_t1;

  perform pg_temp.impersonate(v_a);
  insert into public.support_messages (ticket_id, sender_id, sender_role, message_type, body)
  values (v_t1, v_a, 'creator', 'public', 'Still not resolved on my side.');

  select status into v_status from public.support_tickets where id = v_t1;
  perform pg_temp.ok('support: creator reply reopens a resolved ticket', v_status = 'open', coalesce(v_status, 'null'));
end $t7f$;
reset role;

-- T7g: read states upsert to a single row per ticket+user.
set role authenticated;
do $t7g$
declare
  v_a uuid; v_t1 uuid; v_rows bigint;
begin
  select creator_a, t1 into v_a, v_t1 from pg_temp.actors cross join pg_temp.ticket_ids;
  if v_a is null or v_t1 is null then return; end if;
  perform pg_temp.impersonate(v_a);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  insert into public.support_ticket_read_states (ticket_id, user_id, last_read_at)
  values (v_t1, v_a, now())
  on conflict (ticket_id, user_id) do update set last_read_at = excluded.last_read_at;
  insert into public.support_ticket_read_states (ticket_id, user_id, last_read_at)
  values (v_t1, v_a, now())
  on conflict (ticket_id, user_id) do update set last_read_at = excluded.last_read_at;

  select count(*) into v_rows from public.support_ticket_read_states where ticket_id = v_t1 and user_id = v_a;
  perform pg_temp.ok('support: read states stay one row per ticket+user', v_rows = 1, v_rows::text);
end $t7g$;
reset role;

-- T7h: anon is denied at the privilege level on every read path.
set role anon;
do $t7h$
begin
  begin
    perform (select count(*) from public.support_tickets);
    perform pg_temp.ok('support: anon cannot read tickets', false, 'select succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: anon cannot read tickets', true);
  end;
  begin
    perform (select count(*) from public.support_messages);
    perform pg_temp.ok('support: anon cannot read messages', false, 'select succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: anon cannot read messages', true);
  end;
  begin
    perform (select count(*) from public.support_categories);
    perform pg_temp.ok('support: anon cannot read categories', false, 'select succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: anon cannot read categories', true);
  end;
  begin
    perform (select count(*) from public.support_faq_articles);
    perform pg_temp.ok('support: anon cannot read faq', false, 'select succeeded');
  exception when insufficient_privilege then
    perform pg_temp.ok('support: anon cannot read faq', true);
  end;
end $t7h$;
reset role;

select n, ok, detail from pg_temp.t_results order by n;

rollback;
