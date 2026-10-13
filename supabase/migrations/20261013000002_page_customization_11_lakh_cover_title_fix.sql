-- ============================================================================
-- PayPage — Data patch: remove the duplicated product title on the seeded
-- "11 Lakh Making System" page.
--
-- The seed set cover.showTitle = true while a dedicated title section already
-- renders the product title below the cover, so the title appeared twice. This
-- turns the cover overlay off (title now renders exactly once, under the
-- cover), keeps the config published and appends a new version. No-op when the
-- row is absent.
-- ============================================================================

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

  v_draft := jsonb_set(coalesce(v_draft, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(
      case when sec->>'type' = 'cover'
        then jsonb_set(sec, '{settings,showTitle}', 'false'::jsonb)
        else sec
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(v_draft->'sections', '[]'::jsonb)) as sec
  ));

  v_pub := jsonb_set(coalesce(v_pub, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(
      case when sec->>'type' = 'cover'
        then jsonb_set(sec, '{settings,showTitle}', 'false'::jsonb)
        else sec
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(v_pub->'sections', '[]'::jsonb)) as sec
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
