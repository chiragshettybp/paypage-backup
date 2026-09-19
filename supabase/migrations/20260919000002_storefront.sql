-- ============================================================================
-- PayPage — Creator Storefront (Phase 2 storefront additions)
--
-- Adds: creator_storefront config table + owner RLS, a public storefront
-- view (published only, visible creators only), and a storefront-images
-- storage bucket for hero/background images.
--
-- Config lives in config jsonb (validated by the save-storefront edge
-- function, which is the only writer beside the owner via RLS).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- creator_storefront
-- ----------------------------------------------------------------------------
create table public.creator_storefront (
  creator_id   uuid primary key references public.profiles (id) on delete cascade,
  config       jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  published_at timestamptz,
  updated_at   timestamptz not null default now()
);

comment on table public.creator_storefront is
  'Per-creator public storefront theme/display config. Display data only — never financial data.';

comment on column public.creator_storefront.config is
  'StorefrontConfig jsonb { heroTitle, tagline, accentColor, backgroundUrl, bannerText, showProducts, showSessions }. Validated by the save-storefront edge function.';

create index if not exists creator_storefront_published_idx on public.creator_storefront (is_published);

create trigger creator_storefront_set_updated_at
  before update on public.creator_storefront
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Public storefront view (published + visible creators only)
-- security_invoker = false matches the profile_storefront convention: the
-- view is queried with the owner's rights, and the WHERE clause enforces
-- visibility so only safe, published rows are ever exposed to anon.
-- ----------------------------------------------------------------------------
create or replace view public.creator_storefront_public
with (security_invoker = false) as
select
  c.creator_id,
  c.config,
  c.is_published,
  c.published_at,
  c.updated_at
from public.creator_storefront c
join public.profiles p on p.id = c.creator_id
where c.is_published = true
  and p.role = 'creator'
  and p.is_suspended = false
  and p.storefront_visible = true;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table public.creator_storefront enable row level security;

create policy "creator_storefront_own_all"
  on public.creator_storefront for all to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy "creator_storefront_admin_all"
  on public.creator_storefront for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- Storage: storefront-images bucket (public read, owner manages own folder)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('storefront-images', 'storefront-images', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do nothing;

create policy "storefront_images_public_read"
  on storage.objects for select to public
  using (bucket_id = 'storefront-images');

create policy "storefront_images_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'storefront-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "storefront_images_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'storefront-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "storefront_images_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'storefront-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- Grants
-- ----------------------------------------------------------------------------
grant select on public.creator_storefront_public to anon, authenticated;
grant select, insert, update, delete on public.creator_storefront to authenticated;
grant all on public.creator_storefront to service_role;

commit;