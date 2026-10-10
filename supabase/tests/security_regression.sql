-- ============================================================================
-- PayPage security regression — distributed rate limiter (check_rate_limit)
--
-- Run against a STAGING project (never production) with the env-gated runner:
--   SUPABASE_PROJECT_REF=<staging-ref> node supabase/tests/run-regression.mjs supabase/tests/security_regression.sql
--
-- Verifies: allow-up-to-limit then block, Retry-After on block, key + bucket
-- isolation, SHA-256 (not plaintext) identifier storage, and that anon /
-- authenticated cannot call the RPC while service_role can.
-- Uses random keys so repeated runs never collide.
-- ============================================================================

with base as (
  select encode(extensions.gen_random_bytes(8), 'hex') as kx,
         encode(extensions.gen_random_bytes(8), 'hex') as ky
),
calls as materialized (
  select public.check_rate_limit('sec_rl_reg', (select kx from base), 3, 3600) as r
  from generate_series(1, 5) g
),
allowed as materialized (
  select
    count(*) filter (where (r ->> 'ok')::boolean) as n_allowed,
    count(*) filter (where not (r ->> 'ok')::boolean and coalesce((r ->> 'retry_after')::int, 0) > 0) as n_blocked_with_retry
  from calls
),
iso_key as (
  select public.check_rate_limit('sec_rl_reg', (select ky from base), 3, 3600) as r
),
iso_bucket as (
  select public.check_rate_limit('sec_rl_other_bucket', (select kx from base), 3, 3600) as r
)
select 'rl_allows_up_to_limit' as n, ((select n_allowed from allowed) = 3) as ok
union all
select 'rl_blocks_over_limit', ((select n_allowed from allowed) = 3 and (select count(*) from calls where not (r ->> 'ok')::boolean) = 2)
union all
select 'rl_blocked_sends_retry_after', ((select n_blocked_with_retry from allowed) = 2)
union all
select 'rl_key_isolated', ((select (r ->> 'ok')::boolean from iso_key))
union all
select 'rl_bucket_isolated', ((select (r ->> 'ok')::boolean from iso_bucket))
union all
select 'rl_stores_hash_not_plaintext',
  ((select count(*) from public.security_rate_limits s
     where s.bucket = 'sec_rl_reg' and s.key_hash = (select kx from base)) = 0)
union all
select 'rl_stores_sha256_hash',
  ((select count(*) from public.security_rate_limits s
     where s.bucket = 'sec_rl_reg'
       and s.key_hash = encode(extensions.digest((select kx from base), 'sha256'), 'hex')) >= 1)
union all
select 'rl_revoked_from_anon',
  (not has_function_privilege('anon', 'public.check_rate_limit(text,text,int,int)', 'EXECUTE'))
union all
select 'rl_revoked_from_authenticated',
  (not has_function_privilege('authenticated', 'public.check_rate_limit(text,text,int,int)', 'EXECUTE'))
union all
select 'rl_granted_to_service_role',
  (has_function_privilege('service_role', 'public.check_rate_limit(text,text,int,int)', 'EXECUTE'))
