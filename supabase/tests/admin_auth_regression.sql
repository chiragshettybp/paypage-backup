-- ============================================================================
-- PayPage — Admin Phase 1 regression/integration suite (Admin auth + PIN)
--
-- HOW TO RUN: paste into the Supabase Dashboard SQL editor (runs as postgres)
-- and execute. Everything runs inside ONE transaction and ends with ROLLBACK,
-- so no test data ever persists. Read the RAISE NOTICE output for PASS/FAIL.
--
-- Verifies the Phase 1 acceptance criteria:
--  (1) non-admins never pass an admin gate (RPCs raise 42501 / token invalid);
--  (2) a SEC WRITE (PIN change) fails without a valid unexpired token;
--  (3) the 6th wrong-PIN attempt inside the window is blocked and audited;
--  (4) neither admin_pin_hash nor the token secret is reachable by an API role.
-- Also: token sign/verify/expiry, reversal of reuse, rotation, rate-limit
-- recovery, and regression of existing admin RPC grants.
-- ============================================================================

begin;

create table pg_temp.t_results (n text, ok boolean, detail text) on commit drop;
grant select, insert on pg_temp.t_results to authenticated;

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
  other_uuid uuid,
  expired_token text,
  wrong_sig_token text,
  wrong_sub_token text
) on commit drop;
grant select, insert, update on pg_temp.test_ids to authenticated;

-- ---------------------------------------------------------------------------
-- Setup (postgres): pick/reset the temp admin, build malicious tokens.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_secret text;
  v_body text;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles order by created_at limit 1;
    if v_admin is null then
      raise notice 'SKIP: no profiles exist — Phase 1 assertions skipped.';
      insert into pg_temp.test_ids values (null, null, null, null, null);
      return;
    end if;
    update public.profiles set role = 'admin' where id = v_admin;
    raise notice 'NOTE: no real admin existed; temporarily promoted a profile (rolled back below).';
  end if;

  if v_admin is not null then
    update public.profiles
       set admin_pin_hash = null, admin_pin_set_at = null, admin_pin_last_changed_at = null
     where id = v_admin;
    delete from public.admin_pin_history where admin_id = v_admin;
    delete from public.admin_audit_log
     where actor_id = v_admin and action in ('admin.pin.verify_failed', 'admin.pin.rate_limited');
  end if;

  select id into v_other from public.profiles where id <> v_admin order by created_at limit 1;

  select value into v_secret from public.app_settings where key = 'admin_token_secret';

  -- expired token (correctly signed, exp in the past)
  v_body := public.admin__b64url_encode(jsonb_build_object(
    'sub', v_admin::text,
    'iat', extract(epoch from now() - interval '600 seconds')::bigint,
    'exp', extract(epoch from now() - interval '300 seconds')::bigint
  )::text);
  insert into pg_temp.test_ids values (
    v_admin, v_other,
    v_body || '.' || encode(hmac(v_body, v_secret, 'sha256'), 'hex'),
    -- wrong signature (body tampered after signing)
    replace(v_body, substr(v_body, 1, 1), 'Z') || '.' || encode(hmac(v_body, v_secret, 'sha256'), 'hex'),
    -- wrong subject (correctly signed)
    public.admin__b64url_encode(jsonb_build_object(
      'sub', coalesce(v_other, v_admin)::text,
      'iat', extract(epoch from now())::bigint,
      'exp', extract(epoch from now() + interval '600 seconds')::bigint
    )::text) || '.' || encode(hmac(
      public.admin__b64url_encode(jsonb_build_object(
        'sub', coalesce(v_other, v_admin)::text,
        'iat', extract(epoch from now())::bigint,
        'exp', extract(epoch from now() + interval '600 seconds')::bigint
      )::text), v_secret, 'sha256'), 'hex')
  );
end $$;

