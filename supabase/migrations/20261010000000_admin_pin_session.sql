-- ============================================================================
-- PayPage — Admin PIN once per login session (session-bound verification)
--
--   PROBLEM
--     Every PIN-gated mutation minted and consumed a short-lived HMAC token
--     (admin_pin_expiry_minutes, default 10) held only in React state. The
--     token died with the tab (refresh) and every 10 minutes, so the modal
--     re-appeared for every burst of admin work.
--
--   RESULT
--     One successful PIN verification per admin login session. A server-side
--     grant row (admin_pin_grants) records the verification, bound to the
--     admin's user id with a fixed 12-hour window. Protected RPCs keep taking
--     p_pin_token, but may now pass NULL: admin_token_valid(NULL) answers
--     from the grant instead of the HMAC. The client prompts once, restores
--     silently after refresh while the grant lives, and revokes on logout.
--
--   DELIBERATE CHOICES
--     1. One function changed, ~50 call sites untouched: the grant check lives
--        inside admin_token_valid, which every FIN/SEC RPC already calls. A
--        NULL or empty token now means "session grant"; any other string keeps
--        the exact HMAC path (sub match + expiry). Conditional-PIN RPCs (e.g.
--        admin_clip_update_campaign) only reach the check when a PIN is
--        genuinely required, so their PIN-free paths are unaffected.
--     2. 12-hour fixed window, not sliding: each check stays a read, and the
--        window covers a working day without lingering for days. Logout,
--        secret rotation and PIN-gate expiry all end it early.
--     3. No new secrets client-side: the raw PIN is never stored, and no
--        bearer credential lands in localStorage/sessionStorage/URLs/logs.
--        The grant is server state; the client only learns verified/expired.
--     4. Revocation is best-effort client-side (called before signOut while
--        the session is alive) and authoritative via expiry server-side.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. admin_pin_grants: one row per verified admin, written only by
--    admin_verify_access, read only by SECURITY DEFINER functions.
-- ----------------------------------------------------------------------------
create table if not exists public.admin_pin_grants (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null
);

comment on table public.admin_pin_grants is
  'Session-bound Admin PIN verification: one row per admin with a live grant, written on successful PIN verification and valid for 12 hours. No grants and no RLS policies; only SECURITY DEFINER functions may read or write, so verification state can never be forged or enumerated via the API.';

