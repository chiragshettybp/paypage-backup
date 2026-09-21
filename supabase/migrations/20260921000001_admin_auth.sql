-- ============================================================================
-- PayPage — Admin Phase 1: admin authentication & authorization (Admin PIN)
--
--   1. Admin PIN credentials on `profiles` (hash only, never plaintext):
--        admin_pin_hash, admin_pin_set_at, admin_pin_last_changed_at.
--      Hash = bcrypt (`gen_salt('bf', 12)`). NOTE: docs originally specified
--      argon2id, but this Supabase Postgres 17 / pgcrypto 1.3 build ships
--      pgcrypto without Argon2 support (`gen_salt('argon2id')` raises
--      "Unknown salt algorithm"). bcrypt-12 is the strongest hash this build
--      supports and is verified live by the Phase 1 regression suite.
--   2. `admin_pin_history`: last 3 PIN hashes per admin (no-reuse rule).
--   3. `app_settings`: sealed key/value store for the HMAC token secret.
--      No grants and no RLS policies — reachable only by SECURITY DEFINER
--      functions, so the secret can never be returned by any API.
--   4. `platform_settings.admin_pin_expiry_minutes` (default 10).
--   5. `profiles` grants are re-scoped to explicit column lists so the PIN
--      hash columns can never be selected or updated via PostgREST, while the
--      existing creator read/update flows keep working.
--   6. Session-token RPCs (all SECURITY DEFINER, admin-gated):
--        admin_set_pin(p_pin, p_pin_token)          SEC WRITE (PIN to change)
--        admin_verify_access(p_pin)                 -> { ok, token, expires_at }
--        admin_check_pin_expiry(p_token)            read-only validity probe
--        admin_pin_status()                         read-only PIN state
--        admin_rotate_token_secret(p_pin_token)     SEC WRITE (rotate secret)
--        admin_token_valid(p_token)                 helper for later FIN RPCs
--      Token = base64url({sub, iat, exp}) + '.' + hmac_sha256 hex; stateless,
--      verified against the HMAC secret in app_settings.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Admin PIN credentials on profiles
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists admin_pin_hash text,
  add column if not exists admin_pin_set_at timestamptz,
  add column if not exists admin_pin_last_changed_at timestamptz;

comment on column public.profiles.admin_pin_hash is
  'bcrypt hash of the Admin PIN (bcrypt cost 12). Never plaintext, never selectable by API roles.';
comment on column public.profiles.admin_pin_set_at is
  'When the Admin PIN was first set.';
comment on column public.profiles.admin_pin_last_changed_at is
  'When the Admin PIN was last changed.';

-- ----------------------------------------------------------------------------
-- 2. PIN history (no reuse of the previous 3 PINs)
-- ----------------------------------------------------------------------------
create table if not exists public.admin_pin_history (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  admin_id uuid not null references public.profiles (id) on delete cascade,
  pin_hash text not null,
  created_at timestamptz not null default now()
);

comment on table public.admin_pin_history is
  'Previous Admin PIN hashes (last 3 kept) used to reject PIN reuse. No grants; definer-only.';

create index if not exists admin_pin_history_admin_seq_idx
  on public.admin_pin_history (admin_id, seq desc);

alter table public.admin_pin_history enable row level security;
revoke all on public.admin_pin_history from public, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Sealed settings store for the HMAC token secret
-- ----------------------------------------------------------------------------
create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

comment on table public.app_settings is
  'Sealed platform secrets (e.g. the admin token HMAC secret). No grants and no RLS policies; only SECURITY DEFINER functions may read.';

alter table public.app_settings enable row level security;
revoke all on public.app_settings from public, anon, authenticated, service_role;

insert into public.app_settings (key, value)
values ('admin_token_secret', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 4. PIN session TTL setting
-- ----------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists admin_pin_expiry_minutes integer not null default 10;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.platform_settings'::regclass
      and conname = 'platform_settings_admin_pin_expiry_check'
  ) then
    alter table public.platform_settings
      add constraint platform_settings_admin_pin_expiry_check
      check (admin_pin_expiry_minutes between 1 and 1440);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. profiles grants re-scoped to explicit columns (PIN columns sealed off)