-- ---------------------------------------------------------------------------
-- Static security posture (postgres): grants, columns, tables, functions.
-- ---------------------------------------------------------------------------
do $$
begin
  -- (4) secrets never reachable by API roles
  perform pg_temp.ok('authenticated cannot SELECT profiles.admin_pin_hash',
    not has_column_privilege('authenticated', 'public.profiles', 'admin_pin_hash', 'SELECT'));
  perform pg_temp.ok('authenticated cannot UPDATE profiles.admin_pin_hash',
    not has_column_privilege('authenticated', 'public.profiles', 'admin_pin_hash', 'UPDATE'));
  perform pg_temp.ok('anon cannot SELECT profiles.admin_pin_hash',
    not has_column_privilege('anon', 'public.profiles', 'admin_pin_hash', 'SELECT'));
  perform pg_temp.ok('anon/authenticated cannot SELECT terminal app_settings',
    not has_table_privilege('authenticated', 'public.app_settings', 'SELECT')
    and not has_table_privilege('anon', 'public.app_settings', 'SELECT')
    and not has_table_privilege('service_role', 'public.app_settings', 'SELECT'));
  perform pg_temp.ok('API roles cannot SELECT admin_pin_history',
    not has_table_privilege('authenticated', 'public.admin_pin_history', 'SELECT')
    and not has_table_privilege('anon', 'public.admin_pin_history', 'SELECT'));

  -- internal token helpers are sealed
  perform pg_temp.ok('internal token helpers not executable by authenticated',
    not has_function_privilege('authenticated', 'public.admin__issue_token(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.admin__token_payload(text)', 'execute')
    and not has_function_privilege('authenticated', 'public.admin__b64url_encode(text)', 'execute')
    and not has_function_privilege('authenticated', 'public.admin__b64url_decode(text)', 'execute'));

  -- RPC grants
  perform pg_temp.ok('PIN RPCs executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_set_pin(text,text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_verify_access(text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_pin_status()', 'execute')
    and has_function_privilege('authenticated', 'public.admin_check_pin_expiry(text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_token_valid(text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_rotate_token_secret(text)', 'execute')
    and has_function_privilege('authenticated', 'public.admin_pin_session_status()', 'execute')
    and has_function_privilege('authenticated', 'public.admin_pin_revoke_grant()', 'execute'));
  perform pg_temp.ok('PIN RPCs NOT executable by anon',
    not has_function_privilege('anon', 'public.admin_pin_session_status()', 'execute')
    and not has_function_privilege('anon', 'public.admin_pin_revoke_grant()', 'execute')
    and not has_function_privilege('anon', 'public.admin_set_pin(text,text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_verify_access(text)', 'execute')
    and not has_function_privilege('anon', 'public.admin_pin_status()', 'execute')
    and not has_function_privilege('anon', 'public.admin_rotate_token_secret(text)', 'execute'));

  -- all new RPCs are SECURITY DEFINER
  perform pg_temp.ok('new admin RPCs are SECURITY DEFINER',
    (select bool_and(p.prosecdef) from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('admin_set_pin','admin_verify_access','admin_pin_status',
                          'admin_check_pin_expiry','admin_token_valid','admin_rotate_token_secret',
                          'admin_pin_session_status','admin_pin_revoke_grant')));

  -- schema
  perform pg_temp.ok('app_settings + admin_pin_history RLS enabled, no policies',
    (select relrowsecurity from pg_class where oid = 'public.app_settings'::regclass)
    and (select relrowsecurity from pg_class where oid = 'public.admin_pin_history'::regclass)
    and not exists (select 1 from pg_policies where schemaname = 'public'
                      and tablename in ('app_settings','admin_pin_history')));
  perform pg_temp.ok('admin_pin_grants sealed: RLS on, no policies, no API privileges',
    (select relrowsecurity from pg_class where oid = 'public.admin_pin_grants'::regclass)
    and not exists (select 1 from pg_policies where schemaname = 'public'
                      and tablename = 'admin_pin_grants')
    and not has_table_privilege('authenticated', 'public.admin_pin_grants', 'SELECT')
    and not has_table_privilege('authenticated', 'public.admin_pin_grants', 'INSERT')
    and not has_table_privilege('authenticated', 'public.admin_pin_grants', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.admin_pin_grants', 'DELETE')
    and not has_table_privilege('anon', 'public.admin_pin_grants', 'SELECT'));
  perform pg_temp.ok('admin_pin_expiry_minutes default 10',
    (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'platform_settings'
        and column_name = 'admin_pin_expiry_minutes') like '%10%');
  perform pg_temp.ok('profiles has 3 admin pin columns',
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name in ('admin_pin_hash','admin_pin_set_at','admin_pin_last_changed_at')) = 3);
end $$;

