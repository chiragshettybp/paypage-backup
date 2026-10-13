-- ============================================================================
-- PayPage — Data seed: customized page for the "11 Lakh Making System" product.
--
-- One-off content seed requested by the product owner. Writes BOTH the working
-- draft and the published snapshot for this product's page and marks it
-- published, so the public detail page renders the custom design immediately.
--
-- Guarded: if the product (with that owner) does not exist in the target
-- environment, the whole block is a no-op — safe for local resets and other
-- projects. Deleting this file does NOT undo the seed (it is data, not schema);
-- re-running it is idempotent via the (owner_id, entity_type, entity_id) key.
-- ============================================================================

begin;

do $seed$
declare
  v_owner  uuid := '0b798b9e-2477-4558-b15f-9b2d73a86b5d';
  v_entity uuid := '8e1f958c-57e2-448b-b984-1cbf5d8dda3d';
  v_config jsonb := $cfg${
    "schemaVersion": 1,
    "design": {
      "pageBackground": "#faf7f0",
      "surface": "#ffffff",
      "primary": "#f5b301",
      "secondary": "#1a1a1a",
      "accent": "#f5b301",
      "text": "#161616",
      "muted": "#6b7280",
      "fontFamily": "Inter, ui-sans-serif, system-ui, sans-serif",
      "headingWeight": "700",
      "bodyWeight": "400",
      "headingScale": "md",
      "bodyScale": "md",
      "contentWidth": "standard",
      "sectionSpacing": "standard",
      "radius": "lg",
      "border": "subtle",
      "buttonStyle": "solid",
      "buttonSize": "md",
      "buttonRadius": "md",
      "buttonAlign": "left",
      "imageRadius": "lg",
      "imageLayout": "cover",
      "sectionAlign": "left",
      "cardLayout": "outlined"
    },
    "cover": { "url": null },
    "sections": [
      { "id": "cover", "type": "cover", "visible": true, "settings": { "height": "standard", "showTitle": true } },
      { "id": "title", "type": "title", "visible": true, "settings": {} },
      { "id": "price", "type": "price", "visible": true, "settings": {} },
      { "id": "description", "type": "description", "visible": true, "settings": { "align": "left" } },
      {
        "id": "whats-included",
        "type": "whats_included",
        "visible": true,
        "settings": {
          "heading": "What's inside the system",
          "items": [
            "The complete 11 Lakh Making System blueprint as an instant-download PDF - the full step-by-step framework.",
            "A proven idea-research worksheet to find a digital product people already want to buy.",
            "Plug-and-play templates for planners, guides and mini-courses you can rebrand and sell fast.",
            "Fill-in-the-blank sales page and launch email templates that turn cold visitors into buyers.",
            "A pricing psychology cheat sheet so you can charge 199 to 1,999 with confidence.",
            "The 60-day action plan with weekly milestones, taking you from idea to first sale.",
            "A traffic playbook covering organic content, DMs and a tiny-budget ad test.",
            "Lifetime access, including every future update at no extra cost."
          ]
        }
      },
      {
        "id": "what-you-learn",
        "type": "what_you_learn",
        "visible": true,
        "settings": {
          "heading": "What you'll learn",
          "items": [
            "How to spot a digital product idea that people are already searching for and paying for.",
            "How to turn a skill you already have into a premium product buyers trust.",
            "How to describe and position your product so it sells without heavy discounting.",
            "How to set up simple, automated payment and delivery in under an hour.",
            "How to get your first 10 sales even with zero followers today.",
            "How to write hooks and descriptions that grab attention and drive clicks.",
            "How to build a repeatable content routine that brings buyers every week.",
            "How to scale from a one-off launch to steady monthly revenue."
          ]
        }
      },
      {
        "id": "audience",
        "type": "audience",
        "visible": true,
        "settings": {
          "heading": "Who this is for",
          "items": [
            "Beginners who want a clear, low-risk way to sell their first digital product.",
            "Freelancers, coaches and consultants ready to package their knowledge.",
            "Students and side-hustlers building an income alongside a job or college.",
            "Creators who already have an audience but no product to sell them.",
            "Anyone tired of trading hours for money and wanting a scalable asset.",
            "Not for you if you are looking for overnight riches without doing the work."
          ]
        }
      },
      {
        "id": "why",
        "type": "custom_text",
        "visible": true,
        "settings": {
          "align": "left",
          "content": "Most people don't need another course - they need a clear path from idea to first sale.\n\nThe 11 Lakh Making System was built to remove the guesswork. It walks you through choosing a product, creating it quickly, pricing it correctly and getting it in front of buyers, using tools you already have and channels you already use every day.\n\nEverything is written to be applied fast. You can move from a blank page to a product that is ready to sell in a single weekend, then follow the 60-day plan to build momentum.\n\nThis is not theory. Each chapter ends with one action you can complete the same day, so your progress compounds instead of piling up as notes you never use."
        }
      },
      {
        "id": "card-instant",
        "type": "custom_card",
        "visible": true,
        "settings": {
          "title": "Instant digital delivery",
          "description": "The moment your payment is confirmed, the file and every template unlock in your account. No waiting, no shipping - start learning in minutes."
        }
      },
      {
        "id": "card-updates",
        "type": "custom_card",
        "visible": true,
        "settings": {
          "title": "Lifetime updates",
          "description": "Buy once and keep every future revision free. As the system improves, your copy improves with it - forever."
        }
      },
      {
        "id": "support",
        "type": "support",
        "visible": true,
        "settings": {
          "heading": "Support & delivery",
          "content": "Your download is available immediately after checkout and stays in your account for life. If you have any question before or after buying, reach out and we'll point you in the right direction."
        }
      },
      { "id": "creator", "type": "creator", "visible": true, "settings": { "heading": "About the creator" } },
      {
        "id": "faq",
        "type": "faq",
        "visible": true,
        "settings": {
          "heading": "Frequently asked questions",
          "items": [
            "What exactly do I get?\nThe complete 11 Lakh Making System PDF plus the templates, pricing cheat sheet and 60-day action plan.",
            "Is this a video course?\nNo - it is a detailed written blueprint built to be read and applied fast, with templates included.",
            "Do I need an audience to start?\nNo. The traffic playbook starts from zero followers and shows how to grow from there.",
            "How is it delivered?\nInstantly. The file and templates unlock the moment your payment is confirmed, and stay forever.",
            "Will this work in India?\nYes. Pricing examples, payment setup and traffic channels are tailored for Indian creators.",
            "Is my payment secure?\nYes. Checkout is handled by a secure, PCI-compliant payment gateway.",
            "What if I get stuck?\nUse the support section on this page and we'll help you get moving again."
          ]
        }
      },
      { "id": "related", "type": "related", "visible": true, "settings": { "heading": "More from this creator" } },
      {
        "id": "cta",
        "type": "cta",
        "visible": true,
        "settings": { "label": "Get instant access", "note": "Secure checkout. Download immediately after payment." }
      }
    ]
  }$cfg$;
  v_id      uuid;
  v_version integer;
begin
  if not exists (select 1 from public.products where id = v_entity and creator_id = v_owner) then
    return;
  end if;

  insert into public.page_customizations (
    owner_id, entity_type, entity_id, schema_version,
    draft_config, published_config,
    draft_version, published_version, status, published_at
  )
  values (
    v_owner, 'product', v_entity, 1,
    v_config, v_config,
    1, 1, 'published', now()
  )
  on conflict (owner_id, entity_type, entity_id) do update
    set draft_config      = excluded.draft_config,
        published_config  = excluded.published_config,
        schema_version    = excluded.schema_version,
        draft_version     = public.page_customizations.draft_version + 1,
        published_version = public.page_customizations.published_version + 1,
        status            = 'published',
        published_at      = now()
  returning id, published_version into v_id, v_version;

  insert into public.page_customization_versions (customization_id, version, config)
  values (v_id, v_version, v_config)
  on conflict (customization_id, version) do nothing;
end
$seed$;

commit;