--
--    Supabase seeds broad table-level privileges on public tables; the live
--    table granted ALL to anon/authenticated, which would expose the new PIN
--    hash columns. Revoke, then grant only the columns the app actually uses.
--    `service_role` keeps full access (server-only key used by edge functions).
-- ----------------------------------------------------------------------------
revoke all on public.profiles from public, anon, authenticated;

grant select (
  id, email, name, username, avatar_url, bio, social_links,
  phone, terms_accepted_at, payout_details,
  role, is_suspended, storefront_visible, created_at, updated_at
) on public.profiles to authenticated;

grant update (
  name, username, avatar_url, bio, social_links,
  phone, terms_accepted_at, payout_details, storefront_visible, updated_at
) on public.profiles to authenticated;

-- ----------------------------------------------------------------------------
-- 6. Token helpers (internal — execute revoked from every API role)
-- ----------------------------------------------------------------------------
create or replace function public.admin__b64url_encode(p_data text)
returns text
language sql
immutable
security definer
set search_path = public, extensions
as $$
  select translate(encode(convert_to(p_data, 'utf8'), 'base64'), E'+/=\n\r', '-_');
$$;

create or replace function public.admin__b64url_decode(p_data text)
returns text
language plpgsql
immutable
security definer
set search_path = public, extensions
as $$
declare
  v_std text;
  v_mod integer;
begin
  v_std := translate(p_data, E'-_ \n\r\t', '+/');
  v_mod := length(v_std) % 4;
  if v_mod = 1 then
    raise exception 'invalid_base64url' using errcode = '22023';
  elsif v_mod = 2 then
    v_std := v_std || '==';
  elsif v_mod = 3 then
    v_std := v_std || '=';
  end if;
  return convert_from(decode(v_std, 'base64'), 'utf8');
end;
$$;

