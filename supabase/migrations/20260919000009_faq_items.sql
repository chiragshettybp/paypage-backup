-- ============================================================================
-- Migration 0009: FAQ items (storefront component evolution - Stitch accordion)
--
-- Part of the Stitch-exact storefront rebuild (docs/STOREFRONT_REBUILD_PLAN.md).
-- The single-row `creator_storefront` config system shipped in 0002 is KEPT and
-- EVOLVED in place (no parallel config table): its `config` jsonb gains the faq
-- section's component model, which is a pure client-side (type) change - jsonb
-- needs no column migration (same architecture decision as 0008 testimonials).
--
-- The one genuinely-new datastore the Stitch design requires - owner-authored,
-- ordered, published FAQ questions that render as a public accordion - is added
-- here:
--   * public.faq_items table
--   * owner-managed RLS (creator_own read/write; admin all)
--   * anonymous/public read limited to published FAQ of publicly-visible
--     creators (reuses the security-definer helper from 0007)
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) faq_items
-- ----------------------------------------------------------------------------
create table if not exists public.faq_items (
  id           uuid primary key default gen_random_uuid(),
  creator_id   uuid not null references public.profiles (id) on delete cascade,
  question     text not null,
  answer       text not null,
  is_published boolean not null default false,
  position     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.faq_items is
  'Storefront FAQ accordion rows. Display data only - never financial.';

comment on column public.faq_items.position is
  'FAQ rows render top-to-bottom in position order (owner reorderable).';

-- ----------------------------------------------------------------------------
-- 2) RLS (owner + admin; anonymous read limited to published & public creators)
-- ----------------------------------------------------------------------------
alter table public.faq_items enable row level security;

create policy "faq_items_owner_all"
  on public.faq_items for all to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy "faq_items_admin_all"
  on public.faq_items for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "faq_items_public_read"
  on public.faq_items for select to anon, authenticated
  using (
    is_published = true
    and public.is_creator_public(creator_id)
  );

-- ----------------------------------------------------------------------------
-- 3) Grants
-- ----------------------------------------------------------------------------
grant select on public.faq_items to anon, authenticated;
grant select, insert, update, delete on public.faq_items to authenticated;
grant all on public.faq_items to service_role;

-- ----------------------------------------------------------------------------
-- 4) Realtime (published FAQ reflect instantly on public page)
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table public.faq_items;

commit;
