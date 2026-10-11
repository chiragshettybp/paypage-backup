-- ============================================================================
-- PayPage — publish the platform default theme (Golden Yellow × Soft White)
--
-- Context : the storefront default theme is Golden Yellow × Soft White
--   (`DEFAULT_STOREFRONT_THEME` in src/features/storefront/lib/storefront.ts).
--   Seeding it as a published library theme lets a creator who has already
--   customised their page apply the same default look from the theme picker
--   (copy-on-apply), and keeps the library in step with the shipped default.
--
-- Safety : idempotent (no-op when a theme with this name exists). Additive
--   only — no existing theme, policy or creator config is modified.
-- ============================================================================

do $theme$
declare
  v_admin uuid;
begin
  if exists (select 1 from public.storefront_themes where name = 'Golden Yellow × Soft White') then
    return;
  end if;

  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1;

  if v_admin is null then
    raise notice 'no admin profile yet; default theme seed skipped';
    return;
  end if;

  insert into public.storefront_themes (name, description, status, created_by, theme_config)
  values (
    'Golden Yellow × Soft White',
    'The PayPage default look: golden yellow header and accents on a soft white page, with dark text for readable contrast. This is what a brand-new PayPage renders before any customisation.',
    'published',
    v_admin,
    jsonb_build_object(
      'heroTitle', '',
      'tagline', '',
      'accentColor', '#f5b301',
      'backgroundUrl', null,
      'bannerText', '',
      'showProducts', true,
      'showSessions', true,
      'showTestimonials', true,
      'components', '[]'::jsonb,
      'theme', jsonb_build_object(
        'headerBackground', '#f5b301',
        'headerText', '#1a1a1a',
        'pageBackground', '#faf7f0',
        'primaryText', '#161616',
        'secondaryText', '#6b7280',
        'accent', '#f5b301',
        'buttonBackground', '#f5b301',
        'buttonText', '#1a1a1a',
        'cardBackground', '#ffffff',
        'cardBorder', '#f0e6cc',
        'badgeBackground', '#f5b301',
        'badgeText', '#1a1a1a',
        'tabActiveBackground', '#f5b301',
        'tabActiveText', '#1a1a1a',
        'tabInactiveBackground', '#f1ece1',
        'tabInactiveText', '#161616',
        'fontFamily', 'Inter, ui-sans-serif, system-ui, sans-serif',
        'radius', 'xl',
        'shadow', 'sm',
        'contentType', 'products'
      )
    )
  );
end
$theme$;