create or replace function public.admin__issue_token(p_sub uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_secret text;
  v_ttl integer;
  v_now timestamptz := now();
  v_exp timestamptz;
  v_body text;
  v_sig text;
begin
  select value into v_secret from public.app_settings where key = 'admin_token_secret';
  if v_secret is null then
    raise exception 'token_secret_missing';
  end if;

  select coalesce(admin_pin_expiry_minutes, 10) into v_ttl
    from public.platform_settings where id = 1;
  v_ttl := greatest(1, coalesce(v_ttl, 10));
  v_exp := v_now + make_interval(mins => v_ttl);

  v_body := public.admin__b64url_encode(
    jsonb_build_object(
      'sub', p_sub::text,
      'iat', extract(epoch from v_now)::bigint,
      'exp', extract(epoch from v_exp)::bigint
    )::text
  );
  v_sig := encode(hmac(v_body, v_secret, 'sha256'), 'hex');

  return jsonb_build_object('token', v_body || '.' || v_sig, 'expires_at', v_exp);
end;
$$;

create or replace function public.admin__token_payload(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_secret text;
  v_dot integer;
  v_body text;
  v_sig text;
begin
  if p_token is null or position('.' in p_token) = 0 then
    return null;
  end if;

  v_dot := position('.' in p_token);
  v_body := substr(p_token, 1, v_dot - 1);
  v_sig := substr(p_token, v_dot + 1);

  select value into v_secret from public.app_settings where key = 'admin_token_secret';
  if v_secret is null then
    return null;
  end if;

  if v_sig <> encode(hmac(v_body, v_secret, 'sha256'), 'hex') then
    return null;
  end if;

  begin
    return public.admin__b64url_decode(v_body)::jsonb;
  exception when others then
    return null;
  end;
end;
$$;

revoke all on function public.admin__b64url_encode(text) from public, anon, authenticated, service_role;
revoke all on function public.admin__b64url_decode(text) from public, anon, authenticated, service_role;
revoke all on function public.admin__issue_token(uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin__token_payload(text) from public, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6a. Token validator — used by later FIN/SEC RPCs and by admin_set_pin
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
begin
  if public.is_admin() is not true then
    return false;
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

revoke all on function public.admin_token_valid(text) from public, anon;
grant execute on function public.admin_token_valid(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6b. PIN state (read-only)
-- ----------------------------------------------------------------------------
create or replace function public.admin_pin_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_profile public.profiles%rowtype;
  v_ttl integer;
  v_failed integer;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();

  select coalesce(admin_pin_expiry_minutes, 10) into v_ttl
    from public.platform_settings where id = 1;

  select count(*) into v_failed
    from public.admin_audit_log
    where actor_id = auth.uid()
      and action = 'admin.pin.verify_failed'
      and created_at > now() - interval '1 minute';

  return jsonb_build_object(
    'pin_set', (v_profile.admin_pin_hash is not null),
    'set_at', v_profile.admin_pin_set_at,
    'last_changed_at', v_profile.admin_pin_last_changed_at,
    'expiry_minutes', coalesce(v_ttl, 10),
    'failed_attempts', v_failed,
    'rate_limited', v_failed >= 5
  );
end;
$$;

revoke all on function public.admin_pin_status() from public, anon;
grant execute on function public.admin_pin_status() to authenticated;

create or replace function public.admin_check_pin_expiry(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_pin_set boolean;
  v_payload jsonb;
  v_exp timestamptz;
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select (admin_pin_hash is not null) into v_pin_set
    from public.profiles where id = auth.uid();
  v_pin_set := coalesce(v_pin_set, false);

  v_payload := public.admin__token_payload(p_token);
  if v_payload is null then
    return jsonb_build_object('valid', false, 'pin_set', v_pin_set, 'expires_at', null);
  end if;

  v_exp := to_timestamp(coalesce((v_payload ->> 'exp')::bigint, 0));

  return jsonb_build_object(
    'valid',
    (coalesce(v_payload ->> 'sub', '') = auth.uid()::text and v_exp > now()),
    'pin_set', v_pin_set,
    'expires_at', v_exp
  );
end;
$$;

revoke all on function public.admin_check_pin_expiry(text) from public, anon;
grant execute on function public.admin_check_pin_expiry(text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6c. Set / change PIN — SEC WRITE (current PIN token required to change)
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_pin(p_pin text, p_pin_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_existing text;
  v_new_hash text;
  v_reused boolean;
begin
  if public.is_admin() is not true or v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin_format');
  end if;

  select admin_pin_hash into v_existing from public.profiles where id = v_uid;

  -- Changing an existing PIN is a SEC WRITE: a valid, unexpired PIN token is
  -- required. The very first PIN (bootstrap) needs only admin identity.
  if v_existing is not null and public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select exists (
    select 1
    from (
      select pin_hash
      from public.admin_pin_history
      where admin_id = v_uid
      order by seq desc
      limit 3
    ) h
    where h.pin_hash is not null
      and crypt(p_pin, h.pin_hash) = h.pin_hash
  ) into v_reused;

  if v_reused then
    return jsonb_build_object('ok', false, 'error', 'pin_reused');
  end if;

  v_new_hash := crypt(p_pin, gen_salt('bf', 12));

  update public.profiles
     set admin_pin_hash = v_new_hash,
         admin_pin_set_at = coalesce(admin_pin_set_at, now()),
         admin_pin_last_changed_at = now()
   where id = v_uid;

  insert into public.admin_pin_history (admin_id, pin_hash)
  values (v_uid, v_new_hash);

  delete from public.admin_pin_history
   where admin_id = v_uid
     and id not in (
       select id from public.admin_pin_history
       where admin_id = v_uid
       order by seq desc
       limit 3
     );

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (
    v_uid, 'admin.pin.set', 'profile', v_uid,
    jsonb_build_object('changed', v_existing is not null)
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_set_pin(text, text) from public, anon;
grant execute on function public.admin_set_pin(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 6d. Verify PIN -> issue a short-lived signed token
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
-- 6e. Rotate the token HMAC secret — SEC WRITE (invalidates all tokens)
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

  insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'admin.token_secret.rotate', 'app_settings', null, '{}'::jsonb);

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_rotate_token_secret(text) from public, anon;
grant execute on function public.admin_rotate_token_secret(text) to authenticated;

commit;
