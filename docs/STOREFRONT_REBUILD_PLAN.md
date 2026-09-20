# PayPage Public Storefront Rebuild — Implementation Plan

**Project:** PayPage (React 19 + Vite + TS, Tailwind v4, React Router v6, TanStack Query v5, Supabase, HeroUI v3, Razorpay)
**Authoritative design source:** `storefront page from stitch.html` (in repo root) — the exact Topmate-style PayPage storefront.
**Status:** IMPLEMENTED (phases 3–10) — see "Implementation log" below; initial acceptance (typecheck + build + visual diff) still pending final sign-off.

> **Documented drift from the original plan (collaboratively decided during build):**
> - Storefront config stays inline in the existing `creator_storefront.config` jsonb (single row, RLS-approved owner write path via the `save-storefront` edge fn) instead of a new `creator_storefront_configs` table + public view. `theme` + `components` live inside `config`.
> - `testimonials` (0008), `faq_items` (0009) and `storefront_stats` RPC (0010) added as real datastores; `is_creator_public(uid)` gates all anon public reads.
> - `StorefrontConfig` legacy top-level fields (`heroTitle`, `tagline`, `accentColor`, `backgroundUrl`, `bannerText`, `showProducts/showSessions/showTestimonials`) are retained for backward compat; `theme` + `components` supersede them and fall back to them when empty.
> - Example data lives only in the landing `StorefrontExample` fixture (labeled "illustrative example"); public pages never hardcode it.

---

## 0. Guiding Principles

1. **Stitch/`storefront page from stitch.html` is the single source of truth.** Exact UI recreation, not re-design. Do not invent a new design system, palette, spacing, or layout.
2. **Hardcoded example content is forbidden.** The storefront renders *real* Supabase data (creator, products, sessions, testimonials, stats) driven by a real creator's published storefront config. The reference's example names (Shreeja/Chirag), prices (₹499/₹799/₹2,499), ratings (5/5, 67 ratings, 314 bookings, 61 testimonials) are **visual examples only** and must never be hardcoded.
3. **Static design + dynamic data + creator customization.** The component structure is fixed; the content, order, visibility, and supported visual properties (colors/typography/spacing) are dynamic and saved per creator.
4. **One renderer, no drift.** `StorefrontRenderer` renders both builder preview and public page. Never two implementations.
5. **Commerce must not break.** Product/session checkout, Razorpay, orders, ledger, withdrawals, admin keep working. This is a presentation-layer rebuild of the public storefront only.
6. **Security:** RLS intact; anonymous storefront reads only expose published/visible content. Creators only control their own storefront.

---

## 1. Database Schema Design

### 1.1 New table: `creator_storefront_config` (one row per creator)
Replaces the obsolete `creator_storefront` single-row builder config. Preserves all existing tables (`profiles`, `products`, `sessions`, `session_slots`, `orders`, `payments`, `ledger_entries`, `withdrawals`, `testimonials`, `platform_settings`).

| column | type | notes |
|---|---|---|
| `id` | uuid pk default gen_random_uuid() | |
| `creator_id` | uuid not null references profiles(id) on delete cascade, unique | the creator owner |
| `is_published` | boolean not null default false | published flag drives public view |
| `published_at` | timestamptz | set on publish |
| `theme` | jsonb not null default `{}` | allowed visual tokens (see 1.4) |
| `components` | jsonb not null default `'[]'` | ordered storefront component list (see 1.3) |
| `created_at` / `updated_at` | timestamptz default now() | |

**RLS:**
- `creator_storefront_configs_own`: creator can select/insert/update/delete only where `creator_id = auth.uid()`.
- `creator_storefront_configs_admin_all`: admin all.
- No anon access to this table (public gets the view only).
- `grant select, insert, update` to `authenticated`; nothing to `anon`.

### 1.2 New table: `testimonials`
Already referenced by the design and needed for the public carousel. Add if absent (migration checks `to_regclass`).

| column | type | notes |
|---|---|---|
| `id` | uuid pk | |
| `creator_id` | uuid not null references profiles(id) on delete cascade | |
| `customer_name` | text not null | |
| `customer_designation` | text | |
| `content` | text not null | |
| `rating` | numeric(2,1) | e.g. 5.0 |
| `is_pinned` | boolean not null default false | "PINNED" indicator |
| `is_published` | boolean not null default false | public visibility |
| `position` | integer not null default 0 | ordering |
| `created_at` | timestamptz default now() | |

