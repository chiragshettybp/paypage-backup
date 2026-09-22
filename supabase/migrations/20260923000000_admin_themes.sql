-- ============================================================================
-- PayPage — Admin Phase 7: Theme Library & creative workspace
--
-- (adminphase §10, architecture §18.3)
--
-- Greenfield `storefront_themes` table: a theme is a StorefrontConfig-shaped
-- blob (theme tokens + optional component template) that creators can apply to
-- their own storefront. The admin theme composer is the real storefront
-- builder in "theme mode" — the working copy lives in `storefront_themes.
-- theme_config` instead of `creator_storefront`, and publishes via
-- `admin_save_theme` / `admin_publish_theme`.
--
-- RPCs:
--   admin_themes(...)                 READ  — searchable/status-filterable list
--                                                (+ used_by derived count)
--   get_storefront_theme(p_id)        READ  — admin any status / creator published
--   admin_save_theme(...)             SEC   — insert draft or update (PIN + audit)
--   admin_duplicate_theme(p_id, ..)   SEC   — new draft copy (PIN + audit)
--   admin_publish_theme(p_id, ..)     SEC   — draft|archived -> published (PIN + audit)
--   admin_set_theme_status(p_id, ..)  SEC   — any status move (PIN + audit)
--   list_published_themes()           READ  — creators list for the apply modal
--   creator_apply_theme(p_theme_id)   WRITE — copy-on-apply whitelist (owner-only)
--
-- Copy-on-apply: `creator_apply_theme` copies ONLY the whitelisted theming
-- fields (`config.theme` tokens + derived `accentColor`) into the CALLER's own
-- `creator_storefront`; it never mutates the source theme, never touches other
-- creators, and never writes components/content/socials/account data. The
-- source theme's published copy stays untouched and archiving it later leaves
-- every already-applied creator storefront intact (values were copied).
--
-- `theme_config` is validated server-side by `_admin_validate_theme_config`,
-- which mirrors the exact rules of the `save-storefront` edge function
-- (STOREFRONT_LIMITS lengths, COMPONENT_KINDS whitelist, 16 hex color tokens,
-- contentType ∈ products|grid, own-storefront-images backgroundUrl). Unlike
-- the edge function (which silently normalizes), the theme path REJECTS
-- invalid configs (`{ok:false, errors:[...]}`) so the workspace can surface
-- inline save/validate errors (adminphase §10 acceptance #3).
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. Internal validation helpers (never granted to API roles)
-- ----------------------------------------------------------------------------

create or replace function public._admin_theme_str(p_value text, p_max integer)
returns text language sql immutable set search_path = public as $$
  select left(btrim(coalesce(p_value, '')), p_max);
$$;

create or replace function public._admin_theme_hex(p_value text)
returns boolean language sql immutable set search_path = public as $$
  select p_value ~ '^#[0-9a-fA-F]{6}$';
$$;

comment on function public._admin_theme_str(text, integer) is
  'Internal helper: trim + slice a theme string field to its storefront limit. Not API-callable (revoked).';
comment on function public._admin_theme_hex(text) is
  'Internal helper: strict #rrggbb hex check matching save-storefront ACCENT_COLOR_RE. Not API-callable (revoked).';

create or replace function public._admin_validate_theme_config(p_config jsonb)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_errors text[] := '{}';
  v_config jsonb;
  v_theme jsonb;
  v_theme_out jsonb := '{}'::jsonb;
  v_components jsonb;
  v_components_out jsonb := '[]'::jsonb;
  v_entry jsonb;
  v_kind text;
  v_visible boolean;
  v_card jsonb;
  v_badges jsonb;
  v_badge jsonb;
  v_text jsonb;
  v_button jsonb;
  v_cta jsonb;
  v_key text;
  v_color_keys text[] := array[
    'headerBackground','headerText','pageBackground','primaryText','secondaryText',
    'accent','buttonBackground','buttonText','cardBackground','cardBorder',
    'badgeBackground','badgeText','tabActiveBackground','tabActiveText',
    'tabInactiveBackground','tabInactiveText'
  ];
  v_content_type text;
begin
  if p_config is null or jsonb_typeof(p_config) <> 'object' then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('theme_config must be a JSON object'));
  end if;

  v_config := '{}'::jsonb;

  -- --- scalar string fields (mirror STOREFRONT_LIMITS) ---------------------
  if p_config ? 'heroTitle' and jsonb_typeof(p_config -> 'heroTitle') <> 'string' then
    v_errors := array_append(v_errors, 'heroTitle must be a string');
  end if;
  v_config := jsonb_set(v_config, '{heroTitle}',
    to_jsonb(public._admin_theme_str(p_config ->> 'heroTitle', 60)));

  if p_config ? 'tagline' and jsonb_typeof(p_config -> 'tagline') <> 'string' then
    v_errors := array_append(v_errors, 'tagline must be a string');
  end if;
  v_config := jsonb_set(v_config, '{tagline}',
    to_jsonb(public._admin_theme_str(p_config ->> 'tagline', 140)));

  if p_config ? 'bannerText' and jsonb_typeof(p_config -> 'bannerText') <> 'string' then
    v_errors := array_append(v_errors, 'bannerText must be a string');
  end if;
  v_config := jsonb_set(v_config, '{bannerText}',
    to_jsonb(public._admin_theme_str(p_config ->> 'bannerText', 120)));

  -- legacy accentColor: must be a valid hex when present (strict)
  if p_config ? 'accentColor'
     and (jsonb_typeof(p_config -> 'accentColor') <> 'string'
          or not public._admin_theme_hex(p_config ->> 'accentColor')) then
    v_errors := array_append(v_errors, 'accentColor must be a hex color like #f5a623');
  end if;
  v_config := jsonb_set(v_config, '{accentColor}',
    to_jsonb(p_config ->> 'accentColor'));

  -- backgroundUrl: null or an https storefront-images object URL
  if (p_config -> 'backgroundUrl')::text <> 'null' then
    if jsonb_typeof(p_config -> 'backgroundUrl') <> 'string' then
      v_errors := array_append(v_errors, 'backgroundUrl must be null or a string');
    elsif not (p_config ->> 'backgroundUrl' ~ '^https://[^/]+/storage/v1/object/public/storefront-images/[^@]{1,2000}$') then
      v_errors := array_append(v_errors, 'backgroundUrl must be an https storefront-images object URL');
    end if;
  end if;
  v_config := jsonb_set(v_config, '{backgroundUrl}', p_config -> 'backgroundUrl');

  -- show* toggles (boraders default true when absent, error when non-boolean)
  foreach v_key in array array['showProducts','showSessions','showTestimonials']
  loop
    if p_config ? v_key and jsonb_typeof(p_config -> v_key) <> 'boolean' then
      v_errors := array_append(v_errors, v_key || ' must be a boolean');
      v_config := jsonb_set(v_config, array[v_key], 'true'::jsonb);
    else
      v_config := jsonb_set(v_config, array[v_key],
        coalesce(p_config -> v_key, 'true'::jsonb));
    end if;
  end loop;

  -- --- theme tokens (mirror THEME_FALLBACK / themeVars.ts) ------------------
  v_theme := p_config -> 'theme';
  if v_theme is null or jsonb_typeof(v_theme) <> 'object' then
    v_errors := array_append(v_errors, 'theme must be an object');
    return jsonb_build_object('ok', false, 'errors', to_jsonb(v_errors));
  end if;

  foreach v_key in array v_color_keys
  loop
    if not (v_theme ? v_key)
       or jsonb_typeof(v_theme -> v_key) <> 'string'
       or not public._admin_theme_hex(v_theme ->> v_key) then
      v_errors := array_append(v_errors, 'theme.' || v_key || ' must be a hex color like #f5a623');
      continue;
    end if;
    v_theme_out := jsonb_set(v_theme_out, array[v_key], to_jsonb(v_theme ->> v_key));
  end loop;

  if jsonb_typeof(v_theme -> 'fontFamily') <> 'string'
     or btrim(coalesce(v_theme ->> 'fontFamily', '')) = '' then
    v_errors := array_append(v_errors, 'theme.fontFamily must be a non-empty string');
    v_theme_out := jsonb_set(v_theme_out, '{fontFamily}',
      to_jsonb('Inter, ui-sans-serif, system-ui, sans-serif'));
  else
    v_theme_out := jsonb_set(v_theme_out, '{fontFamily}',
      to_jsonb(public._admin_theme_str(v_theme ->> 'fontFamily', 80)));
  end if;

  v_content_type := v_theme ->> 'contentType';
  if v_content_type is null then
    v_content_type := 'products';
  elsif v_content_type not in ('products', 'grid') then
    v_errors := array_append(v_errors, 'theme.contentType must be products or grid');
    v_content_type := 'products';
  end if;
  v_theme_out := jsonb_set(v_theme_out, '{contentType}', to_jsonb(v_content_type));

  v_config := jsonb_set(v_config, '{theme}', v_theme_out);

  -- --- components (mirror COMPONENT_KINDS + per-kind fields) ----------------
  v_components := p_config -> 'components';
  if v_components is not null and jsonb_typeof(v_components) <> 'array' then
    v_errors := array_append(v_errors, 'components must be an array');
    v_components := null;
  end if;

  if v_components is not null then
    for v_entry in select * from jsonb_array_elements(v_components)
    loop
      if jsonb_typeof(v_entry) <> 'object' then
        v_errors := array_append(v_errors, 'components entries must be objects');
        continue;
      end if;

      v_kind := v_entry ->> 'kind';
      if v_kind is null or v_kind not in (
        'profile','stats','badges','testimonials','categories','products','sessions',
        'custom_card','text','button','testimonial_cta','faq','footer'
      ) then
        v_errors := array_append(v_errors, 'unknown component kind ' || coalesce(quote_literal(v_kind), 'null'));
        continue;
      end if;

      if v_entry ? 'visible' and jsonb_typeof(v_entry -> 'visible') <> 'boolean' then
        v_errors := array_append(v_errors, 'component.' || v_kind || '.visible must be a boolean');
        v_visible := true;
      else
        v_visible := coalesce((v_entry ->> 'visible')::boolean, true);
      end if;

      case v_kind
        when 'custom_card' then
          v_card := v_entry -> 'card';
          if v_card is null or jsonb_typeof(v_card) <> 'object' then
            v_card := '{}'::jsonb;
          end if;
          if v_card ? 'title' and jsonb_typeof(v_card -> 'title') <> 'string' then
            v_errors := array_append(v_errors, 'custom_card.title must be a string');
          end if;
          if v_card ? 'description' and jsonb_typeof(v_card -> 'description') <> 'string' then
            v_errors := array_append(v_errors, 'custom_card.description must be a string');
          end if;
          if v_card ? 'icon' and jsonb_typeof(v_card -> 'icon') <> 'string' then
            v_errors := array_append(v_errors, 'custom_card.icon must be a string');
          end if;
          if v_card ? 'linkUrl' and v_card -> 'linkUrl' <> 'null'::jsonb
             and jsonb_typeof(v_card -> 'linkUrl') <> 'string' then
            v_errors := array_append(v_errors, 'custom_card.linkUrl must be a string or null');
          end if;
          if v_card ? 'linkLabel' and v_card -> 'linkLabel' <> 'null'::jsonb
             and jsonb_typeof(v_card -> 'linkLabel') <> 'string' then
            v_errors := array_append(v_errors, 'custom_card.linkLabel must be a string or null');
          end if;
          v_components_out := v_components_out || jsonb_build_object(
            'kind', 'custom_card', 'visible', v_visible,
            'card', jsonb_build_object(
              'title', public._admin_theme_str(v_card ->> 'title', 80),
              'description', public._admin_theme_str(v_card ->> 'description', 280),
              'icon', public._admin_theme_str(v_card ->> 'icon', 24),
              'linkUrl', case when v_card -> 'linkUrl' = 'null'::jsonb then 'null'::jsonb else to_jsonb(public._admin_theme_str(v_card ->> 'linkUrl', 300)) end,
              'linkLabel', to_jsonb(public._admin_theme_str(v_card ->> 'linkLabel', 60))
            )
          );
        when 'text' then
          v_text := v_entry -> 'text';
          if v_text is null or jsonb_typeof(v_text) <> 'object' then v_text := '{}'::jsonb; end if;
          if v_text ? 'content' and jsonb_typeof(v_text -> 'content') <> 'string' then
            v_errors := array_append(v_errors, 'text.content must be a string');
          end if;
          if v_text ? 'align' and v_text ->> 'align' not in ('left','center','right') then
            v_errors := array_append(v_errors, 'text.align must be left, center or right');
          end if;
          v_components_out := v_components_out || jsonb_build_object(
            'kind', 'text', 'visible', v_visible,
            'text', jsonb_build_object(
              'content', public._admin_theme_str(v_text ->> 'content', 1400),
              'align', coalesce(v_text ->> 'align', 'left')
            )
          );
        when 'button' then
          v_button := v_entry -> 'button';
          if v_button is null or jsonb_typeof(v_button) <> 'object' then v_button := '{}'::jsonb; end if;
          if v_button ? 'label' and jsonb_typeof(v_button -> 'label') <> 'string' then
            v_errors := array_append(v_errors, 'button.label must be a string');
          end if;
          if v_button ? 'url' and jsonb_typeof(v_button -> 'url') <> 'string' then
            v_errors := array_append(v_errors, 'button.url must be a string');
          end if;
          v_components_out := v_components_out || jsonb_build_object(
            'kind', 'button', 'visible', v_visible,
            'button', jsonb_build_object(
              'label', public._admin_theme_str(v_button ->> 'label', 80),
              'url', public._admin_theme_str(v_button ->> 'url', 300)
            )
          );
        when 'testimonial_cta' then
          v_cta := v_entry -> 'cta';
          if v_cta is null or jsonb_typeof(v_cta) <> 'object' then v_cta := '{}'::jsonb; end if;
          if v_cta ? 'content' and jsonb_typeof(v_cta -> 'content') <> 'string' then
            v_errors := array_append(v_errors, 'testimonial_cta.content must be a string');
          end if;
          if v_cta ? 'align' and v_cta ->> 'align' not in ('left','center','right') then
            v_errors := array_append(v_errors, 'testimonial_cta.align must be left, center or right');
          end if;
          v_components_out := v_components_out || jsonb_build_object(
            'kind', 'testimonial_cta', 'visible', v_visible,
            'cta', jsonb_build_object(
              'content', public._admin_theme_str(v_cta ->> 'content', 1400),
              'align', coalesce(v_cta ->> 'align', 'center')
            )
          );
        when 'badges' then
          v_badges := v_entry -> 'badges';
          if v_badges is not null and jsonb_typeof(v_badges) <> 'array' then
            v_errors := array_append(v_errors, 'badges must be an array');
            v_badges := null;
          end if;
          if v_badges is null then
            v_badges := '[]'::jsonb;
          end if;
          declare
            v_out jsonb := '[]'::jsonb;
          begin
            for v_badge in select * from jsonb_array_elements(v_badges)
            loop
              if jsonb_typeof(v_badge) <> 'object' then
                v_errors := array_append(v_errors, 'badge entries must be objects');
                continue;
              end if;
              if v_badge ? 'label' and jsonb_typeof(v_badge -> 'label') <> 'string' then
                v_errors := array_append(v_errors, 'badge.label must be a string');
              end if;
              if v_badge ? 'icon' and jsonb_typeof(v_badge -> 'icon') <> 'string' then
                v_errors := array_append(v_errors, 'badge.icon must be a string');
              end if;
              if v_badge ? 'kind' and v_badge ->> 'kind' not in ('accent','outline','gold') then
                v_errors := array_append(v_errors, 'badge.kind must be accent, outline or gold');
              end if;
              v_out := v_out || jsonb_build_object(
                'label', public._admin_theme_str(v_badge ->> 'label', 40),
                'icon', public._admin_theme_str(v_badge ->> 'icon', 24),
                'kind', coalesce(v_badge ->> 'kind', 'accent')
              );
            end loop;
            v_components_out := v_components_out || jsonb_build_object(
              'kind', 'badges', 'visible', v_visible, 'badges', v_out
            );
          end;
        else
          v_components_out := v_components_out || jsonb_build_object('kind', v_kind, 'visible', v_visible);
      end case;
    end loop;
  end if;

  v_config := jsonb_set(v_config, '{components}', v_components_out);

  if v_errors::text = '{}'::text or array_length(v_errors, 1) is null then
    return jsonb_build_object('ok', true, 'config', v_config);
  end if;
  return jsonb_build_object('ok', false, 'errors', to_jsonb(v_errors));
