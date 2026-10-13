-- =============================================================================
-- PayPage — Data patch: remove duplicated delivery copy from the seeded
-- "11 Lakh Making System" product page.
--
-- The seeded config has THREE sections that each promise the same thing:
--   * custom_card "Instant digital delivery" ("the file and every template
--     unlock in your account... start learning in minutes")
--   * custom_card "Lifetime updates" ("stays in your account for life"... well,
--     "keep every future revision free")
--   * support "Support & delivery" ("Your download is available immediately
--     after checkout and stays in your account for life")
--
-- The two custom cards are distinct promises and stay. The `support` section,
-- however, restates the delivery promise already shown by the delivery card,
-- which is why the page reads as duplicated delivery information.
--
-- This rewrites the `support` section so it covers support only, leaving the
-- delivery story to the delivery cards where it belongs. No-section counts are
-- changed and no other section is touched. No-op when the row is absent.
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

  -- Only the `support` section's body is replaced; every other section keeps its
  -- exact stored settings. `jsonb_set` on the settings object means a section
  -- without a `content` key is simply left alone.
  v_draft := jsonb_set(coalesce(v_draft, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(
      case
        when sec->>'type' = 'support'
          then jsonb_set(
            sec,
            '{settings,content}',
            to_jsonb(
              'If you have any question before or after buying, reach out and we''ll point you in the '
              || 'right direction. Every message gets a reply - we would rather answer it twice than '
              || 'leave you guessing.'
            )
          )
        else sec
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(coalesce(v_draft->'sections', '[]'::jsonb)) as sec
  ));

  v_pub := jsonb_set(coalesce(v_pub, '{}'::jsonb), '{sections}', (
    select coalesce(jsonb_agg(
      case
        when sec->>'type' = 'support'
          then jsonb_set(
            sec,
            '{settings,content}',
            to_jsonb(
              'If you have any question before or after buying, reach out and we''ll point you in the '
              || 'right direction. Every message gets a reply - we would rather answer it twice than '
              || 'leave you guessing.'
            )
          )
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
