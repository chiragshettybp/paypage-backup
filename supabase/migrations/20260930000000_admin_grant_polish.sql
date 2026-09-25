-- ============================================================================
-- Phase 17 — grant polish: close the Supabase default-privilege residue on
-- storefront_themes. 20260929000003_admin_security.sql §4a removed the
-- SELECT/INSERT/UPDATE/DELETE grants from `authenticated` ("SELECT kept for
-- reads") but every new table also inherits table-level TRUNCATE / REFERENCES /
-- TRIGGER from `alter default privileges`. Theme writes are RPC-only
-- (SECURITY DEFINER, is_admin()/PIN-guarded), so `authenticated` must end at
-- SELECT-only — consistent with admin_audit_log and reconciliation_findings.
-- `anon` gets nothing (theme data reaches the public storefront via the
-- creator_storefront config, never as a direct theme SELECT).
-- ============================================================================

revoke all on public.storefront_themes from anon, authenticated;
grant select on public.storefront_themes to authenticated;