end;
$$;

comment on function public._admin_validate_theme_config(jsonb) is
  'Internal: validate + normalize a theme_config against the save-storefront schema (limits, component kinds, hex tokens). Returns {ok:true, config} or {ok:false, errors}. Not API-callable (revoked).';

revoke all on function public._admin_theme_str(text, integer) from public, anon, authenticated;
revoke all on function public._admin_theme_hex(text) from public, anon, authenticated;
revoke all on function public._admin_validate_theme_config(jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. storefront_themes table + RLS
-- ----------------------------------------------------------------------------
create table if not exists public.storefront_themes (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) >= 2),
  description   text not null default '',
  thumbnail_url text,
  theme_config  jsonb not null default '{}'::jsonb,
  status        text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by    uuid references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.storefront_themes is
  'Prebuilt storefront themes (Theme Library). A theme is a StorefrontConfig-shaped blob (theme tokens + optional component template). Display data only — picks finance untouched.';
comment on column public.storefront_themes.theme_config is
  'Normalized StorefrontConfig jsonb (heroTitle/tagline/accentColor/backgroundUrl/bannerText/show*/components/theme). Written ONLY via admin_save_theme after server-side validation.';
comment on column public.storefront_themes.status is
  'draft | published | archived. Published themes are listable/applyable by creators; archiving never alters storefronts that already applied (copy-on-apply).';

