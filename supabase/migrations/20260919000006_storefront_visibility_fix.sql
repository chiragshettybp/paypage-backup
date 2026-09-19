-- ============================================================================
-- PayPage — Storefront Visibility Fix
--
-- The profile_storefront view was missing the storefront_visible = true check,
-- which caused inconsistency with RLS policies on products/sessions.
-- This fixes public storefront visibility for anonymous users.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Fix profile_storefront view to include storefront_visible check
-- ----------------------------------------------------------------------------
drop view if exists public.profile_storefront;

create or replace view public.profile_storefront
with (security_invoker = false) as
select
  id, username, name, avatar_url, bio, social_links, storefront_visible
from public.profiles
where role = 'creator'
  and is_suspended = false
  and storefront_visible = true;

-- ----------------------------------------------------------------------------
-- Grants
-- ----------------------------------------------------------------------------
grant select on public.profile_storefront to anon, authenticated;

commit;