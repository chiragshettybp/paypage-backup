-- =============================================================================
-- PayPage — Data patch: show the price only in the sticky purchase bar.
--
-- The "11 Lakh Making System" page rendered its price twice: once in the
-- `price` section below the cover and again in the sticky bottom bar, which is
-- where the price belongs for a mobile-first single-product page.
--
-- This removes the `price` section from the stored draft and published configs.
-- Every other section keeps its exact stored settings, so the page layout and
-- content are otherwise unchanged. No-op when the row is absent.
--
-- Note: the renderer's `price` section is untouched — a creator who explicitly
-- configures one still gets one. Only this page's config drops it.
-- =============================================================================

begin;

do $mig$
declare
  v_owner   uuid := '0b798b9e-2477-4558-b15f-9b2d73a86b5d';
  v_entity  uuid := '8e1f958c-57e2-448b-b984-1cbf5d8dda3d';
  v_id      uuid;
  v_draft   jsonb;
  v_pub     jsonb;
  v_version integer;
begin
  select id, draft_config, published_config
    into v_id, v_draft, v_pub
  from public.page_customizations
  where owner_id = v_owner and entity_type = 'product' and entity_id = v_entity;

  if v_id is null then
    return;
  end if;

  -- Filter out the `price` section; pass everything else through untouched.
  v_draft := jsonb_set(coalesce(v_draft, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(sec), '[]'::jsonb)
    from jsonb_array_elements(coalesce(v_draft->'sections', '[]'::jsonb)) as sec
    where sec->>'type' <> 'price'
  ));

  v_pub := jsonb_set(coalesce(v_pub, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(sec), '[]'::jsonb)
    from jsonb_array_elements(coalesce(v_pub->'sections', '[]'::jsonb)) as sec
    where sec->>'type' <> 'price'
  ));

  update public.page_customizations
    set draft_config      = v_draft,
        published_config  = v_pub,
        draft_version     = draft_version + 1,
        published_version = published_version + 1,
        status            = 'published',
        published_at      = now()
  where id = v_id
  returning published_version into v_version;

  insert into public.page_customization_versions (customization_id, version, config)
  values (v_id, v_version, v_pub)
  on conflict (customization_id, version) do nothing;
end
$mig$;

commit;
