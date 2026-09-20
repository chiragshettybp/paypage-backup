-- ============================================================================
-- Migrate #0011: Featured & Bestseller marketing tags for products and sessions
-- ============================================================================
--
-- Creators can mark their digital products and 1:1 sessions as "Featured" and
-- / or "Bestseller" (both optional and independent). The public storefront and
-- the storefront preview sort tagged items first (Featured → Bestseller →
-- created_at DESC) and render a badge on the card.
--
-- The tags are display-only marketing metadata:
--   * they never affect fees, orders, bookings, or the ledger,
--   * owner RLS policies already cover the new columns (no policy changes),
--   * public read policies already expose published/active rows a buyer may see.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- products
-- ----------------------------------------------------------------------------
alter table public.products
  add column if not exists is_featured   boolean not null default false,
  add column if not exists is_bestseller boolean not null default false;

create index if not exists products_creator_tags_idx
  on public.products (creator_id)
  where (is_featured = true or is_bestseller = true);

create index if not exists products_status_featured_idx
  on public.products (status, is_featured desc);

comment on column public.products.is_featured is
  'Creator-managed marketing tag. Storefront sort precedence: featured, then bestseller, then newest.';
comment on column public.products.is_bestseller is
  'Creator-managed marketing tag. Storefront sort precedence: featured, then bestseller, then newest.';

-- ----------------------------------------------------------------------------
-- sessions
-- ----------------------------------------------------------------------------
alter table public.sessions
  add column if not exists is_featured   boolean not null default false,
  add column if not exists is_bestseller boolean not null default false;

create index if not exists sessions_creator_tags_idx
  on public.sessions (creator_id)
  where (is_featured = true or is_bestseller = true);

create index if not exists sessions_status_featured_idx
  on public.sessions (status, is_featured desc);

comment on column public.sessions.is_featured is
  'Creator-managed marketing tag. Storefront sort precedence: featured, then bestseller, then newest.';
comment on column public.sessions.is_bestseller is
  'Creator-managed marketing tag. Storefront sort precedence: featured, then bestseller, then newest.';

-- Existing table-level grants cover the new columns (grant on table, not column).

commit;