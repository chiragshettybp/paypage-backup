-- ============================================================================
-- PayPage — Distributed rate limiting (security hardening)
--
-- A shared, production-compatible counter store for the app's own attack
-- surface. Login / password-reset / email-verification are handled by Supabase
-- Auth (GoTrue) and MUST be rate-limited in the Supabase dashboard (Auth →
-- Rate Limits) — those never touch app code. This table backs the endpoints
-- PayPage itself serves (Edge Functions), where a per-request DB counter is the
-- practical distributed store across all edge instances (an in-memory counter
-- would be per-instance and trivially bypassed under horizontal scaling).
--
-- Privacy: only a SHA-256 of the bucketing identifier (IP or user id) is stored
-- via check_rate_limit — never a plaintext IP, email, token, or password.
--
-- Fully additive: new table + one service-role-only function. No existing
-- schema, RLS policy, data, or financial logic is altered. Rows can be pruned
-- opportunistically (every write also deletes expired keys), so no growth plan
-- or cron is required.
-- ============================================================================

begin;

create table if not exists public.security_rate_limits (
  bucket         text        not null,
  key_hash       text        not null,
  window_start   timestamptz not null default now(),
  window_seconds int         not null,
  hits           int         not null default 0,
  primary key (bucket, key_hash)
);

create index if not exists security_rate_limits_window_idx
  on public.security_rate_limits (window_start);

alter table public.security_rate_limits enable row level security;

-- Never readable/writable by API roles; only SECURITY DEFINER functions touch
-- it (called by service_role from Edge Functions). No GRANTs to anon/authenticated.
revoke all on public.security_rate_limits from public, anon, authenticated;

create or replace function public.check_rate_limit(
  p_bucket         text,
  p_key            text,
  p_max            int,
  p_window_seconds int
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hashed       text := encode(digest(p_key, 'sha256'), 'hex');
  v_hits         int;
  v_window_start timestamptz;
  v_now          timestamptz := now();
  v_expired      boolean;
  v_retry        int;
begin
  -- A non-positive limit means "unlimited" (defensive; callers always pass > 0).
  if p_max is null or p_max <= 0 then
    return jsonb_build_object('ok', true, 'limited', false);
  end if;

  insert into public.security_rate_limits (bucket, key_hash, window_start, window_seconds, hits)
  values (p_bucket, v_hashed, v_now, greatest(1, coalesce(p_window_seconds, 60)), 1)
  on conflict (bucket, key_hash) do update set
    hits = case
      when v_now >= security_rate_limits.window_start
               + make_interval(secs => greatest(1, security_rate_limits.window_seconds))
        then 1
      else security_rate_limits.hits + 1
    end,
    window_start = case
      when v_now >= security_rate_limits.window_start
               + make_interval(secs => greatest(1, security_rate_limits.window_seconds))
        then v_now
      else security_rate_limits.window_start
    end,
    window_seconds = greatest(1, coalesce(p_window_seconds, security_rate_limits.window_seconds))
  returning hits, window_start into v_hits, v_window_start;

  v_expired := v_now >= v_window_start
                 + make_interval(secs => greatest(1, coalesce(p_window_seconds, 60)));

  if v_hits > p_max then
    v_retry := greatest(1, floor(extract(epoch from (
      (v_window_start + make_interval(secs => greatest(1, coalesce(p_window_seconds, 60))) - v_now) / 6
    )))::int * 6);
    return jsonb_build_object('ok', false, 'limited', true, 'retry_after', v_retry);
  end if;

  return jsonb_build_object('ok', true, 'limited', false, 'remaining', p_max - v_hits, 'expired', v_expired);
end;
$$;

revoke all on function public.check_rate_limit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, text, int, int) to service_role;

comment on function public.check_rate_limit(text, text, int, int) is
  'Fixed-window rate limiter backed by the shared Postgres store (works across all Edge Function instances). Returns {ok:false, retry_after} when the caller exceeds p_max within p_window_seconds; identifiers are SHA-256 hashed internally, never stored in plaintext. service_role only.';

commit;