**RLS:**
- `testimonials_public_read`: anon/authenticated `select` where `is_published = true AND is_creator_public(creator_id)` (uses the existing helper from the RLS fix migration).
- `testimonials_creator_*`: creator own read/insert/update/delete.
- `testimonials_admin_all`.
- `grant select on testimonials to anon, authenticated`.

### 1.3 Storefront component model (each item in `config.components`)
```ts
interface StorefrontComponent {
  id: string;            // stable uuid
  type: ComponentType;   // 'profile' | 'stats' | 'badges' | 'testimonials' | 'categories' | 'products' | 'sessions' | 'custom_card' | 'text' | 'button' | 'footer'
  position: number;      // ordering index
  visible: boolean;      // show/hide
  settings: ProfileSettings | StatsSettings | BadgesSettings | TestimonialsSettings | CategoriesSettings | ProductsSettings | SessionsSettings | CustomCardSettings | TextSettings | ButtonSettings | FooterSettings;
}
```
**Component settings (only meaningful ones):**
- `profile`: alignment, visible
- `stats`: visible, order (rating/bookings/testimonials), showRating, showBookings, showTestimonials
- `badges`: visible, list of `{label, icon, iconType, visible, color?, position}`
- `testimonials`: visible, layout, showPinned, showNavigation, cars "Read more"/"Show all X"
- `categories`: visible, list of `{label, value, position, visible}` (e.g. All / 1:1 Call / Priority DM / Digital Products)
- `products`: visible, layout, showPrice, showOriginalPrice, ordering
- `sessions`: visible, layout, showRating
- `custom_card`: visible, title, description, icon, CTA text, CTA destination
- `text`: visible, content, alignment, size
- `button`: visible, label, destination, variant
- `footer`: visible, secure-payment message, PayPage branding

### 1.4 Theme token model (`config.theme`)
Centralized theme object consumed by every storefront component (no per-component hardcoded colors):
```ts
interface StorefrontTheme {
  headerBackground: string;   // emerald #145932 default
  headerText: string;         // white
  pageBackground: string;     // cream #f4efe6
  primaryText: string;        // gray-900
  secondaryText: string;      // gray-600/500
  accent: string;             // gold #f5a623 (star/rating)
  buttonBackground: string;   // near-black
  buttonText: string;         // white
  cardBackground: string;     // white
  cardBorder: string;         // gray-200
  badgeBackground: string;
  badgeText: string;
  tabActiveBackground: string;
  tabActiveText: string;
  tabInactiveBackground: string;
  tabInactiveText: string;
  fontFamily: string;         // Inter
  contentType: 'products' | 'sessions' | 'grid'; // not a freeform CSS editor
}
```
Only *supported* controls are exposed; default values exactly reproduce the reference. No arbitrary CSS/HTML input.

### 1.5 Migration files (in order, run via Supabase SQL editor)
1. `20260919000008_storefront_config_testimonials.sql` — create `creator_storefront_configs`, `testimonials`, RLS, view.

### 1.6 Public view: `creator_storefront_config_public`
`security_invoker=false` (definer) so anon bypasses RLS on the underlying table (mirrors existing `creator_storefront_public` pattern):
```sql
create view public.creator_storefront_config_public as
select creator_id, is_published, published_at, theme, components
from public.creator_storefront_configs
where is_published = true;
grant select on public.creator_storefront_config_public to anon, authenticated;
```

---

## 2. API / Data Flow

### 2.1 Public storefront data flow (anon)
```
GET /@:username
  └─ resolveStorefrontProfile(username)   → profile via profile_storefront (exists)
  └─ fetchPublishedStorefrontConfig(uid)  → creator_storefront_config_public (is_published=true) → null if unpublished
  └─ fetchPublishedProductsByCreator(uid) → products (RLS products_public_read, status='published')
  └─ fetchActiveSessionsByCreator(uid)    → sessions (RLS sessions_public_read, status='active')
  └─ fetchPublishedTestimonialsByCreator  → testimonials (RLS, is_published=true)
```
If `config === null` (never published), frontend applies `DEFAULT_STOREFRONT_CONFIG` (showProducts/showSessions true, default theme) exactly like today, so an unpublished-but-visible creator still renders with defaults — matching the reference default.

### 2.2 Builder data flow
```
StorefrontBuilder
  ├─ useStorefrontConfig(uid)      → GET config (creator's own)
  ├─ saveStorefrontConfig         → update row (draft), keep is_published unchanged
  ├─ publishStorefrontConfig      → set is_published=true, published_at=now()
  └─ (reorder/show/hide/theme edits mutate the components/theme jsonb)
```

