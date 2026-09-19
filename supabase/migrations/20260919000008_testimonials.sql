-- ============================================================================
-- Migration 0008: Testimonials (+ storefront component evolution)
--
-- Part of the Stitch-exact storefront rebuild (docs/STOREFRONT_REBUILD_PLAN.md).
-- The single-row `creator_storefront` config system already shipped in 0002 is
-- KEPT and EVOLVED in place (no parallel config table -- rule: one storefront
-- architecture). Its `config` jsonb gains the new component model, which is a
-- pure client-side (type) change; jsonb needs no column migration.
--
-- The one genuinely-new datastore the Stitch design requires -- customer
-- testimonials (the pinned "read more / show all" carousel with anonymous
-- public read, mirroring the reference) -- does not exist yet)Skip anywhere and
-- is added here:
--   * public.testimonials table
--   * owner-managed RLS (creator_own read/write; admin all)
--   * anonymous/public read limited to published testimonials of publicly
--     visible creators (reuses the security-definer helper from 0007)
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) testimonials
-- ----------------------------------------------------------------------------
create table if not exists public.testimonials (
  id                 uuid primary key default gen_random_uuid(),
  creator_id         uuid not null references public.profiles (id) on delete cascade,
  customer_name      text not null,
  customer_designation text,
  content            text not null,
  rating             numeric(2,1) check (rating >= 0 and rating <= 5),
  is_pinned          boolean not null default false,
  is_published       boolean not null default false,
  position           integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.testimonials is
  'Storefront customer testimonials (Stitch reel). Display data only - never financial.';

comment on column public.testimonials.is_pinned is
  'Pinned testimonials render first in the public carousel ("PINNED" indicator).';

-- ----------------------------------------------------------------------------
-- 2) RLS (owner + admin; anonymous read limited to published & public creators)
-- ----------------------------------------------------------------------------
alter table public.testimonials enable row level security;

create policy "testimonials_owner_all"
  on public.testimonials for all to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy "testimonials_admin_all"
  on public.testimonials for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "testimonials_public_read"
  on public.testimonials for select to anon, authenticated
  using (
    is_published = true
    and public.is_creator_public(creator_id)
  );

-- ----------------------------------------------------------------------------
-- 3) Grants
-- ----------------------------------------------------------------------------
grant select on public.testimonials to anon, authenticated;
grant select, insert, update, delete on public.testimonials to authenticated;
grant all on public.testimonials to service_role;

-- ----------------------------------------------------------------------------
-- 4) Realtime (published testimonials reflect instantly on public page)
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table public.testimonials;

commit;
