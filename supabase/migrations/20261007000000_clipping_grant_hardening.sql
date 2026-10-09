-- Align the hosted database's grants with the state the suites assert.
--
-- Supabase's project default privileges
--   alter default privileges ... grant all on tables to anon, authenticated, service_role;
--   alter default privileges ... grant execute on functions to anon, authenticated, service_role;
-- hand every newly created object broad grants for `authenticated` at CREATE
-- time. The clipping migrations revoke the clip_* tables explicitly, but
-- `public.ledger_entries` (created by init.sql, which only ever granted
-- SELECT) and the three checklist helpers (whose migrations revoked only
-- `public, anon`) kept the default-derived grants on the hosted database.
-- The local clippg container never had default privileges, so it - and every
-- regression suite - sees only the explicit grants:
--
--   ledger_entries           -> authenticated: SELECT only
--   clip_*checklist helpers  -> authenticated: no EXECUTE
--
-- This file removes the extras on the hosted side. It changes no behaviour:
-- every ledger write already runs inside the SECURITY DEFINER money RPCs and
-- every checklist helper is called only from SECURITY DEFINER admin RPCs
-- (whose calls execute as the function owner), and no client code invokes
-- them directly.

revoke insert, update, delete, truncate, references, trigger
  on public.ledger_entries
  from authenticated, anon;

revoke execute on function
  public.clip_apply_checklist(uuid, jsonb, text[]),
  public.clip_checklist_is_valid(jsonb, text[]),
  public.clip_checklist_outcome(jsonb, text[])
  from authenticated, anon;