### 2.3 Fetch lib (`src/lib/api.ts`) — new functions
- `fetchStorefrontConfig(creatorId)` (own, authenticated)
- `saveStorefrontConfig(creatorId, payload)`
- `publishStorefrontConfig(creatorId)`
- `fetchPublishedStorefrontConfigFromView(creatorId)` (anon)
- `fetchPublishedTestimonialsByCreator(creatorId)` (anon)
- `createTestimonial`, `updateTestimonial`, `deleteTestimonial`, `reorderTestimonials` (creator)
- `updateStorefrontTheme`, `updateComponentSettings`, `reorderComponents`, `toggleComponent`

---

## 3. Page-by-Page Breakdown

### 3.1 `src/features/storefront/pages/StorefrontPage.tsx` (public, `/@username`)
The single page builds a `StorefrontRenderer` from: profile + config(theme+components) + products + sessions + testimonials. Sections render in **`components` order**, honoring `visible` + their individual settings.

### 3.2 `src/features/storefront/builder/StorefrontBuilderPage.tsx` (creator)
3-pane layout: **components list | live preview | settings**. Uses the **same** `StorefrontRenderer` for preview.
- Add Component (only supported PayPage types e.g. Profile/Topmate Creator card, Stats, Badges, Categories, Testimonials, Digital Products, Sessions, Custom Card, Text, Button)
- Drag handle / move up-down to reorder, show/hide toggle, delete (where applicable — core sections like profile not deletable)
- Theme editor (only documented tokens)
- Publish/Draft toggle + "Save draft" and "Publish" buttons; preview always reflects current draft, public page only reflects published
- Reorder cards within Products/Sessions/Testimonials (position field)

### 3.3 Existing pages stay (no new routes, no breaking)
`ProductDetailPage`, `SessionDetailPage`, `CheckoutPage`, onboarding, dashboard, all Phase 8 financials — untouched. Product/session click keeps commerce navigation.

---

## 4. State Management & Real-Time Sync

- **Server state:** TanStack Query (`useStorefront` aggregates 4 queries; `useStorefrontConfig` builders).
- **Synchronization:** after a successful builder save/publish, invalidate storefront keys so catalog/products/sessions/testimonials reflect instantly (no manual refresh). Products/sessions/testimonials within the dashboard already update via their own queries; the public storefront re-fetches on navigation.
- **Supabase realtime:** not required for the public storefront (reads are on-demand + query invalidation). If used, limit to authenticated creator's own edits. Keep it minimal — no wasteful subscriptions.
- No giant client state; a single config object + 4 query results.

---

## 5. Authentication & Permission Model

| role | storefront read (anon) | config edit | publish | testimonials edit |
|---|---|---|---|---|
| anon | published products/sessions/testimonials + profile + published config | — | — | — |
| authenticated (non-owner) | same as anon (only published) | — | — | — |
| creator (owner) | their published content | own config | own config | own testimonials |
| admin | all | all | all | all |

Enforced via RLS subquery `is_creator_public(creator_id)` (helper from the earlier RLS fix) + `creator_id = auth.uid()` checks. Never trust client-supplied creator IDs.

---

## 6. Edge Cases & Validation

- **Unpublished storefront** → show profile + defaults (products/sessions rendered if present & published).
- **No products / no sessions** → omit those sections (empty catalog handled, avoid duplicate "not available" dead-end).
- **Hidden component** (`visible=false`) → not rendered, both preview & public.
- **Suspended / hidden creator** → storefront shows StorefrontUnavailable (existing).
- **Reorder bounds** → first/last stops; drag handle only in builder, never public.
- **Mobile overflow** → horizontal scroll with partial next-card (products & testimonials per reference), `no-scrollbar`, no page-level X overflow, `line-clamp` on card text.
- **Form validation** → testimonials require customer_name + content; settings validate enum values & hex colors; errors surfaced via HeroUI toast (`toast.danger`) with success toast (`toast.success`). Idempotent save (no double publish).
- **Empty state vs unpublished** — clear, separate messaging; no dead-end "not available" when the section just has no items.

---

## 7. Integration Points

- **StorefrontCatalog/StorefrontPage/StorefrontSessionCard/StorefrontProductCard** — consume the component+theme config (no hardcoded values).
- **ProductDetailPage / SessionDetailPage / CheckoutPage** — unchanged; cards deep-link to existing routes.
- **Builder** — persists via `saveStorefrontConfig`/`publishStorefrontConfig`; preview reuses `StorefrontRenderer`.
- **Testimonials** — new CRUD in builder settings; read in StorefrontRenderer.
- **RLS helper** `is_creator_public` already fixes public reads; extend same helper for testimonials.
- **Migration 0001 init / 0002 storefront / 0003 checkout / 0004 financial / 0005 withdrawals / 0007 rls fix** — untouched; new 0008 appends.