-- ---------------------------------------------------------------------------
-- Lifecycle (authenticated): set / verify / tokens / reuse / rotation.
-- ---------------------------------------------------------------------------
set role authenticated;
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_expired text;
  v_wrong_sig text;
  v_wrong_sub text;
  v_r jsonb;
  v_token text;
  v_status jsonb;
begin
  select admin_uuid, other_uuid, expired_token, wrong_sig_token, wrong_sub_token
    into v_admin, v_other, v_expired, v_wrong_sig, v_wrong_sub
    from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- initial state
  v_status := public.admin_pin_status();
  perform pg_temp.ok('status starts with pin_set=false', (v_status ->> 'pin_set')::boolean is false, v_status::text);
  perform pg_temp.ok('status exposes no hash/secret keys',
    not (v_status ? 'admin_pin_hash') and not (v_status ? 'pin_hash')
    and not (v_status ? 'secret') and not (v_status ? 'admin_token_secret'));

  -- first-time set needs no token
  v_r := public.admin_set_pin('123456');
  perform pg_temp.ok('first-time PIN set succeeds without a token', (v_r ->> 'ok')::boolean is true, v_r::text);

  v_status := public.admin_pin_status();
  perform pg_temp.ok('status now pin_set=true with set_at',
    (v_status ->> 'pin_set')::boolean is true and (v_status ->> 'set_at') is not null, v_status::text);

  -- invalid format is rejected
  v_r := public.admin_set_pin('12345');
  perform pg_temp.ok('5-digit PIN rejected', (v_r ->> 'error') = 'invalid_pin_format', v_r::text);

  -- wrong PIN
  v_r := public.admin_verify_access('999999');
  perform pg_temp.ok('wrong PIN rejected as invalid_pin', (v_r ->> 'error') = 'invalid_pin', v_r::text);
  perform pg_temp.ok('attempts_remaining reported', (v_r ->> 'attempts_remaining')::int = 4, v_r::text);

  -- correct PIN issues a token
  v_r := public.admin_verify_access('123456');
  perform pg_temp.ok('correct PIN issues a token',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'token') is not null and (v_r ->> 'expires_at') is not null, v_r::text);
  v_token := v_r ->> 'token';

  perform pg_temp.ok('token validates via admin_token_valid', public.admin_token_valid(v_token) is true);
  v_r := public.admin_check_pin_expiry(v_token);
  perform pg_temp.ok('check_pin_expiry reports valid', (v_r ->> 'valid')::boolean is true and (v_r ->> 'pin_set')::boolean is true, v_r::text);

  -- tampered / forged / expired tokens
  perform pg_temp.ok('tampered token rejected', public.admin_token_valid(v_token || '00') is false);
  perform pg_temp.ok('wrong-signature token rejected', public.admin_token_valid(v_wrong_sig) is false);
  perform pg_temp.ok('wrong-subject token rejected', public.admin_token_valid(v_wrong_sub) is false);
  perform pg_temp.ok('expired token rejected', public.admin_token_valid(v_expired) is false);
  v_r := public.admin_check_pin_expiry(v_expired);
  perform pg_temp.ok('expired token reports valid=false with expires_at',
    (v_r ->> 'valid')::boolean is false and (v_r ->> 'expires_at') is not null, v_r::text);

  -- (2) SEC WRITE without verification fails. The earlier verify established
  -- a session grant, so end it first: without any verification (no grant, no
  -- token) the gate must refuse.
  perform public.admin_pin_revoke_grant();
  v_r := public.admin_set_pin('654321');
  perform pg_temp.ok('PIN change without a token is rejected', (v_r ->> 'error') = 'pin_required', v_r::text);

  -- reuse of the current PIN is rejected
  v_r := public.admin_set_pin('123456', v_token);
  perform pg_temp.ok('reusing the current PIN is rejected', (v_r ->> 'error') = 'pin_reused', v_r::text);

  -- change through the sliding window of the previous 3
  v_r := public.admin_set_pin('654321', v_token);
  perform pg_temp.ok('PIN changed to 654321 with token', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_set_pin('111111', v_token);
  perform pg_temp.ok('PIN changed to 111111 with token', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_set_pin('222222', v_token);
  perform pg_temp.ok('PIN changed to 222222 with token', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_set_pin('333333', v_token);
  perform pg_temp.ok('PIN changed to 333333 with token', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_r := public.admin_set_pin('123456', v_token);
  perform pg_temp.ok('oldest PIN falls out of the 3-deep window and is accepted',
    (v_r ->> 'ok')::boolean is true, v_r::text);

  -- token secret rotation invalidates outstanding tokens. Revoke the session
  -- grant first so the null-token refusal below proves the gate, not the grant.
  perform public.admin_pin_revoke_grant();
  v_r := public.admin_rotate_token_secret(null);
  perform pg_temp.ok('rotation without a token is rejected', (v_r ->> 'error') = 'pin_required', v_r::text);
  v_r := public.admin_rotate_token_secret(v_token);
  perform pg_temp.ok('rotation with a valid token succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('old token invalid after rotation', public.admin_token_valid(v_token) is false);

  -- re-verify with the current PIN to obtain a fresh token
  v_r := public.admin_verify_access('123456');
  perform pg_temp.ok('re-verify after rotation succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  v_token := v_r ->> 'token';
  perform pg_temp.ok('fresh token validates', public.admin_token_valid(v_token) is true);

  -- (3) rate limit: 5 failures allowed in the window, 6th is blocked
  declare
    v_failed int := 0;
    v_guard int := 0;
  begin
    while v_failed < 5 and v_guard < 10 loop
      v_r := public.admin_verify_access('000000');
      perform pg_temp.ok('wrong-PIN attempt rejected (< 6)', (v_r ->> 'error') = 'invalid_pin', v_r::text);
      v_failed := (public.admin_pin_status() ->> 'failed_attempts')::int;
      v_guard := v_guard + 1;
    end loop;
    perform pg_temp.ok('failed_attempts reached the 5 limit', v_failed >= 5, v_failed::text);
    perform pg_temp.ok('status reports rate_limited', (public.admin_pin_status() ->> 'rate_limited')::boolean is true);

    v_r := public.admin_verify_access('000000');
    perform pg_temp.ok('6th wrong-PIN attempt is blocked', (v_r ->> 'error') = 'rate_limited', v_r::text);
    v_r := public.admin_verify_access('123456');
    perform pg_temp.ok('correct PIN is also blocked while rate-limited', (v_r ->> 'error') = 'rate_limited', v_r::text);
    perform pg_temp.ok('rate_limited was audited',
      exists (select 1 from public.admin_audit_log
              where actor_id = v_admin and action = 'admin.pin.rate_limited'));
  end;

  -- audit hygiene: no PIN ever lands in the audit details
  perform pg_temp.ok('no PIN value stored in audit details',
    not exists (select 1 from public.admin_audit_log
                where action like 'admin.pin%' and details::text like '%123456%'));
  perform pg_temp.ok('PIN set/success/failure events audited',
    exists (select 1 from public.admin_audit_log where actor_id = v_admin and action = 'admin.pin.set')
    and exists (select 1 from public.admin_audit_log where actor_id = v_admin and action = 'admin.pin.verify_success')
    and exists (select 1 from public.admin_audit_log where actor_id = v_admin and action = 'admin.pin.verify_failed'));
end $$;
reset role;

-- clear the rate-limit window (postgres) so recovery can be proven
do $$
declare v_admin uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is not null then
    delete from public.admin_audit_log
     where actor_id = v_admin and action in ('admin.pin.verify_failed', 'admin.pin.rate_limited');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Post-lockout recovery, column enforcement, and non-admin denial.
-- ---------------------------------------------------------------------------
set role authenticated;
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_r jsonb;
  v_before text;
  v_after text;
begin
  select admin_uuid, other_uuid into v_admin, v_other from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- recovery
  perform pg_temp.ok('rate limit clears once the window is emptied',
    (public.admin_pin_status() ->> 'rate_limited')::boolean is false);
  v_r := public.admin_verify_access('123456');
  perform pg_temp.ok('correct PIN accepted after lockout window', (v_r ->> 'ok')::boolean is true, v_r::text);

  -- allowed profile columns still work
  select name into v_before from public.profiles where id = v_admin;
  update public.profiles set name = coalesce(v_before, 'Admin') where id = v_admin;
  select name into v_after from public.profiles where id = v_admin;
  perform pg_temp.ok('admin can still read/update allow-listed profile columns', v_after = coalesce(v_before, 'Admin'));
  perform pg_temp.ok('authenticated can still read allow-listed profile columns',
    (select count(*) from public.profiles where id = v_admin) = 1);

  -- sealed columns are unreachable even for an admin
  begin
    perform (select admin_pin_hash from public.profiles where id = v_admin);
    perform pg_temp.ok('selecting admin_pin_hash is denied', false);
  exception when insufficient_privilege then
    perform pg_temp.ok('selecting admin_pin_hash is denied', true);
  end;
  begin
    update public.profiles set admin_pin_hash = 'forged' where id = v_admin;
    perform pg_temp.ok('updating admin_pin_hash is denied', false);
  exception when insufficient_privilege then
    perform pg_temp.ok('updating admin_pin_hash is denied', true);
  end;
  begin
    update public.profiles set role = 'admin' where id = v_admin;
    perform pg_temp.ok('role is not directly updatable (defense in depth)', false);
  exception when insufficient_privilege then
    perform pg_temp.ok('role is not directly updatable (defense in depth)', true);
  end;

  -- non-admin is blocked from every PIN surface
  if v_other is not null then
    perform pg_temp.impersonate(v_other);
    begin
      perform public.admin_set_pin('123456', null);
      perform pg_temp.ok('non-admin admin_set_pin denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_set_pin denied', true);
    end;
    begin
      perform public.admin_verify_access('123456');
      perform pg_temp.ok('non-admin admin_verify_access denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_verify_access denied', true);
    end;
    begin
      perform public.admin_pin_status();
      perform pg_temp.ok('non-admin admin_pin_status denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_pin_status denied', true);
    end;
    begin
      perform public.admin_check_pin_expiry('x.y');
      perform pg_temp.ok('non-admin admin_check_pin_expiry denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_check_pin_expiry denied', true);
    end;
    begin
      perform public.admin_rotate_token_secret('x.y');
      perform pg_temp.ok('non-admin admin_rotate_token_secret denied', false);
    exception when sqlstate '42501' then
      perform pg_temp.ok('non-admin admin_rotate_token_secret denied', true);
    end;
    perform pg_temp.ok('non-admin admin_token_valid returns false',
      public.admin_token_valid((select expired_token from pg_temp.test_ids)) is false);
  else
    raise notice 'SKIP: only one profile exists — non-admin denial checks skipped.';
  end if;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Session grants: verify once, authorize by grant, isolate users, revoke,
-- expire, and rotate. A live grant for v_admin exists from the recovery
-- verify above.
-- ---------------------------------------------------------------------------
do $$
declare v_other uuid;
begin
  select other_uuid into v_other from pg_temp.test_ids;
  if v_other is not null then
    update public.profiles set role = 'admin' where id = v_other;
  end if;
end $$;

set role authenticated;
do $$
declare
  v_admin uuid;
  v_other uuid;
  v_r jsonb;
  v_status jsonb;
begin
  select admin_uuid, other_uuid into v_admin, v_other from pg_temp.test_ids;
  if v_admin is null then return; end if;

  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  -- the recovery verify established a grant: the status probe sees it and a
  -- null/empty token validates through it (no HMAC presented at all)
  v_status := public.admin_pin_session_status();
  perform pg_temp.ok('session status reports verified with an expiry',
    (v_status ->> 'verified')::boolean is true and (v_status ->> 'expires_at') is not null, v_status::text);
  perform pg_temp.ok('null token validates through the session grant',
    public.admin_token_valid(null) is true);
  perform pg_temp.ok('empty token validates through the session grant',
    public.admin_token_valid('') is true);

  -- a null token passes a real protected gate: pin_reused proves the gate
  -- passed and only the business rule refused (current PIN is 123456 here)
  v_r := public.admin_set_pin('123456', null);
  perform pg_temp.ok('protected mutation authorizes on the grant without a token',
    (v_r ->> 'error') = 'pin_reused', v_r::text);

  if v_other is not null then
    -- isolation: a second admin holds no grant, so neither probe nor gate
    -- answers for them — verification never crosses accounts
    perform pg_temp.impersonate(v_other);
    v_status := public.admin_pin_session_status();
    perform pg_temp.ok('second admin reads verified=false',
      (v_status ->> 'verified')::boolean is false, v_status::text);
    perform pg_temp.ok('second admin null token validates false',
      public.admin_token_valid(null) is false);
    -- rotation always requires the gate (unlike first-time PIN set, which is
    -- bootstrapped), so it proves isolation without side effects
    v_r := public.admin_rotate_token_secret(null);
    perform pg_temp.ok('second admin rotation is pin_required',
      (v_r ->> 'error') = 'pin_required', v_r::text);

    -- revoking with no grant is a quiet no-op, even for a non-admin identity
    perform pg_temp.impersonate(v_admin);
  end if;

  -- revocation ends verification immediately and is audited without secrets
  v_r := public.admin_pin_revoke_grant();
  perform pg_temp.ok('revoke answers revoked:true while a grant lived',
    (v_r ->> 'ok')::boolean is true and (v_r ->> 'revoked')::boolean is true, v_r::text);
  perform pg_temp.ok('null token fails after revoke', public.admin_token_valid(null) is false);
  v_status := public.admin_pin_session_status();
  perform pg_temp.ok('status reports unverified after revoke',
    (v_status ->> 'verified')::boolean is false, v_status::text);
  perform pg_temp.ok('revocation is audited without secrets',
    exists (select 1 from public.admin_audit_log
            where actor_id = v_admin and action = 'admin.pin.grant_revoked'
              and details::text not like '%tok%' and details::text not like '%123456%'));

  -- rotation ends every grant: re-verify, rotate with the issued token, and
  -- the grant is gone although the HMAC path itself still works
  v_r := public.admin_verify_access('123456');
  perform pg_temp.ok('re-verify re-establishes the grant', (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('grant live again before rotation', public.admin_token_valid(null) is true);
  v_r := public.admin_rotate_token_secret(v_r ->> 'token');
  perform pg_temp.ok('rotation succeeds', (v_r ->> 'ok')::boolean is true, v_r::text);
  perform pg_temp.ok('rotation ends the session grant', public.admin_token_valid(null) is false);
end $$;
reset role;

-- sealed-table assertions run as postgres: authenticated holds no privilege
-- on admin_pin_grants at all, so even the emptiness check cannot run as them
do $$
begin
  perform pg_temp.ok('no grant rows survive rotation',
    not exists (select 1 from public.admin_pin_grants));
end $$;

-- expiry is enforced server-side even with a live-looking row
do $$
declare v_admin uuid;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;
  insert into public.admin_pin_grants (user_id, granted_at, expires_at)
  values (v_admin, now() - interval '13 hours', now() - interval '1 hour')
  on conflict (user_id) do update set granted_at = excluded.granted_at, expires_at = excluded.expires_at;
end $$;

set role authenticated;
do $$
declare
  v_admin uuid;
  v_status jsonb;
begin
  select admin_uuid into v_admin from pg_temp.test_ids;
  if v_admin is null then return; end if;
  perform pg_temp.impersonate(v_admin);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  v_status := public.admin_pin_session_status();
  perform pg_temp.ok('expired grant reads verified=false',
    (v_status ->> 'verified')::boolean is false, v_status::text);
  perform pg_temp.ok('expired grant validates null token false',
    public.admin_token_valid(null) is false);
end $$;
reset role;

-- Live proof: authenticated cannot execute a sealed internal helper.
set role authenticated;
do $$
begin
  begin
    perform public.admin__issue_token(gen_random_uuid());
    raise notice 'FAIL: authenticated executed a sealed internal helper';
  exception when insufficient_privilege then
    raise notice 'PASS: authenticated cannot execute sealed internal helper';
  end;
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- Regression: pre-existing admin RPC grants untouched.
-- ---------------------------------------------------------------------------
do $$
begin
  perform pg_temp.ok('review_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.review_withdrawal(uuid,text,text)', 'execute'));
  perform pg_temp.ok('complete_withdrawal still executable by authenticated',
    has_function_privilege('authenticated', 'public.complete_withdrawal(uuid,text)', 'execute'));
  perform pg_temp.ok('admin_withdrawals still executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_withdrawals(text,integer,integer,text,timestamptz,timestamptz,uuid)', 'execute'));
  perform pg_temp.ok('admin_audit still executable by authenticated',
    has_function_privilege('authenticated', 'public.admin_audit(text,text,uuid,jsonb)', 'execute'));
  perform pg_temp.ok('create_withdrawal_reservation still service-role only',
    not has_function_privilege('authenticated', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute')
    and has_function_privilege('service_role', 'public.create_withdrawal_reservation(uuid,numeric,text)', 'execute'));
end $$;

do $$ begin raise notice 'DONE: all Phase 1 assertions above.'; end $$;

select n as test, ok, detail from pg_temp.t_results order by n;

rollback;
