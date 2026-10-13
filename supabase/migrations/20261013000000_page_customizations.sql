-- ============================================================================
-- PayPage — Per-entity Page Customizer
--
-- Adds: page_customizations (one row per owner x entity), an append-only
-- page_customization_versions history, a published-only public view, and the
-- page-assets storage bucket for cropped covers.
--
-- This is a SEPARATE system from creator_storefront. A row belongs to exactly
-- one product or session and stores presentation only — never price, status,
-- availability or entitlement. Every write goes through the
-- save-page-customization edge function (service role, config validated there);
-- the base table only grants SELECT to authenticated clients.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- page_customizations
-- ----------------------------------------------------------------------------
create table public.page_customizations (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  entity_type       text not null check (entity_type in ('product', 'session')),
  entity_id         uuid not null,
  schema_version    integer not null default 1,
  draft_config      jsonb,
  published_config  jsonb,
  draft_version     integer not null default 0,
  published_version integer not null default 0,
  status            text not null default 'draft' check (status in ('draft', 'published')),
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint page_customizations_owner_entity_key unique (owner_id, entity_type, entity_id)
);

comment on table public.page_customizations is
  'Per-entity page design (Digital Product or Session). Presentation only: sections, design tokens and an optional cover. Never authoritative price/availability. Written only by the save-page-customization edge function.';

comment on column public.page_customizations.draft_config is
  'Unpublished working copy (PageCustomizationConfig). Never served publicly.';
comment on column public.page_customizations.published_config is
  'Immutable snapshot served on the public detail page. Set only by a publish action.';

create index if not exists page_customizations_owner_idx on public.page_customizations (owner_id);
create index if not exists page_customizations_entity_idx
  on public.page_customizations (entity_type, entity_id);
create index if not exists page_customizations_published_idx
  on public.page_customizations (status)
  where status = 'published';

create trigger page_customizations_set_updated_at
  before update on public.page_customizations
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Entity integrity guard. The edge function verifies ownership, but this
-- trigger makes the invariant hold for EVERY writer (including future ones):
-- the referenced entity must exist and must belong to owner_id.
-- ----------------------------------------------------------------------------
create or replace function public.page_customizations_validate_entity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if new.entity_type = 'product' then
    select creator_id into v_owner from public.products where id = new.entity_id;
  elsif new.entity_type = 'session' then
    select creator_id into v_owner from public.sessions where id = new.entity_id;
  else
    raise exception 'page_customizations: invalid entity_type %', new.entity_type;
  end if;

  if v_owner is null then
    raise exception 'page_customizations: entity % % does not exist', new.entity_type, new.entity_id;
  end if;
  if v_owner <> new.owner_id then
    raise exception 'page_customizations: entity does not belong to owner';
  end if;
  return new;
end;
$$;

create trigger page_customizations_entity_guard
  before insert or update of entity_type, entity_id, owner_id on public.page_customizations
  for each row execute function public.page_customizations_validate_entity();

-- ----------------------------------------------------------------------------
-- page_customization_versions (append-only published history)
-- ----------------------------------------------------------------------------
create table public.page_customization_versions (
  id               uuid primary key default gen_random_uuid(),
  customization_id uuid not null references public.page_customizations (id) on delete cascade,
  version          integer not null,
  config           jsonb not null,
  created_at       timestamptz not null default now(),
  unique (customization_id, version)
);

comment on table public.page_customization_versions is
  'Append-only published snapshots, so a creator can restore an earlier design. Written only by the save-page-customization edge function.';

create index if not exists page_customization_versions_customization_idx
  on public.page_customization_versions (customization_id, version desc);

-- ----------------------------------------------------------------------------
-- Public view (published only; creator visible and not suspended)
-- security_invoker = false matches creator_storefront_public: the WHERE clause
-- is the whole gate, so anon only ever sees published configs of visible,
-- active creators.
-- ----------------------------------------------------------------------------
create or replace view public.page_customization_public
with (security_invoker = false) as
select
  c.entity_type,
  c.entity_id,
  c.published_config,
  c.published_version,
  c.published_at,
  c.updated_at
from public.page_customizations c
join public.profiles p on p.id = c.owner_id
where c.status = 'published'
  and c.published_config is not null
  and p.role = 'creator'
  and p.is_suspended = false
  and p.storefront_visible = true;

-- ----------------------------------------------------------------------------
-- RLS
-- ----------------------------------------------------------------------------
alter table public.page_customizations enable row level security;
alter table public.page_customization_versions enable row level security;

-- Owner (and admin) may READ. There is deliberately no insert/update/delete
-- policy or grant: writes are service-role only, through the edge function.
create policy "page_customizations_select_own"
  on public.page_customizations for select to authenticated
  using (owner_id = auth.uid());

create policy "page_customizations_admin_select"
  on public.page_customizations for select to authenticated
  using (public.is_admin());

create policy "page_customization_versions_select_own"
  on public.page_customization_versions for select to authenticated
  using (exists (
    select 1 from public.page_customizations c
    where c.id = customization_id and c.owner_id = auth.uid()
  ));

create policy "page_customization_versions_admin_select"
  on public.page_customization_versions for select to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- Storage: page-assets bucket (public read, owner manages own folder)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('page-assets', 'page-assets', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "page_assets_public_read"
  on storage.objects for select to public
  using (bucket_id = 'page-assets');

create policy "page_assets_owner_insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'page-assets' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "page_assets_owner_update"
  on storage.objects for update to authenticated
  using (bucket_id = 'page-assets' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "page_assets_owner_delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'page-assets' and (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- Grants
-- ----------------------------------------------------------------------------
grant select on public.page_customization_public to anon, authenticated;
grant select on public.page_customizations to authenticated;
grant select on public.page_customization_versions to authenticated;
grant all on public.page_customizations to service_role;
grant all on public.page_customization_versions to service_role;

commit;