alter table public.admin_pin_grants enable row level security;
revoke all on public.admin_pin_grants from public, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. admin_token_valid: HMAC path unchanged; NULL/empty token falls back to
--    the session grant. This is the single gate every protected RPC calls, so
--    no RPC signature changes.
-- ----------------------------------------------------------------------------
create or replace function public.admin_token_valid(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_payload jsonb;
  v_grant   timestamptz;
begin
  if public.is_admin() is not true then
    return false;
  end if;

  -- Session path: no token presented. Valid only while the caller's own grant
  -- row exists and has not expired. Bound to auth.uid(), so one admin's
  -- verification can never authorize another user, and a signed-out caller
  -- (uid null) matches no row.
  if p_token is null or btrim(p_token) = '' then
    select expires_at into v_grant
    from public.admin_pin_grants
    where user_id = auth.uid();
    return v_grant is not null and v_grant > now();
  end if;

  v_payload := public.admin__token_payload(p_token);
  if v_payload is null then
    return false;
  end if;

  if coalesce(v_payload ->> 'sub', '') <> auth.uid()::text then
    return false;
  end if;

  if coalesce((v_payload ->> 'exp')::bigint, 0) <= extract(epoch from now())::bigint then
    return false;
  end if;

  return true;
end;
$$;

comment on function public.admin_token_valid(text) is
  'PIN gate for every protected admin RPC. A presented token takes the HMAC path (sub match + expiry); a NULL or empty token answers from the caller''s session grant row (valid 12h from verification, revoked on logout or secret rotation). Non-admins always fail.';

revoke all on function public.admin_token_valid(text) from public, anon;
grant execute on function public.admin_token_valid(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. admin_verify_access: issue the grant alongside the (legacy) token.
--    The token keeps its short TTL for callers that still present one; the
--    grant is what makes verification survive the tab and the TTL.
-- ----------------------------------------------------------------------------
create or replace function public.admin_verify_access(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_failed integer;
  v_issued jsonb;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- Rate limit: max 5 failed attempts per rolling minute.
  select count(*) into v_failed
    from public.admin_audit_log
    where actor_id = v_uid
      and action = 'admin.pin.verify_failed'
      and created_at > now() - interval '1 minute';

  if v_failed >= 5 then
    insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
    values (
      v_uid, 'admin.pin.rate_limited', 'profile', v_uid,
      jsonb_build_object('failed_attempts', v_failed)
    );
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_after_seconds', 60);
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
    values (v_uid, 'admin.pin.verify_failed', 'profile', v_uid, jsonb_build_object('reason', 'format'));
    return jsonb_build_object('ok', false, 'error', 'invalid_pin', 'attempts_remaining', greatest(0, 4 - v_failed));
  end if;

  select admin_pin_hash into v_hash from public.profiles where id = v_uid;

  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'pin_not_set');
  end if;

  if crypt(p_pin, v_hash) <> v_hash then
    insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
    values (v_uid, 'admin.pin.verify_failed', 'profile', v_uid, jsonb_build_object('reason', 'mismatch'));
    return jsonb_build_object('ok', false, 'error', 'invalid_pin', 'attempts_remaining', greatest(0, 4 - v_failed));
  end if;

  v_issued := public.admin__issue_token(v_uid);

  -- The session grant: bound to this admin, valid 12 hours. Re-verifying
  -- refreshes the window; nothing else extends it.
  insert into public.admin_pin_grants (user_id, granted_at, expires_at)
  values (v_uid, now(), now() + interval '12 hours')
  on conflict (user_id) do update
    set granted_at = excluded.granted_at,
        expires_at = excluded.expires_at;

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'admin.pin.verify_success', 'profile', v_uid, '{}'::jsonb);

  return jsonb_build_object(
    'ok', true,
    'token', v_issued ->> 'token',
    'expires_at', v_issued -> 'expires_at'
  );
end;
$$;

revoke all on function public.admin_verify_access(text) from public, anon;
grant execute on function public.admin_verify_access(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. admin_pin_session_status: read-only probe the client uses to restore
--    verification without prompting. Returns a false row (never raises) for
--    non-admins so the gate learns nothing it should not.
-- ----------------------------------------------------------------------------
create or replace function public.admin_pin_session_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_exp timestamptz;
begin
  if public.is_admin() is not true or auth.uid() is null then
    return jsonb_build_object('verified', false, 'expires_at', null);
  end if;

  select expires_at into v_exp
  from public.admin_pin_grants
  where user_id = auth.uid();

  if v_exp is null or v_exp <= now() then
    return jsonb_build_object('verified', false, 'expires_at', null);
  end if;

  return jsonb_build_object('verified', true, 'expires_at', v_exp);
end;
$$;

comment on function public.admin_pin_session_status() is
  'Whether the caller holds a live PIN session grant. Read-only; used by the admin client to skip the PIN prompt after refresh or in a second tab. Non-admins always read verified:false.';

revoke all on function public.admin_pin_session_status() from public, anon;
grant execute on function public.admin_pin_session_status() to authenticated;

-- ----------------------------------------------------------------------------
-- 5. admin_pin_revoke_grant: end the caller's verification (logout, lock).
--    Deletes only the caller's own row; requires no PIN because ending
--    verification early is always safe. Audited like every PIN lifecycle act.
-- ----------------------------------------------------------------------------
create or replace function public.admin_pin_revoke_grant()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_had boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', true, 'revoked', false);
  end if;

  delete from public.admin_pin_grants where user_id = v_uid returning true into v_had;
  v_had := coalesce(v_had, false);

  if v_had then
    insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
    values (v_uid, 'admin.pin.grant_revoked', 'profile', v_uid, '{}'::jsonb);
  end if;

  return jsonb_build_object('ok', true, 'revoked', v_had);
end;
$$;

comment on function public.admin_pin_revoke_grant() is
  'Ends the caller''s PIN session grant (logout, manual lock). Own row only; safe to call with no grant (answers revoked:false). Audited when a grant actually ends.';

revoke all on function public.admin_pin_revoke_grant() from public, anon;
grant execute on function public.admin_pin_revoke_grant() to authenticated;

-- ----------------------------------------------------------------------------
-- 6. admin_rotate_token_secret: rotating the global secret ends every grant
--    too, matching its documented "signs every unlocked tab out at once".
-- ----------------------------------------------------------------------------
create or replace function public.admin_rotate_token_secret(p_pin_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  update public.app_settings
     set value = encode(extensions.gen_random_bytes(32), 'hex'),
         updated_at = now()
   where key = 'admin_token_secret';

  delete from public.admin_pin_grants;

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'admin.token_secret.rotate', 'app_settings', null, '{}'::jsonb);

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_rotate_token_secret(text) from public, anon;
grant execute on function public.admin_rotate_token_secret(text) to authenticated;

commit;
