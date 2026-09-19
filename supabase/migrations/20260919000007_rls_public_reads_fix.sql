-- ============================================================================
-- Fix #0007: Anonymous (anon) users cannot see any published products/sessions
-- ============================================================================
--
-- Root cause (confirmed via live anon REST diagnostics):
--   The public-read RLS policies on products / sessions / session_slots use:
--       exists (select 1 from public.profiles p where ...)
--   In PostgreSQL, RLS is applied to that subquery too. `profiles` has NO
--   select policy for `anon` (only `authenticated` via profiles_own_read), so
--   for anonymous users the subquery returns zero rows -> EXISTS is always
--   false -> NO products/sessions are ever visible to anon, even when the
--   creator's storefront is published and storefront_visible = true.
--
--   The profile_storefront / creator_storefront_public views still return rows
--   because they are security_definer (non security_invoker) and bypass RLS,
--   which is why the profile loads but the product list stays empty.
--
-- Fix:
--   1) Add a SECURITY DEFINER helper public.is_creator_public(uid uuid) that
--      checks the creator profile bypassing RLS.
--   2) Rewrite the 3 public-read policies to call that function instead of
--      querying profiles directly.
-- ============================================================================

-- --- 1) SECURITY DEFINER helper (runs as owner, bypasses RLS on profiles) ----
create or replace function public.is_creator_public(check_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = check_id
      and p.role = 'creator'
      and p.is_suspended = false
      and p.storefront_visible = true
  );
$$;

revoke all on function public.is_creator_public(uuid) from public;
grant execute on function public.is_creator_public(uuid) to anon, authenticated;

-- --- 2) Rewrite public-read policies to use the helper ------------------------

drop policy if exists "products_public_read"      on public.products;
drop policy if exists "sessions_public_read"      on public.sessions;
drop policy if exists "session_slots_public_read" on public.session_slots;

create policy "products_public_read"
  on public.products for select to anon, authenticated
  using (
    status = 'published'
    and public.is_creator_public(creator_id)
  );

create policy "sessions_public_read"
  on public.sessions for select to anon, authenticated
  using (
    status = 'active'
    and public.is_creator_public(creator_id)
  );

create policy "session_slots_public_read"
  on public.session_slots for select to anon, authenticated
  using (
    status = 'available'
    and exists (
      select 1 from public.sessions s
      where s.id = session_id
        and s.status = 'active'
        and public.is_creator_public(s.creator_id)
    )
  );