create index if not exists storefront_themes_status_created_idx
  on public.storefront_themes (status, created_at desc);

drop trigger if exists storefront_themes_set_updated_at on public.storefront_themes;
create trigger storefront_themes_set_updated_at
  before update on public.storefront_themes
  for each row execute function public.set_updated_at();

alter table public.storefront_themes enable row level security;

-- admin_all: admins manage every row; creators may only read published themes.
drop policy if exists "storefront_themes_admin_all" on public.storefront_themes;
create policy "storefront_themes_admin_all"
  on public.storefront_themes for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "storefront_themes_creator_read_published" on public.storefront_themes;
create policy "storefront_themes_creator_read_published"
  on public.storefront_themes for select to authenticated
  using (status = 'published');

revoke all on public.storefront_themes from public, anon;
grant select, insert, update, delete on public.storefront_themes to authenticated;
grant all on public.storefront_themes to service_role;

-- ----------------------------------------------------------------------------
-- 3. creator_storefront: copy-on-apply provenance column
-- ----------------------------------------------------------------------------
alter table public.creator_storefront
  add column if not exists applied_theme_id uuid
  references public.storefront_themes (id) on delete set null;

comment on column public.creator_storefront.applied_theme_id is
  'Copy-on-apply provenance: the published theme a creator last applied. Values were COPIED into config at apply time, so archiving/deleting the theme never changes the storefront.';