---

## 8. Testing & Verification Strategy

1. `npm run typecheck`, `npm run build`.
2. Migration 0008 run in Supabase SQL editor; sanity-check RLS via anon REST (profile visible, only published products/active sessions/published testimonials returned).
3. **Visual diff vs reference:** build `/@username` and compare section-by-section to `storefront page from stitch.html`: header, profile+verify, stats grid (dynamic counts), badges, filter pills, testimonial carousel (pinned + read-more + show-all X), product cards (price + strike + Get arrow + badge/thumbnail), session cards (duration, rating, FREE/₹price), footer trust + PayPage branding. Adjust spacing/type until pixel-parity on mobile (390px) and desktop.
4. **Responsive:** 390px mobile, tablet, desktop — no broken overflow, partial-next-card scroll, correct gaps/typography.
5. **Anonymous checkout:** signed-out user browses `/@username` → opens product/session → checkout → Razorpay → success (keeps working).
6. **Builder flow:** reorder, hide/show, theme change, add component → preview updates instantly → publish → public page reflects; draft does not leak to public.
7. **Regression:** product creation/publish, session booking, orders, payments, ledger, withdrawals (Phase 8) still operational.
8. Commit only after typecheck + build pass; commit messages in existing style.

---

## 9. Implementation Phases (executed sequentially, no pauses)

1. **Inspect reference** (`storefront page from stitch.html`) — extract exact styles/spacing/colors/component inventory. *(done)*
2. **Migration 0008** — `testimonials` datastore + component-model types. *(done — 0008 testimonials, 0009 faq_items, 0010 storefront_stats)*
3. **Types** (`src/lib/types.ts`) — `StorefrontConfig` (theme+components), all settings interfaces, `Testimonial`/`FaqItem`. *(done)*
4. **API layer** (`src/lib/api.ts`) — config/testimonial/FAQ CRUD + public fetch functions + stats RPC. *(done)*
5. **Components** — `StorefrontProfileHeader`, `TestimonialsCarousel`, `StorefrontBadges`, `StorefrontCategoryTabs`, `StorefrontDigitalProductCard`, `StorefrontSessionCard`, `StorefrontCustomCard`, `StorefrontTextBlock`, `StorefrontFaqAccordion`, `StorefrontFooter`. *(done — all match reference styling; legacy Hero/Catalog/ProductCard deleted)*
6. **`StorefrontRenderer`** — reads config(theme+components)+data; renders sections in order. *(done — used by BOTH public page and builder preview)*
7. **Public page** — wire `StorefrontPage` to renderer; storefront routes moved to bare `StorefrontLayout`. *(done)*
8. **Builder** — 3-pane editor (sections palette / live preview / design tokens + per-section editors + testimonials + FAQ editors), save/publish/preview. *(done — legacy StorefrontForm/LivePreview deleted)*
9. **Wire-up** — builder uses renderer; public uses published config; query invalidation for instant sync. *(done — `save-storefront` edge fn persists theme+components+showTestimonials)*
10. **Verify** — typecheck ✔, build ✔, RLS anon checks / visual diff vs reference / responsive audit / anonymous checkout / builder / Phase-8 regression. *(pending final sign-off — see §8)*
11. **Commit** — migration + code in existing style. *(done — `Phase 8+storefront` series)*

---

## 10. Acceptance Checklist (all must be true)

- [ ] `/@username` reproduces `storefront page from stitch.html` structure/design exactly
- [ ] Same header, profile+verify badge, stats, badges, testimonials, filter tabs, product cards, session cards, footer
- [ ] All data dynamic from Supabase (no hardcoded examples/prices/ratings)
- [ ] Same spacing, typography, card proportions, responsive/scroll behavior
- [ ] Creator can reorder components + cards, show/hide, edit supported theme tokens
- [ ] Live builder preview uses the same renderer as public
- [ ] Draft/publish works; public shows published config only
- [ ] Commerce (checkout/Razorpay/orders/ledger/withdrawals) unaffected
- [ ] RLS secure; anon only sees published/visible content
- [ ] No broken flows, no stale/duplicated state, no dead code from old builder
- [ ] typecheck + build pass
