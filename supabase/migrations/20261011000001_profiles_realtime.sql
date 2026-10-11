-- ============================================================================
-- PayPage — realtime: publish `profiles` for admin surfaces (D-006)
--
-- Context : Batch 5 regression found creator-status changes (suspension,
--   storefront visibility, role) never reached an already-open admin screen.
--   The client registry in `src/features/admin/lib/invalidation.ts` was
--   missing `profiles` AND the table was never added to the
--   `supabase_realtime` publication, so even a corrected subscription would
--   receive no events.
--
-- Fix    : add `profiles` to the publication, guarded the same way the
--   existing migrations do (no error if already present). RLS still applies
--   to realtime delivery, so admin-only reads stay admin-only.
--
-- Safety : additive, idempotent, no data mutation, no policy change.
-- ============================================================================

begin;

do $pub$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end
$pub$;

commit;