create index if not exists creator_storefront_applied_theme_idx
  on public.creator_storefront (applied_theme_id);

-- ----------------------------------------------------------------------------
-- 4. Seed: one published starter theme matching the default storefront theming
-- ----------------------------------------------------------------------------
do $$
declare
  v_admin uuid;
begin
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;
  if v_admin is null then
    raise notice 'NO ADMIN PROFILE: skipping seed of starter theme (no created_by owner).';
    return;
  end if;

  if not exists (select 1 from public.storefront_themes where name = 'PayPage Start') then
    insert into public.storefront_themes (name, description, status, created_by, theme_config)
    values (
      'PayPage Start',
      'The clean PayPage starter look: deep green header, warm paper background and a gold accent. Matches the default storefront theming.',
      'published',
      v_admin,
      jsonb_build_object(
        'heroTitle', '',
        'tagline', '',
        'accentColor', '#f5a623',
        'backgroundUrl', null,
        'bannerText', '',
        'showProducts', true,
        'showSessions', true,
        'showTestimonials', true,
        'theme', jsonb_build_object(
          'headerBackground', '#145932',
          'headerText', '#ffffff',
          'pageBackground', '#f4efe6',
          'primaryText', '#161616',
          'secondaryText', '#6b7280',
          'accent', '#f5a623',
          'buttonBackground', '#161616',
          'buttonText', '#ffffff',
          'cardBackground', '#ffffff',
          'cardBorder', '#f3f4f6',
          'badgeBackground', '#fef004',
          'badgeText', '#0b0b0f',
          'tabActiveBackground', '#161616',
          'tabActiveText', '#ffffff',
          'tabInactiveBackground', '#ece6d9',
          'tabInactiveText', '#161616',
          'fontFamily', 'Inter, ui-sans-serif, system-ui, sans-serif',
          'contentType', 'products'
        ),
        'components', jsonb_build_array(
          jsonb_build_object('kind', 'profile', 'visible', true),
          jsonb_build_object('kind', 'stats', 'visible', true),
          jsonb_build_object('kind', 'badges', 'visible', true, 'badges', '[]'::jsonb),
          jsonb_build_object('kind', 'testimonials', 'visible', true),
          jsonb_build_object('kind', 'categories', 'visible', true),
          jsonb_build_object('kind', 'products', 'visible', true),
          jsonb_build_object('kind', 'sessions', 'visible', true),
          jsonb_build_object('kind', 'custom_card', 'visible', false,
            'card', jsonb_build_object('title', '', 'description', '', 'icon', 'sparkle', 'linkUrl', null, 'linkLabel', null)),
          jsonb_build_object('kind', 'text', 'visible', false,
            'text', jsonb_build_object('content', '', 'align', 'left')),
          jsonb_build_object('kind', 'button', 'visible', false,
            'button', jsonb_build_object('label', '', 'url', '')),
          jsonb_build_object('kind', 'testimonial_cta', 'visible', false,
            'cta', jsonb_build_object('content', '', 'align', 'center')),
          jsonb_build_object('kind', 'faq', 'visible', true),
          jsonb_build_object('kind', 'footer', 'visible', true)
        )
      )
    );
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. READ RPC: theme library list (admin)
-- ----------------------------------------------------------------------------
create or replace function public.admin_themes(
  p_search text default null,
  p_status text default 'all',
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  description text,
  thumbnail_url text,
  theme_config jsonb,
  status text,
  created_by uuid,
  created_by_username text,
  used_by bigint,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_search text := btrim(coalesce(p_search, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if public.is_admin() is not true then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_status is not null and p_status not in ('all', 'draft', 'published', 'archived') then
    raise exception 'Invalid status filter.' using errcode = '22023';
  end if;

  return query
  select
    t.id,
    t.name,
    t.description,
    t.thumbnail_url,
    t.theme_config,
    t.status,
    t.created_by,
    p.username as created_by_username,
    (
      select count(*) from public.creator_storefront c
      where c.applied_theme_id = t.id
    ) as used_by,
    t.created_at,
    t.updated_at,
    count(*) over () as total_count
  from public.storefront_themes t
  left join public.profiles p on p.id = t.created_by
  where (v_search = '' or t.name ilike '%' || v_search || '%')
    and (p_status = 'all' or p_status is null or t.status = p_status)
  order by t.created_at desc
  limit v_limit offset v_offset;
end;
$$;

revoke all on function public.admin_themes(text, text, integer, integer) from public, anon;
grant execute on function public.admin_themes(text, text, integer, integer) to authenticated;

comment on function public.admin_themes(text, text, integer, integer) is
  'Admin READ: searchable/status-filtered theme library list with used_by count (creator_storefront rows referencing applied_theme_id).';

-- ----------------------------------------------------------------------------
-- 6. READ RPC: single theme (admin any status; creator published only)
-- ----------------------------------------------------------------------------
create or replace function public.get_storefront_theme(p_id uuid)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_row record;
  v_allowed boolean;
begin
  select t.*, p.username as created_by_username,
         (select count(*) from public.creator_storefront c where c.applied_theme_id = t.id) as used_by
    into v_row
    from public.storefront_themes t
    left join public.profiles p on p.id = t.created_by
    where t.id = p_id;

  if not found or v_row.id is null then
    return jsonb_build_object('ok', false, 'error', 'theme_not_found');
  end if;

  v_allowed := public.is_admin() or v_row.status = 'published';
  if v_allowed is not true then
    return jsonb_build_object('ok', false, 'error', 'theme_not_published');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'name', v_row.name,
    'description', v_row.description,
    'thumbnail_url', v_row.thumbnail_url,
    'theme_config', v_row.theme_config,
    'status', v_row.status,
    'created_by', v_row.created_by,
    'created_by_username', v_row.created_by_username,
    'used_by', v_row.used_by,
    'created_at', v_row.created_at,
    'updated_at', v_row.updated_at
  );
end;
$$;

revoke all on function public.get_storefront_theme(uuid) from public, anon;
grant execute on function public.get_storefront_theme(uuid) to authenticated;

comment on function public.get_storefront_theme(uuid) is
  'READ: single theme. Admins see any status; creators only see published themes (theme_not_published otherwise).';

-- ----------------------------------------------------------------------------
-- 7. SEC WRITE: save theme (insert draft or update). PIN + audit.
-- ----------------------------------------------------------------------------
create or replace function public.admin_save_theme(
  p_id uuid default null,
  p_name text default null,
  p_description text default null,
  p_theme_config jsonb default null,
  p_thumbnail_url text default null,
  p_status text default 'draft',
  p_pin_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_validated jsonb;
  v_config jsonb;
  v_new_id uuid;
  v_name text := public._admin_theme_str(p_name, 120);
  v_description text := public._admin_theme_str(p_description, 500);
  v_thumbnail text := public._admin_theme_str(p_thumbnail_url, 500);
  v_prev record;
  v_changed boolean := false;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if char_length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name', 'message', 'Theme name must be at least 2 characters.');
  end if;

  if p_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  if v_thumbnail <> '' and not (v_thumbnail ~ '^https://') then
    return jsonb_build_object('ok', false, 'error', 'invalid_thumbnail');
  end if;

  if p_theme_config is not null then
    v_validated := public._admin_validate_theme_config(p_theme_config);
    if (v_validated ->> 'ok')::boolean is not true then
      return jsonb_build_object('ok', false, 'error', 'invalid_theme_config',
        'errors', v_validated -> 'errors');
    end if;
    v_config := v_validated -> 'config';
  end if;

  if p_id is null then
    insert into public.storefront_themes (name, description, thumbnail_url, theme_config, status, created_by)
    values (v_name, v_description, nullif(v_thumbnail, ''), coalesce(v_config, '{}'::jsonb), p_status, auth.uid())
    returning id into v_new_id;

    perform public.admin_audit(
      'admin.theme.create', 'theme', v_new_id,
      jsonb_build_object('after', jsonb_build_object('name', v_name, 'status', p_status))
    );
    return jsonb_build_object('ok', true, 'id', v_new_id, 'status', p_status, 'created', true);
  end if;

  select name, description, thumbnail_url, theme_config, status, created_by
    into v_prev
    from public.storefront_themes where id = p_id;
  if not found then
    raise exception 'theme_not_found' using errcode = '22023';
  end if;

  update public.storefront_themes
     set name = v_name,
         description = v_description,
         thumbnail_url = nullif(v_thumbnail, ''),
         theme_config = coalesce(v_config, theme_config),
         status = p_status,
         created_by = coalesce(created_by, auth.uid())
   where id = p_id;

  if v_prev.name is distinct from v_name
     or coalesce(v_prev.description, '') is distinct from v_description
     or coalesce(v_prev.thumbnail_url, '') is distinct from nullif(v_thumbnail, '')
     or coalesce(v_prev.status, '') is distinct from p_status
     or (v_config is not null and v_prev.theme_config is distinct from v_config)
  then
    v_changed := true;
    perform public.admin_audit(
      'admin.theme.save', 'theme', p_id,
      jsonb_build_object(
        'before', jsonb_build_object('name', v_prev.name, 'status', v_prev.status),
        'after', jsonb_build_object('name', v_name, 'status', p_status)
      )
    );
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status, 'unchanged', not v_changed);
end;
$$;

revoke all on function public.admin_save_theme(uuid, text, text, jsonb, text, text, text) from public, anon;
grant execute on function public.admin_save_theme(uuid, text, text, jsonb, text, text, text) to authenticated;

comment on function public.admin_save_theme(uuid, text, text, jsonb, text, text, text) is
  'Admin OP/SEC write: create (p_id null -> draft) or update a theme. Validates theme_config server-side against the save-storefront schema; rejects invalid configs. PIN token required; audited with before/after in the same transaction.';

-- ----------------------------------------------------------------------------
-- 8. SEC WRITE: duplicate a theme as a new draft. PIN + audit.
-- ----------------------------------------------------------------------------
create or replace function public.admin_duplicate_theme(p_id uuid, p_pin_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source record;
  v_new_id uuid;
  v_name text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select name, description, thumbnail_url, theme_config
    into v_source
    from public.storefront_themes where id = p_id;
  if not found then
    raise exception 'theme_not_found' using errcode = '22023';
  end if;

  v_name := public._admin_theme_str(v_source.name || ' (copy)', 120);

  insert into public.storefront_themes (name, description, thumbnail_url, theme_config, status, created_by)
  values (v_name, v_source.description, v_source.thumbnail_url, v_source.theme_config, 'draft', auth.uid())
  returning id into v_new_id;

  perform public.admin_audit(
    'admin.theme.duplicate', 'theme', v_new_id,
    jsonb_build_object('source_id', p_id, 'source_name', v_source.name, 'name', v_name, 'status', 'draft')
  );

  return jsonb_build_object('ok', true, 'id', v_new_id, 'name', v_name, 'source_id', p_id, 'status', 'draft');
end;
$$;

revoke all on function public.admin_duplicate_theme(uuid, text) from public, anon;
grant execute on function public.admin_duplicate_theme(uuid, text) to authenticated;

comment on function public.admin_duplicate_theme(uuid, text) is
  'Admin OP/SEC write: copies a theme as a new DRAFT (config deep-copied, name suffixed " (copy)"). PIN token required; audited. Duplicate never mutates the source.';

-- ----------------------------------------------------------------------------
-- 9. SEC WRITE: publish a theme. PIN + audit.
-- ----------------------------------------------------------------------------
create or replace function public.admin_publish_theme(p_id uuid, p_pin_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_status text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  select status into v_prev_status from public.storefront_themes where id = p_id;
  if not found then
    raise exception 'theme_not_found' using errcode = '22023';
  end if;

  if v_prev_status = 'published' then
    return jsonb_build_object('ok', true, 'id', p_id, 'status', 'published', 'unchanged', true);
  end if;

  update public.storefront_themes set status = 'published' where id = p_id;

  perform public.admin_audit(
    'admin.theme.publish', 'theme', p_id,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_prev_status),
      'after', jsonb_build_object('status', 'published')
    )
  );

  return jsonb_build_object('ok', true, 'id', p_id, 'status', 'published', 'unchanged', false);
end;
$$;

revoke all on function public.admin_publish_theme(uuid, text) from public, anon;
grant execute on function public.admin_publish_theme(uuid, text) to authenticated;

comment on function public.admin_publish_theme(uuid, text) is
  'Admin OP/SEC write: move a theme to published (from draft OR archived). PIN token required; audited. Idempotent replays return unchanged.';

-- ----------------------------------------------------------------------------
-- 10. SEC WRITE: set any status. PIN + audit.
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_theme_status(p_id uuid, p_status text, p_pin_token text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev_status text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if public.admin_token_valid(p_pin_token) is not true then
    return jsonb_build_object('ok', false, 'error', 'pin_required');
  end if;

  if p_status not in ('draft', 'published', 'archived') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  select status into v_prev_status from public.storefront_themes where id = p_id;
  if not found then
    raise exception 'theme_not_found' using errcode = '22023';
  end if;

  if v_prev_status = p_status then
    return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status, 'unchanged', true);
  end if;

  update public.storefront_themes set status = p_status where id = p_id;

  perform public.admin_audit(
    'admin.theme.status', 'theme', p_id,
    jsonb_build_object(
      'before', jsonb_build_object('status', v_prev_status),
      'after', jsonb_build_object('status', p_status)
    )
  );

  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status, 'unchanged', false);
end;
$$;

revoke all on function public.admin_set_theme_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_theme_status(uuid, text, text) to authenticated;

comment on function public.admin_set_theme_status(uuid, text, text) is
  'Admin OP/SEC write: set a theme''s status (draft|published|archived; archive == unlist — never mutates applied storefronts). PIN token required; audited.';

-- ----------------------------------------------------------------------------
-- 11. READ RPC (creator): published themes for the apply modal
-- ----------------------------------------------------------------------------
create or replace function public.list_published_themes()
returns table (
  id uuid,
  name text,
  description text,
  thumbnail_url text,
  theme_config jsonb,
  used_by bigint,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
  select t.id, t.name, t.description, t.thumbnail_url, t.theme_config,
         (select count(*) from public.creator_storefront c where c.applied_theme_id = t.id) as used_by,
         t.created_at
  from public.storefront_themes t
  where t.status = 'published'
  order by t.created_at desc;
end;
$$;

revoke all on function public.list_published_themes() from public, anon;
grant execute on function public.list_published_themes() to authenticated;

comment on function public.list_published_themes() is
  'CREATOR READ: all published themes (name/description/thumbnail/theme_config/used_by). Used by the Storefront builder "Prebuilt themes" modal.';

-- ----------------------------------------------------------------------------
-- 12. WRITE RPC (creator): apply a published theme (copy-on-apply whitelist)
-- ----------------------------------------------------------------------------
create or replace function public.creator_apply_theme(p_theme_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_theme record;
  v_config jsonb;
  v_theme_json jsonb;
  v_accent text;
  v_applied jsonb;
begin
  if v_uid is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  -- The theme must exist and be published.
  select id, name, status, theme_config
    into v_theme
    from public.storefront_themes where id = p_theme_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'theme_not_found');
  end if;
  if v_theme.status <> 'published' then
    return jsonb_build_object('ok', false, 'error', 'theme_not_published');
  end if;

  -- A theme's config is guaranteed validated at save time; still re-check the
  -- copyable subset defensively (never trust stored blobs blindly).
  v_theme_json := jsonb_extract_path(v_theme.theme_config, 'theme');
  if jsonb_typeof(v_theme_json) <> 'object'
     or not (v_theme_json ? 'accent') then
    return jsonb_build_object('ok', false, 'error', 'invalid_theme_config');
  end if;

  -- Load the CALLER's own storefront row (owner-only by construction).
  select config into v_config from public.creator_storefront where creator_id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'storefront_not_found');
  end if;
  if v_config is null or jsonb_typeof(v_config) <> 'object' then
    v_config := '{}'::jsonb;
  end if;

  -- Copy-on-apply whitelist: ONLY the theming fields. Never components/content,
  -- never backgroundUrl (owner-scoped bucket), never id/slug/socials/account.
  v_accent := coalesce(v_theme.theme_config ->> 'accentColor', v_theme_json ->> 'accent');

  v_applied := v_config
    || jsonb_build_object(
         'theme', v_theme_json,
         'accentColor', v_accent
       );

  update public.creator_storefront
     set config = v_applied,
         applied_theme_id = p_theme_id
   where creator_id = v_uid;

  -- Explicitly verified in the regression suite: the source theme row is NOT
  -- mutated, the caller's components/content survive, and no other storefront
  -- is touched. Creator action, audit not required (architecture §18.3).
  return jsonb_build_object(
    'ok', true,
    'applied_theme_id', p_theme_id,
    'theme_name', v_theme.name,
    'accent', v_accent
  );
end;
$$;

revoke all on function public.creator_apply_theme(uuid) from public, anon;
grant execute on function public.creator_apply_theme(uuid) to authenticated;

comment on function public.creator_apply_theme(uuid) is
  'CREATOR WRITE: copies the whitelisted theming fields (config.theme tokens + derived accent) of a PUBLISHED theme into the CALLER''s own creator_storefront and sets applied_theme_id (provenance). Source theme and other storefronts untouched; components/content/socials never written. Owner-only by construction (applies to auth.uid()).';

commit;