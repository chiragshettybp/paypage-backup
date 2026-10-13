-- Migration: testimonials section gains carousel-control toggles.
--
-- The testimonials component now carries two optional booleans, `showArrows`
-- (prev/next buttons) and `showAll` (the "Show all N" button). Absent means on:
-- configs saved before these controls existed must keep rendering both. This
-- replaces `_admin_validate_theme_config` so the admin theme validator accepts
-- and persists the new flags. Everything else in the function is byte-for-byte
-- the definition from 20261013000006_storefront_badges_catalog.sql.
--
-- Mirrors the client validator (src/features/admin/themes/lib/validateThemeConfig.ts)
-- and the save-storefront edge function.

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
            v_id text;
          begin
            for v_badge in select * from jsonb_array_elements(v_badges)
            loop
              if jsonb_typeof(v_badge) = 'string' then
                -- Fixed catalogue id ('featured' | 'bestseller').
                v_id := v_badge #>> '{}';
                if v_id not in ('featured','bestseller') then
                  v_errors := array_append(v_errors, 'unknown badge id ' || quote_literal(v_id));
                else
                  v_out := v_out || to_jsonb(v_id);
                end if;
              elsif jsonb_typeof(v_badge) = 'object' then
                -- Legacy free-form chip: still accepted so pre-existing themes validate.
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
              else
                v_errors := array_append(v_errors, 'badge entries must be a badge id or object');
              end if;
            end loop;
            v_components_out := v_components_out || jsonb_build_object(
              'kind', 'badges', 'visible', v_visible, 'badges', v_out
            );
          end;
        when 'testimonials' then
          -- Carousel-control toggles; absent (or non-boolean) means on. A
          -- non-boolean value is an error but still normalised to on.
          if v_entry ? 'showArrows' and jsonb_typeof(v_entry -> 'showArrows') <> 'boolean' then
            v_errors := array_append(v_errors, 'testimonials.showArrows must be a boolean');
          end if;
          if v_entry ? 'showAll' and jsonb_typeof(v_entry -> 'showAll') <> 'boolean' then
            v_errors := array_append(v_errors, 'testimonials.showAll must be a boolean');
          end if;
          v_components_out := v_components_out || jsonb_build_object(
            'kind', 'testimonials', 'visible', v_visible,
            'showArrows', case when jsonb_typeof(v_entry -> 'showArrows') = 'boolean' then (v_entry -> 'showArrows') else 'true'::jsonb end,
            'showAll', case when jsonb_typeof(v_entry -> 'showAll') = 'boolean' then (v_entry -> 'showAll') else 'true'::jsonb end
          );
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
