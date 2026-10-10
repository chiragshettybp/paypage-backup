# PayPage — Admin Architecture (authoritative implementation blueprint)

> Version 1.0 — Consolidates the **verified** state of the codebase with the Admin feature inventory in
> `docs/adminfeatures.md`. This document specifies **what** the Admin control plane must be;
> `docs/adminphase.md` specifies **how** it is built, phase by phase. Today the only live Admin code is
> the Withdrawals surface; everything in this document describes the target end state.

## 1. Purpose

A single, self-contained, decision-free specification of the full Admin system so that a future coding agent
can implement it without re-discovering the codebase:

- What already exists (verified) and must be **reused as-is** — never re-implemented.
- Exactly which screens exist, at which routes, what each shows, and every action it enables.
- The shared architectural layers: data access, auth, authorization, audit, realtime, performance, states.
- The financial truth / fee / reconciliation / audit rules that any Admin work must obey.
- Measurable acceptance criteria and an explicit **Out of Scope** boundary.

Companion deliverable: `docs/adminphase.md` (dependency-ordered phases with full contracts).

## 2. Scope and definition of the Admin system

Admin is the **operational control plane** for PayPage — the tooling operators use to MANAGE, MONITOR,
CONFIGURE, INVESTIGATE, RECONCILE, SECURE, AUDIT, and REPORT. It is explicitly **not** a set of CRUD pages
mirroring the creator dashboards. Every screen answers an operator question:

| Verb | Operator question | Admin surface |
|---|---|---|
| MONITOR | Is the platform healthy? Where is money right now? | Overview, Operational alerts, Balances |
| INVESTIGATE | What happened to this order / payment / withdrawal? | Order / Booking / Payment / Withdrawal detail + trace chain |
| MANAGE | Who are my creators? Are listings compliant? | Creators, Products, Sessions, Theme Library |
| RECONCILE | Does every captured rupee reconcile to a ledger entry? | Reconciliation, Ledger, Payments |
| CONFIGURE | What are the fees and platform settings? | Settings (fees), Theme Library governance |
| SECURE | Who is allowed, what did an admin touch, what was refunded? | Auth guards, Admin PIN, Audit log |
| REPORT | What is the platform earning? | Revenue, Profit |

### 2.1 Scaling guidance (mandatory principle)

- **Reads are planet-scale; writes are rare and valuable.** Admin lists default to *recent first*, paginated,
  capped (never unbounded scans); every write must be confirmable, auditable, and reversible.
- **Admin is read-first.** Only four classes of writes exist in the target state: withdrawal adjudication,
  piecework ledger adjustments, refund/mark-complete payment operations, and platform configuration
  (fees, settings, themes). Everything else is inspect, search, and export.
- **Never duplicate business logic on the client.** All financial and state-transition logic lives on the
  server (existing RPCs / edge functions / DB functions). The Admin front-end only renders results and invokes
  existing or new admin-gated RPCs.

## 3. Prerequisites and source-of-truth order

1. Verify against the **actual codebase** before trusting any doc. This architecture was verified against the
   repository at the time of writing; if code drifts, code wins.
2. Source-of-truth priority: running code → Supabase migrations/schema → existing business/financial logic
   (RPCs, edge functions, DB triggers/views) → `docs/adminfeatures.md` → other docs.
3. `docs/adminfeatures.md` is the finalized inventory: 20 sections, §18 Feature Coverage Matrix, risks R1–R10,
   §20 totals. This document references it by section.

## 4. Verified system baseline (reuse, do not rebuild)

### 4.1 Stack

- React 19 + TypeScript, Vite 6, Tailwind v4, HeroUI v3, TanStack Query v5, react-router-dom v6,
  Supabase JS, Deno edge functions, Supabase Postgres + RLS.
- One design language: existing Tailwind/HeroUI tokens. Do **not** introduce a second design system.

### 4.2 Existing Admin surface (the only live code)

| File | Role |
|---|---|
| `src/app/AppRoutes.tsx` | `/admin` (query-param `view` switch) + **live** `/admin/creators/:id` (P5), `/admin/products/:id` + `/admin/sessions/:id` (P6), all wrapped in `AdminForbiddenGate`; placeholder details `/admin/orders/:id` (P8), `/admin/bookings/:id` (P8), `/admin/withdrawals/:id` (P11). `RequireAdmin` wraps the group. |
| `src/app/guards.tsx` | `GuestOnly`, `RequireAuth`, `RequireCreator`, `RequireCompleteProfile`, `RequireAdmin` (→ `/403`). |
| `src/components/layout/AdminLayout.tsx` | `AppShell` chrome + `useAdminRealtime` mount. |
| `src/features/admin/pages/AdminPage.tsx` | `view` switch over all 16 §6.1 views; `overview` (P4), `creators` (P5), `products` + `sessions` (P6), `withdrawals` + `settings` are live; dev-only `benchmark` + `smoke` views (P16 harnesses, gated by `import.meta.env.DEV`); every other view renders `Placeholder` via `ADMIN_PLACEHOLDERS` (per-view phase/description), unknown `view` → overview. |
| `src/lib/nav.ts` | Final admin groups (Platform/Commerce/Finance/Configuration/Security), `adminMobileNav` (pinned Overview/Creators/Orders/Withdrawals), `adminMoreNav` (12 remaining items), `isNavItemActive` (unchanged). |
| `src/features/admin/withdrawals/...` | `WithdrawalsManagement.tsx`, `useAdminWithdrawals.ts` (paged `admin_withdrawals` RPC, `PAGE_SIZE` 20, stats via `admin_withdrawal_stats()` passthrough). |
| `src/features/admin/hooks/useAdminRealtime.ts` | Channel `admin-finance`; **registry-driven** (P16) over `ADMIN_REALTIME_WATCHED_TABLES` (11 tables: withdrawals, ledger_entries, payments, orders, bookings, products, sessions, session_slots, reconciliation_findings, reconciliation_sweeps, platform_settings) — each event runs that table's **exact** invalidator in `invalidation.ts` via a 750 ms dedupe batcher (`realtimeInvalidate.ts`) + `emitRealtimeNotice` (platform_settings stays quiet). |
| `src/lib/queryClient.ts` | `queryClient` (stale 30s, gc 5m, no refetch-on-focus, retry 401/403/404/PGRST116 = 0) + `queryKeys` (`adminWithdrawals(status,page)`, `adminWithdrawalStats`, `adminOverview(from,to)`, `adminCreators(search,status,role,page)`, `adminCreator(id)`, `adminCreatorAudit(userId,page)`, `adminProducts(search,status,priceMin,priceMax,page)`, `adminProduct(id)`, `adminSessions(search,status,page)`, `adminSession(id)`, …). |
| `src/components/admin/*` (Phase 2) | Shared pool: `DataTable` + `sort.ts` (`sortRows`/`toggleSortDirection`), `FilterBar`, `SearchInput` (debounced 300 ms), `PageMetaBar`, `TabPanel`, `AuditStampChip`. |
| `src/features/admin/hooks/useAdminPagedQuery.ts` (Phase 2) | List factory returning `{rows,totalCount,isLoading,error,isFetching,refetch}`; no override of the queryClient defaults; `keepPreviousData`. |
| `src/features/admin/hooks/useAdminOverview.ts` (Phase 3→4) | `useAdminOverview({from,to,enabled})` consuming `admin_platform_stats` (+ `adminOverviewPresetRange` / `ADMIN_OVERVIEW_PRESET_DAYS` for 7/30/90/365-day presets); `keepPreviousData`, 30 s stale, **60 s polling** (`refetchInterval`). |
| `src/features/admin/overview/...` (Phase 4) | **The Overview module** (§18.9, fully implemented): `pages/OverviewPage.tsx` (stat grid + alerts aside + recent activity + period selector + refresh), `lib/period.ts` (UI presets 7/30/90 d, default 30; URL `?from&to` yyyy-mm-dd; window ≤ 90 d + `from <= to` validation; day-boundary→ISO RPC conversion), `lib/alerts.ts` (pure derivation: payments captured > 24 h via `aged_payments`; approved withdrawals > 7 d from `admin_withdrawals('approved')` page-0 queue; reconciliation findings; webhook `—` guard; `isPlatformStatsEmpty`), `hooks/useAdminOverviewPeriod.ts` (URL↔range), `hooks/useAdminApprovedQueue.ts` (approved page-0, cap 100, key under `['admin-overview']` prefix so realtime invalidation applies), `components/PeriodSelector|StatsGrid|AlertsPane|ActivityPanels`. Every stat card carries the AUTHORITATIVE chip (all values are server window sums; **no client money math** per §21 rule 2). |
| `src/features/admin/creators/...` (Phase 5) | **The Creators module** (§18.1, fully implemented): `pages/CreatorsPage.tsx` (searchParams `q`/`status`/`role`/`page`, debounced `SearchInput`, `FilterBar`, `DataTable` → `/admin/creators/:id`, `PageMetaBar` AUTHORITATIVE), `pages/CreatorDetailPage.tsx` (suspension banner, "Moderation & access" card — suspend/restore, role, storefront visibility — via these RPCs all PIN-gated, 4 `StatCard`s, `TabPanel` Overview/Activity (P8/10/11 notes)/Audit paginated feed), `lib/creatorMeta.ts` (status/role/visibility meta + `auditActionMeta` + `describeCreatorChange`), `hooks/useAdminCreators.ts` (`useSetCreatorStatus`/`useSetRole`/`useSetStorefrontVisible` — opens PIN modal when no valid token). Backed by migration `20260922000000_admin_creators.sql` (RPCs `admin_creators`, `admin_creator`, `admin_set_creator_status`, `admin_set_role`, `admin_set_storefront_visible`, `admin_creator_audit` — all SECURITY DEFINER, grant to `authenticated` only; `p_limit`/`p_offset` pagination per Phase 3 convention). |
| `src/features/admin/catalogue/...` (Phase 6) | **The Catalogue module** (§18.2, fully implemented): `pages/ProductsPage.tsx` + `pages/SessionsPage.tsx` (debounced search, status `FilterBar`, price-bound inputs on products, `DataTable` → `/admin/products|sessions/:id`, `Pagination`, Empty/Error/skeleton), `pages/ProductDetailPage.tsx` + `pages/SessionDetailPage.tsx` (4 `StatCard`s, "Moderation & merchandising" rows archive/restore/publish-activate + featured/bestseller each typed-confirm + PIN, Listing + fee-breakdown panels, owner links → `/admin/creators/:id`; session adds slot-occupancy grid; product adds signed-URL `ProductFilePreview`), `lib/catalogueMeta.ts` + `productsUrlState.ts` + `sessionsUrlState.ts`, `hooks/useAdminCatalogue.ts` (`useAdminProducts/Product/Sessions/Session` + `useModerateProduct`/`useModerateSession` PIN-gated). Backed by migration `20260922000001_admin_catalogue.sql` (RPCs `admin_products`, `admin_product`, `admin_sessions`, `admin_session`, `admin_moderate_product`, `admin_moderate_session`; `p_limit`/`p_offset`; no `merch_tags` column — merchandising is `is_featured`/`is_bestseller`; PIN params end `text default null`). |
| `src/components/admin/PageMetaBar.tsx` + `StatCard` (Phase 4) | `StatCard` gained an optional `source?: {label, kind}` chip (authoritative = green dot); PageMetaBar reused for the "Updated HH:MM:SS" label (from `generated_at`) + Ledger/Orders/Payouts authoritative sources. |
| `src/features/admin/hooks/useAdminCsvExport.ts` (Phase 2) | PIN-gated client-side CSV export (`hasValidToken` false → opens `AdminPinModal`). |
| `src/features/admin/lib/types.ts`, `api.ts`, `errors.ts`, `invalidation.ts` (Phase 3/5/6) | RPC contract doc in `types.ts` (Row/List `{rows,total_count}` vs single-jsonb aggregates) + `AdminPlatformStats`/`AdminWithdrawalStatsJson`/`AdminCreator`/`AdminCreatorDetail`/`AdminCreatorAuditRow`/`CreatorWriteResult`/`ProductStatusFilter`/`SessionStatusFilter`/`AdminProduct`/`AdminCatalogueCreator`/`AdminProductSales`/`AdminProductDetail`/`AdminSession`/`AdminSessionOccupancy`/`AdminSessionBookings`/`AdminSessionDetail`/`CatalogueWriteResult`; `fetchAdminWithdrawalStats()`/`fetchAdminPlatformStats(from,to)`/`fetchAdminCreators`/`fetchAdminCreator`/`fetchAdminCreatorAudit`/`fetchAdminProducts`/`fetchAdminProduct`/`fetchAdminSessions`/`fetchAdminSession`/`adminModerateProduct`/`adminModerateSession`; SQLSTATE 22023 date-range error mapping + `CREATOR_ERROR_MESSAGES` (creator_not_found, invalid_role, cannot_demote_last_admin, pin_required) + `CATALOGUE_ERROR_MESSAGES` (product_not_found, session_not_found, invalid_status, pin_required, not_authorized; `Invalid price range.` → "Please enter valid price bounds."); `adminQueryKeys.overview` + `invalidateCreator` (list + detail + audit prefix + `['admin-overview']`) + `invalidateCatalogue` (admin-products/admin-sessions/admin detail/overview + public products/sessions/storefront prefixes). |
| `src/lib/listUrlState.ts`, `src/lib/csv.ts` (Phase 2) | URL-state contract §10.3 (parse/format/serialize, page-reset, date/enum validation) + CSV helpers (`rowsToCsv`, `downloadCsv`, `csvFilename`). |
| `src/components/ui/ConfirmDialog.tsx` (Phase 2) | Upgraded with typed-input confirm mode (`confirmType: {label, value}`); confirm stays disabled until exact match. |
| `e2e/admin-smoke.spec.ts` + `playwright.config.ts` + `scripts/provision-e2e-admin.mjs` (Phase 17) | Release smoke: signs in a live admin (provisioned/ensured by the script; creds cached at `%TEMP%\supabase-e2e.json`, consumed via `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`; absent ⇒ suite skips) and asserts the 8 §20 screens render — Overview, Creators detail, Order detail, Payment detail, Withdrawals detail, Reconciliation, Settings, Audit. `npm run test:e2e`. |
| `supabase/seed.sql` + `supabase/tests/admin_acceptance.sql` (Phase 17) | Acceptance dataset + evidence suite (58 assertions) for the architecture §21 criteria; `supabase/tests/run-regression.mjs` runs all `*_regression.sql` (727 assertions, Rollback-safe). |

### 4.3 Verified schema constants (authoritative — cite these, do not guess)

- **`profiles`**: `id, email, name, username, avatar_url, bio, social_links jsonb, role ∈ (creator, admin),
  is_suspended bool, storefront_visible bool, phone, terms_accepted_at, payout_details jsonb, created_at, updated_at`.
  No customer role exists.
- **`products`**: `creator_id, title, description, price numeric(12,2), thumbnail_url, file_path, merch_tags,
  is_featured, is_bestseller, status ∈ (draft, published, archived)`, `created_at, updated_at`.
- **`sessions`**: `creator_id, title, description, duration_minutes, price, status ∈ (active, inactive, archived),
  is_featured, is_bestseller`, timestamps.
- **`session_slots`**: `session_id, start_time, end_time, status ∈ (available, reserved, booked, cancelled)`.
- **`orders`**: `product_id (on delete set null), seller_creator_id, buyer_creator_id, buyer_name, buyer_email,
  gross_amount, commission_rate, commission_amount, transaction_fee_rate, transaction_fee_amount,
  creator_net_amount, fee_config_version, status ∈ (pending, paid, failed, refunded)`. No stored product title.
- **`bookings`**: mirror for sessions (`session_id`, `slot_id` both `on delete set null`), same buyer + fee
  snapshot columns, `status ∈ (pending, confirmed, cancelled, completed, refunded)`, meeting_link, jsonb flags.
- **`payments`**: `reference_type ∈ (order, booking), reference_id, seller_creator_id, razorpay_order_id,
  razorpay_payment_id, amount, currency (INR), status ∈ (created, pending, authorized, captured, failed, refunded),
  verified_at`.
- **`ledger_entries`** (append-only truth): `creator_id, type ∈ (sale, withdrawal, withdrawal_reversal, adjustment),
  amount, reference_type, reference_id, balance_before, balance_after`. **No title column** — history titles are a
  live JOIN to `products.title / sessions.title` (risk R10: a deleted product leaves a null title).
- **`withdrawals`** (post-00012 manual flow): `status ∈ (pending, approved, rejected, completed)`; columns
  `reference_id` (Manual UTR), `reviewed_by, reviewed_at, account_holder_name, account_number, ifsc_code`
  (bank-detail snapshot); legacy `razorpay_payout_id, payout_status_details` (retired auto-flow, display-only).
- **`platform_settings`** single-row: `commission_rate, transaction_fee_rate, currency, minimum_withdrawal_amount,
  version, updated_by, updated_at`.
- **`creator_storefront`** (one row per creator): identity, bio, socials, `is_published`, theming jsonb,
  payout/bank config fields.
- **Reuse these RPCs/views**: `profile_storefront` view; `is_admin()`, `creator_balance_summary`,
  `creator_transactions`, `creator_orders`, `creator_bookings`, `admin_withdrawals`, `review_withdrawal`,
  `complete_withdrawal`, `create_withdrawal_reservation`, `platform_fee_split`, `update_platform_settings`,
  `confirm_payment_capture`, `fail_payment`, `refund_payment`, `expire_stale_checkout` (service-role),
  `storefront_stats`, `username_available`, `is_creator_public`, `complete_booking`, merch-tag RPCs.
  Aggregate RPCs (Phase 3, single-jsonb returns): `admin_withdrawal_stats()`,
  `admin_platform_stats(p_from, p_to)` (see §18.10 for exact field semantics).

### 4.4 Verified grants / RLS baseline

- Every core table has an `*_admin_all` policy (profiles, products, sessions, session_slots, orders, bookings,
  payments, ledger_entries, withdrawals, creator_storefront, testimonials, faq_items, product_access) plus
  `platform_settings_admin_write`. Admin reads via RLS are possible, but Admin **lists** still go through RPCs
  for consistent pagination/search/derived fields.
- `review_withdrawal` / `complete_withdrawal` / `admin_withdrawals` granted to `authenticated` but are
  `SECURITY DEFINER` with internal `is_admin()` checks → safe.
- **R9 is CLOSED (Phase 0)**: `create_withdrawal_reservation(uuid, numeric, text)` EXECUTE was revoked from
  `authenticated`; `service_role` is the sole direct caller (the `create-withdrawal` edge function). The RPC's
  internal authorization now also accepts a `service_role` caller (`auth.uid()` is NULL for the service key,
  so the previous creator/admin-only check could never pass there) while keeping the creator/admin checks as
  defence-in-depth.
- **Admin audit substrate exists (Phase 0)**: `admin_audit_log` — append-only, RLS `select` for `is_admin()`,
  **no** insert/update/delete grants or policies; writer is the SECURITY DEFINER `admin_audit(action,
  entity_type, entity_id, details)` (admin-checked, stamps `auth.uid()`), granted to `authenticated`.
- `confirm_payment_capture`, `fail_payment`, `refund_payment`, `expire_stale_checkout` are **service-role only** —
  the platform has **no admin refund path** today (risk R5). Phase 9 adds an admin-gated wrapper.
- `product-files` storage: owner-only policies (unchanged) plus **admin read policy** `product_files_admin_read`
  (Phase 0) so admins can preview private product files; owners still cannot read others' files.
- **`storefront_themes` (Phase 17 polish, migration `20260930000000_admin_grant_polish.sql`)**: default grants
  had left `TRUNCATE/REFERENCES/TRIGGER` residue for `authenticated` (the original fix revoked only
  SELECT/INSERT/UPDATE/DELETE). Now revoked **all** from `anon`/`authenticated` and re-granted **SELECT only**
  to `authenticated` (theme rows are public read; writes go through admin RPCs). Security audit asserts this
  exact posture.

### 4.5 Key verified behaviors to respect

- Fee math is snapshotted in `orders`/`bookings` by `platform_fee_split()` at purchase time — never recompute
  history from live settings.
- Ledger is append-only; `balance_after = round(balance_before + amount, 2)`; per-type sign CHECK;
  `sale`/`withdrawal_reversal` credit, `withdrawal`/`adjustment` debit (adjustment sign from caller).
- Manual withdrawal lifecycle: reservation debits immediately (`withdrawal` ledger entry); approve keeps the
  debit; reject appends `withdrawal_reversal` crediting back; complete requires a Manual reference/UTR.
  `review_withdrawal`/`complete_withdrawal` enforce admin via `is_admin()`.
- `slot_unavailable` booking failure leaves `payment.status = captured` + failed booking + **no ledger credit**,
  only a jsonb flag on the payment — surfaced only by reconciliation scanning (risks R6/R7).
- Realtime publication covers **all 11 watched admin tables** — the Phase 0 five `orders, bookings, payments,
  ledger_entries, withdrawals` (migration 00001) plus Phase 16 additions `products, sessions, session_slots,
  reconciliation_findings, reconciliation_sweeps, platform_settings` (migration
  `20260930000001_admin_performance.sql`, idempotent conditional `alter publication`, full `*` payload, no replica
  identity change); `expire_stale_checkout` runs via pg_cron (migration 00015).
- Edge functions: `create-checkout-intent`, `verify-payment`, `razorpay-webhook` (**payout.* events are ACKed with
  no effect** — legacy), `create-withdrawal` (payout-details validation + bank snapshot), `get-delivery`
  (signed URLs), `save-storefront` (single enforced config write path); shared `_shared/http.ts`, `_shared/razorpay.ts`.
- Storefront Builder is **real and full-featured** and must be reused for themes:
  `src/features/storefront/builder/{StorefrontBuilderView, EditorToolbar, EditorCanvas, InspectorPanel, StructurePanel}.tsx`
  plus `src/features/storefront/lib/themeVars.ts`, `storefront.ts`, `sections.ts`.
- **No `storefront_themes` table exists** — the Theme Library is greenfield (Phase 7).

## 5. Architectural constraints and principles

1. **Read-first operational surface.** Query via RPCs; page size within 20–100; server-driven search /
   pagination / filters; server-computed totals via window `count(*) over ()` — never fetch-all-then-count.
2. **Server is the source of truth for every state transition.** Direct `insert/update/delete` from Admin
   browser clients on financial/lifecycle state is forbidden. Every write goes through a `SECURITY DEFINER`,
   admin-gated RPC that reproduces the exact rules already proven in existing functions.
3. **Money actions are double-confirmed and traceable.** Every financial write records an `admin_audit_log` row,
   stamps the actor, and (for money) requires the Admin PIN verification step before execution.
4. **Never re-implement.** Reuse `is_admin()`, the `admin_*` RPC pattern, status meta
   (`src/features/finance/lib/status.ts`), `Amount`/`StatusPill`/ui components, `AdminLayout`, nav structure,
   `queryKeys` convention, and existing edge functions (`save-storefront`, `get-delivery`).
5. **Financial truth is derived from `ledger_entries`.** Admin dashboards label each figure as **authoritative**
   (from ledger / orders / payments) or **derived / approximate** (JOIN-fallible titles, capped counts, period
   aggregates). When ledger-derived and order-derived totals differ, the difference is a **reconciliation
   finding**, never silently smoothed away in the UI.
6. **RLS is the security backstop; RPCs are the ergonomic layer.** Every new RPC: `security definer`,
   `set search_path = public`, and `if not public.is_admin() then raise exception 'Forbidden'`.
7. **Suspended means suspended.** A suspended creator is excluded from `profile_storefront`, is unreachable via
   sales, and Admin surfaces must show a suspended banner in every module that displays that creator.
8. **Single currency (INR).** `Amount` formatting uses the one supported currency; the currency setting is
   display-only, not a conversion mechanism.
## 6. Admin information architecture

### 6.1 Navigation groups (final)

Admin chrome keeps `AdminLayout` (desktop `adminNavSections` sidebar, mobile `adminMobileNav` bottom bar +
`adminMoreNav` "More"). Final nav:

**Overview**
- Overview → `/admin`

**Platform**
- Creators → `/admin?view=creators`
- Products → `/admin?view=products`
- Sessions → `/admin?view=sessions`
- Theme Library → `/admin?view=themes`
- Clipping → `/admin?view=clips`

**Commerce**
- Orders → `/admin?view=orders`
- Bookings → `/admin?view=bookings`
- Payments → `/admin?view=payments`
- Transactions & Ledger → `/admin?view=transactions`

**Finance**
- Balances → `/admin?view=balances`
- Withdrawals → `/admin?view=withdrawals` *(live)*
- Reconciliation → `/admin?view=reconciliation`
- Revenue → `/admin?view=revenue`
- Profit → `/admin?view=profit`

**Configuration**
- Settings (fees & platform) → `/admin?view=settings`

**Security**
- Audit Log → `/admin?view=audit`

Mobile: Overview, Creators, Orders, Withdrawals pinned to bottom nav; everything else under "More".

### 6.2 Capability register (verb → module → screen)

| ID | Capability | Module | Primary screens |
|---|---|---|---|
| C-GOV | Govern admin roles | Security | Settings, Audit Log |
| C-CRE | List/search/inspect creators, suspend/restore, role change | Creators | Creators list, Creator detail |
| C-STF | Inspect storefront config + published state; disable storefront | Creators | Creator detail (Storefront tab) |
| C-PRO | List/search/inspect products, archive/restore, feature-flag | Catalogue | Products list, Product detail |
| C-SES | List/search/inspect sessions, archive/restore, feature-flag | Catalogue | Sessions list, Session detail |
| C-THM | Govern prebuilt theme library; publish/compose/duplicate themes | Themes | Theme Library, Theme workspace |
| C-ORD | List/search/inspect orders, buyer cohort | Commerce | Orders list, Order detail |
| C-BOK | List/search/inspect bookings, confirm/cancel | Commerce | Bookings list, Booking detail |
| C-PAY | List/search payments; capture/fail/refund ops | Payments | Payments list, Payment detail |
| C-TRN | Platform-wide ledger of every financial movement | Ledger | Transactions & Ledger |
| C-BAL | Every creator balance + invariant health | Balances | Balances |
| C-WDR | Adjudicate withdrawals end-to-end | Withdrawals | Withdrawals, Withdrawal detail |
| C-REC | Automated invariant/coverage reconciliation + fixing toolkit | Reconciliation | Reconciliation |
| C-REV | Platform revenue summary + trend + export | Revenue | Revenue |
| C-PRF | Platform profit/net after actual & estimated gateway fees | Profit | Profit |
| C-FEE | Configure commission / transaction-fee / minimum-withdrawal | Settings | Settings |
| C-OPS | Operational alerts & health signals | Overview, Reconciliation | Overview, Reconciliation |
| C-CLP | Run clipping campaigns: author briefs, review clips, verify views, approve rewards, close & reconcile | Clipping | Campaigns list, Campaign detail, Submission detail |

## 7. Route tree (final)

Query state for sections (matches existing `AdminPage` switch); real routes for details and theme work:

```
/admin                                    AdminPage (view switch; default 'overview')
/admin?view=creators|products|sessions|themes
/admin?view=orders|bookings|payments|transactions
/admin?view=balances|withdrawals|reconciliation|revenue|profit
/admin?view=settings|audit
/admin?view=clips                              Clipping campaigns list (full page; detail owns every action)

/admin/creators/:id                        Creator detail (real page replaces Placeholder)
/admin/products/:id                        Product detail        (new route)
/admin/sessions/:id                        Session detail        (new route)
/admin/themes/new                          Theme workspace — create (new route)
/admin/themes/:id                          Theme workspace — edit (new route)
/admin/orders/:id                          Order detail (real page replaces Placeholder)
/admin/bookings/:id                        Booking detail (real page replaces Placeholder)
/admin/payments/:id                        Payment detail        (new route)
/admin/withdrawals/:id                     Withdrawal detail (real page replaces Placeholder)
/admin/clips/campaigns/new                 Campaign creation (full page; the only create entry point)
/admin/clips/campaigns/:id                 Campaign detail: lifecycle, budget, edit form, participants, scoped queue, report
/admin/clips/submissions/:id               Submission review: checklist, verified views, approve/reject/defer

/403 | /404 | /500                         Existing error pages (unchanged)
```

Notes
- No new top-level segments outside `/admin`; everything stays under the existing `RequireAdmin` group.
- Theme workspace is only reached from Theme Library. Creator-side theme apply lives inside the existing creator
  Storefront builder (modal), never on an Admin route.
- Detail routes render full-page `LoadingState`/`ErrorState`/`EmptyState` per §17.

## 8. Navigation behavior contract

- Active state: reuse `isNavItemActive` (`src/lib/nav.ts`) unchanged — it already handles `/admin?view=X` and
  `/admin/<entity>/<id>` highlighting.
- Add new entries to `adminNavSections`, `adminMobileNav`, `adminMoreNav` (themes, transactions, balances,
  reconciliation, revenue, profit, audit; re-label groups as in §6.1). Each item keeps a lucide icon.
- URL state is the source of truth: sidebar highlights, back buttons, and browser history must agree because
  list filters also live in query params (§10.3).

## 9. Application shell and shared UI

- `AdminLayout` remains the wrapper: `AppShell` + desktop sidebar + mobile bottom nav + `useAdminRealtime` +
  `RealtimeNotice` toast mounting. No new layout shell.
- Every Admin page uses a consistent scaffold: `PageHeader` (title, description, optional primary action,
  optional right-side meta / last-updated) + content area + `Pagination` footer.
- Standard states (reuse `src/components/ui/*`):
  - Loading: `LoadingState` / `ListSkeleton` / `StatCardSkeleton`.
  - Empty: `EmptyState` (title + guidance + optional CTA).
  - Error: `ErrorState` (message + Retry) wired to RPC errors (e.g. "Forbidden", "Rate limit").
  - Confirmation: `ConfirmDialog`; destructive / money actions add **typed-input confirm** (type `ARCHIVE` /
    creator username / amount) to prevent misclicks.
  - Status: `StatusPill` + `*StatusMeta` maps in `src/features/finance/lib/status.ts` (extend with
    `withdrawalStatusMeta` for `pending|approved|rejected|completed`, payment-ops, reconciliation-severity).
  - Money: `Amount` (rupees, two decimals, display-only currency source).
- New shared components introduced **once** in Phase 3: `DataTable` (columns, rows, row-link, sortable headers),
  `FilterBar` (status + date-range + type selects appended to the URL query), `SearchInput` (debounced 300 ms),
  `PageMetaBar`, `AuditStampChip` (read-only actor + timestamp), `TabPanel` (thin HeroUI-tabs wrapper).
  All other Admin components are feature-scoped.

## 10. Admin data-access architecture

### 10.1 Rules

- **Lists**: dedicated `admin_<entity>` RPCs mirror the proven `admin_withdrawals` pattern:
  - zero-arg defaults → "recent first, page 0, all statuses";
  - params: `p_search`, status filter, `p_from`/`p_to` date range, `p_page`/`p_limit` (LIMIT capped ≤ 100);
  - returns rows + `total_count` via window `count(*) over ()`;
  - `SECURITY DEFINER`, `set search_path = public`, guard `if not public.is_admin() then raise exception 'Forbidden';`;
  - prefetch buyer-derived fields server-side (e.g. `username`, `store_name`) to avoid client fan-out.
- **Details**: by-id RPC or direct RLS `select` (admin policy exists on every table) — direct select preferred
  for speed; any derived enrichment (titles, trace-chain) stays server-side in the RPC/view.
- **Writes**: always RPCs. Inventory of write RPCs (existing + new) is per-module; every one is admin-guarded,
  audit-stamping (§14), and (for money) PIN-verified (§11).

### 10.2 Query layer (front-end)

- All Admin reads through TanStack Query. New hook `useAdminQuery` / `useAdminPagedQuery` wraps `useQuery` with
  the established `queryClient` defaults (stale 30s, retry rules, no refetch-on-focus).
- `queryKeys` convention (already started): `adminWithdrawals(status,page)`, `adminWithdrawalStats`
  → extend with scoped keys: `adminCreators(search,status,page)`, `adminProducts(...)`, `adminSessions(...)`,
  `adminOrders(...)`, `adminBookings(...)`, `adminPayments(...)`, `adminTransactions(...)`,
  `adminBalances(...)`, `adminRevenueSummary(range)`, `adminProfit(range)`, `adminReconciliationRun`,
  `adminAudit(search,actor,range,page)`, `adminThemes(status)`, `adminSettings`. No key collisions with
  creator keys (`['admin-…']` prefix).
- Mutations: `useMutation` with `mutationKey` aligned to the write RPC; on success invalidate the exact keys
  the write affects (§10.4) and surface a single success toast; never optimistic-update money rows.

### 10.3 List URL state (search/filter/pagination contract)

Every Admin list encodes its view state in the query string so it is shareable and back-button safe:

```
/admin?view=orders&q=<search>&status=<s>&from=<yyyy-mm-dd>&to=<yyyy-mm-dd>&page=0
```

Rules: `page` resets to 0 on any filter/search change; `q` is debounced 300 ms; status/date options come from
the `FilterBar`; unknown/invalid values are dropped, not errored; `total_count` drives the `Pagination` footer.

### 10.4 Invalidation registry (single source of truth)

Define a table in `src/features/admin/lib/invalidation.ts` mapping each write RPC → set of query keys to
invalidate, e.g. `refund_payment` → `[adminPayments, adminOrders, adminBookings, adminWithdrawals?…, adminReconciliationRun, adminRevenueSummary, adminProfit]`. Realtime invalidations (below) reuse the same registry so a row change anywhere converges the same keys.

## 11. Authentication and authorization architecture

### 11.1 Layers (defense in depth)

| Layer | Mechanism | Where |
|---|---|---|
| 1. Route guard | `RequireAdmin` (front-end) → redirect `/403` | `src/app/guards.tsx` |
| 2. RLS row security | `*_admin_all` policies on all core tables | migrations |
| 3. RPC guard | `is_admin()` raise-exception inside every `security definer` RPC | DB functions |
| 4. Admin PIN (money/security writes) | `admin_pin` hash on `profiles` + `admin_verify_access(pin)` RPC; session flag re-verified per money action | Phase 1/9+ |
| 5. Audit | `admin_audit_log` rows for every admin write | Phase 0/5+ |

- Admin identity is a `profiles.role = 'admin'` row (there is no separate table). `is_admin()` is reused for
  every check. Granting admin = one trusted RPC `admin_set_role` (Phase 5) that also writes an audit row.
- Admins are also creators in this model (role is a single scalar); the Admin UI never conflates "logged-in as
  admin" with "admin owns this creator's data".

### 11.2 Admin PIN (secondary verification)

- New (migration `20260921000001_admin_auth.sql`, Phase 1): `admin_pin_hash text`,
  `admin_pin_set_at timestamptz`, `admin_pin_last_changed_at timestamptz` on `profiles` (nullable). **Deviation —
  argon2 unavailable:** this Supabase PG17 / `pgcrypto` 1.3 build rejects `gen_salt('argon2id')`, so the hash is
  **bcrypt cost 12** (`crypt(pin, gen_salt('bf', 12))`). RPC surface: `admin_set_pin(p_pin, p_pin_token default
  null)` (first-time set needs no token, changes need a valid one; validates 6 digits + no reuse of previous 3),
  `admin_verify_access(p_pin)` → `{ ok, token, expires_at }` (rate-limited to 5 failed attempts per rolling minute
  via the `admin_audit_log` counter), `admin_pin_status()` → `{ pin_set, set_at, last_changed_at, expiry_minutes,
  failed_attempts, rate_limited }`, `admin_check_pin_expiry(p_token)`, `admin_token_valid(p_token)`, and
  `admin_rotate_token_secret(p_pin_token)`. All `security definer`, search_path `public, extensions`, execute
  granted to `authenticated` only; internal helpers (`admin__b64url_encode/decode`, `admin__issue_token`,
  `admin__token_payload`) have execute revoked from every API role.
- Stateless signed token: `base64url({ sub, iat, exp })` + `.` + hex(HMAC-SHA256(body, secret)). Base64url
  helpers strip the newlines that Postgres `encode(..., 'base64')` inserts every 76 chars (live-found bug, fixed
  via `fix_b64url.sql`). Verification checks signature + `exp > now()` + `sub = auth.uid()`. HMAC secret sealed in
  `app_settings` (RLS on, zero grants), 32 random bytes, rotated via `admin_rotate_token_secret`. TTL default 10
  minutes in `platform_settings.admin_pin_expiry_minutes` (check 1..1440).
- PIN reuse window: `admin_pin_history(admin_id, pin_hash, seq bigint identity, created_at)` keeps the last 3
  hashes; ordering by the identity `seq` column (deterministic even within one transaction — `created_at default
  now()` ties), live-found bug fixed via `fix_pin_seq.sql`.
- UI (Phase 1): `AdminPinProvider`/`useAdminPin` hold the token in React state only (never `localStorage`);
  per-second expiry countdown clears it at 0 and re-prompts. `AdminPinModal` (6-digit entry, inline errors,
  attempts-remaining + lockout countdown), `AdminPinPanel` (set/change/lock/reset-admin-sessions) surfaced in the
  admin Settings view (`?view=settings`), `AdminForbiddenGate` + `useIsAdmin` wrapping every admin view. `profiles`
  column-level grants (which exclude `admin_pin_*`) required `PROFILE_COLUMNS` in `src/lib/api.ts` to replace all
  `select('*')`. Later phases call `admin_token_valid()` before every FIN/SEC WRITE (§11.3 fits) and re-prompt via
  the provider's `openPinModal()`.
- Session verification (migration `20261010000000_admin_pin_session.sql`): one PIN entry per login session.
  Successful `admin_verify_access` upserts `admin_pin_grants(user_id, granted_at, expires_at = now() + 12h)` —
  RLS on, zero grants, DEFINER-only. `admin_token_valid(NULL/empty)` answers from the caller's live grant row
  instead of the HMAC; presented tokens keep the exact HMAC path, so all ~50 existing call sites are unchanged
  and conditional-PIN RPCs (which only reach the check when a PIN is required) are unaffected. New RPCs:
  `admin_pin_session_status()` (read-only `{verified, expires_at}` probe for silent restore; false for
  non-admins) and `admin_pin_revoke_grant()` (own row only, audited; called before sign-out). Secret rotation
  deletes every grant. Client: `AdminPinProvider` restores via the probe on mount/account change, `waitForUnlock()`
  resolves silently when verified and throws `AdminUnlockCancelled` on dismiss, mutations send `pin_token: null`,
  and no bearer credential is stored client-side. Ends on: logout (revoke), 12h expiry, secret rotation, manual
  lock, or account switch (grant is bound to `auth.uid()`).

### 11.3 Action classification

| Class | Examples | Guard |
|---|---|---|
| READ | any list/detail | RLS / RPC |
| OP WRITE | archive product, assign tags, confirm booking | RPC (is_admin) + audit |
| SEC WRITE | role change, suspend, PIN change, audit export | RPC + audit + PIN |
| FIN WRITE | approve/reject/complete withdrawal, refund, adjustment, fee update | RPC + audit + PIN |

## 12. Financial single-source-of-truth rules

These rules are non-negotiable for every Admin money screen.

1. **Ledger is truth for creator balances.** `creator_balance_summary` (or equivalent aggregation) is the only
   balance displayed; never a SUM over orders.
2. **Orders/bookings are truth for what was sold** (buyer, gross, fee snapshot). Payments are truth for money
   movement to/from Razorpay. When these disagree → reconciliation finding, surfaced on Reconciliation.
3. **Never mutate history.** Fee changes only affect new purchases (`fee_config_version`); ledger rows are never
   edited — corrections are new `adjustment` entries.
4. **Rounding.** All money columns are `numeric(12,2)`; every computed split rounds to 2 dp exactly as
   `platform_fee_split` does today. Admin UI must display, not re-derive, these values.
5. **INR only.** Single `currency` from `platform_settings` (default `INR`); display uses `Amount`.
6. **Derived figures are labeled.** Trend charts, cohorts, and period totals are labeled "derived (computed on
   request)" while ledger-backed figures are labeled "authoritative".
7. **Clipping money follows the same rules.** `clip_reward` ledger rows are positive credits like `sale`;
   the lock is a reward-level fact (`clip_rewards.status`), never a ledger mutation; withdrawability is
   `creator_spendable_balance()` (ledger − locked), enforced inside the withdrawal reservation, never by
   hiding UI. The Balances Available column is a display-only derivation of that formula.

## 13. Fee and commission architecture

- Single source of fee values: `platform_settings` (`commission_rate`, `transaction_fee_rate`,
  `minimum_withdrawal_amount`) managed only via `update_platform_settings` (extended, Phase 13).
- Every sale snapshots its own fees in the order/booking row (`platform_fee_split()`). Admin fee-value changes
  must not recompute prior rows; only "fee config version used" (`fee_config_version`) is shown on history.
- Creator payout-eligibility (minimum withdrawal amount) is enforced server-side by `create-withdrawal()` /
  `create_withdrawal_reservation`; Admin surface shows the current minimum and per-creator available balance.
- Admin never edits prices or fees on a creator's product; that belongs to the creator account.

## 14. Audit architecture

Implementing table `public.admin_audit_log` (Phase 0, migration `20260921000000_admin_foundation.sql`):

```
id uuid pk default gen_random_uuid()
actor_id uuid not null references profiles(id) on delete restrict
action  text not null              -- e.g. 'withdrawal.approve', 'product.archive', 'refund'
entity_type text not null, entity_id uuid
details jsonb not null default '{}'
created_at timestamptz not null default now()
```

- Writer: the SECURITY DEFINER helper `admin_audit(action, entity_type, entity_id, details)` (admin-checked
  `is_admin()`, stamps `auth.uid()` as `actor_id`, validates non-empty action/entity_type, returns the new id) —
  implemented and granted to `authenticated` in Phase 0. Later admin-gated write RPCs may instead insert their
  own row inside the same transaction (keeping audit atomic with the money change); either way all writes are
  definer-side, never direct client inserts.
- Immutability/retention: no UPDATE/DELETE grants on the table; read via RLS `is_admin()`; retention defined
  in Settings (default keep-all); export as CSV (SEC WRITE/PIN-verified).
- Every audit row stores `details` with before/after of the changed state (for FIN writes include amounts and
  balances) so the Audit Log can answer "what was touched, by whom, when, what changed".

## 15. Realtime architecture (per surface)

- **Channel already exists** (`admin-finance`) and is **registry-driven** (Phase 16): one subscription loop over
  `ADMIN_REALTIME_WATCHED_TABLES` (17 tables) — `withdrawals, ledger_entries, payments, orders, bookings,
  products, sessions, session_slots, reconciliation_findings, reconciliation_sweeps, platform_settings,
  autodm_requests, clip_campaigns, clip_campaign_participants, clips, clip_reviews, clip_rewards`. Each
  event runs that table's exact invalidator from `invalidation.ts` (§10.4) through a trailing **750 ms dedupe
  batcher** (`realtimeInvalidate.ts`, `REALTIME_INVALIDATE_DEDUPE_MS`) — a single refetch per burst; no new
  channels. `platform_settings` events invalidate quietly (no toast).
- Per-surface policy:
  - **Withdrawals queue**: persistent realtime (as today) — the queue is the flagship live surface.
  - **Payments / Orders / Bookings lists**: realtime invalidate lists (cheap, useful); **Payment detail** uses
    **polling (15 s)** for accuracy on a money operation screen.
  - **Overview dashboard**: polling (60 s) + manual refresh + realtime invalidation of the same keys; labels
    "updated" timestamp.
  - **Balances / Ledger / Reconciliation reports / Revenue / Profit / Audit / Themes / Settings**: render-on-
    request with explicit Refresh; realtime invalidates settings/balances too but no push rendering.
- All notifications flow through `emitRealtimeNotice`/`RealtimeNotice` (registry supplies per-table notice copy; a
  750 ms event batcher dedupes bursts on top of the existing 1.5 s notice dedupe) — never raw toasts per row.

## 16. Performance architecture

- RPC LIMIT cap (≤100) — server never returns unbounded rows; `total_count` via window function; indexes
  already present for most admin paths (`…_status_idx`, `…_creator_id_idx`, `ledger_entries_creator_created_idx
  (creator_id, created_at desc)`).
- Missing indexes to add (Phase 0/3): platform-wide "recent first" scans — `orders(created_at desc, status)`,
  `bookings(created_at desc, status)`, `payments(created_at desc, status)`, `withdrawals(created_at desc, status)`,
  `ledger_entries(created_at desc)`, `admin_audit_log(created_at desc)` (all added Phase 0);
  `creator_storefront(is_published)` already exists; `storefront_themes(created_at desc)` is added with the table itself in Phase 7.
- **Phase 16 index final pass** (migration `20260930000001_admin_performance.sql`): 8 covering indexes for the
  canonical list paths — `orders(product_id,status)`, `bookings(session_id,status)`,
  `ledger_entries(reference_type,reference_id)`, `payments(reference_type,reference_id,created_at desc)`,
  `payments(status,created_at desc)`, `withdrawals(status,updated_at desc)`, `profiles(role,created_at desc)`,
  `payment_events(created_at desc)`.
- **Perf envelope enforcement**: every admin list RPC measured page-0 at seed scale (≥ 100 creators / 10k orders /
  5k payments) against a < 2000 ms budget — self-seeding SQL regression `supabase/tests/admin_performance_regression.sql`
  (in-transaction, ROLLBACK) plus the dev-only `?view=benchmark` harness (`BenchmarkPage`) in the UI.
- Search: LIKE/ILIKE on bounded columns (`id`, `username`, `email`, `title`, `buyer_email`, Manual `reference_id`)
  via the RPC `p_search`; no full-text engine required at Admin scale; cite R10-safe fallback: after product
  deletion the title JOIN returns null → display `(deleted product)`.
- Dashboard aggregates are computed by a single `admin_revenue_summary`-style RPC (period buckets returned
  server-side); the browser never aggregates full tables.
- Detail pages fetch one row + one trace query; trace queries are intentionally shallow (max 3 hops).

## 17. Error / empty / loading / confirmation architecture

| Condition | Behavior |
|---|---|
| Loading | `ListSkeleton` in tables/cards; `StatCardSkeleton` in stat grids; full-page `LoadingState` for details; navigation never blocks — row-level skeletons. |
| Empty | `EmptyState` per view with contextual copy and, where meaningful, a CTA (e.g. "No pending withdrawals"). Empty results must never look like errors. |
| Error | `ErrorState` + Retry; RPC `Forbidden`/rate-limit mapped to specific guidance; mutation errors inline in the dialog, never lost toasts. |
| Unauthorized mid-session | PIN expired → re-auth modal; role revoked → `RequireAdmin` redirects `/403`; row-level RLS denial → `ErrorState`. |
| Confirmation | Read actions: none. OP/SEC/FIN writes: `ConfirmDialog`. Destructive (archive, refund, reject, suspend): **typed-input confirm** (type the entity's short name or `amount`). Money actions also demand PIN (§11.2). |
| Undo / reversal | Withdrawals: reject auto-reverses via `withdrawal_reversal`. Other corrections are new `adjustment` entries (documented, auditable) — Admin UI never deletes a financial row. |
## 18. Module architectures and page specifications

Format per page: **Route | Purpose | Data | Sources | Reuse | New code | Actions | Permissions | Filters/Search/Sort |
Pagination | URL state | Realtime | States | Confirmations | Security | Financial impact | Dependencies**.

---

### 18.1 Creators module (C-CRE, C-STF)

Architecture rules
- Identity = `profiles` (role `creator` or `admin`; `is_suspended`, `storefront_visible`). No customer role.
- Moderate by suspend (affects storefront visibility + reachability) and storefront-hide. Never delete a
  creator with financial history (FK RESTRICT on `ledger_entries`/`withdrawals`).
- Role change (`creator` ↔ `admin`) is SEC WRITE + audit + PIN.
- Creator financials reuse `creator_balance_summary`, `creator_transactions`, `creator_orders`,
  `creator_bookings`, `admin_withdrawals` — no new money logic.

#### Page: Creators list
- **Route** `/admin?view=creators`
- **Purpose** Browse/search all creators; spot suspended / no-storefront / high-revenue accounts; jump to detail.
- **Data** `profiles` (id, username, name, email, role, is_suspended, storefront_visible, created_at) +
  derived: balance (from ledger), orders count, GTV, last order at. Server-side via `admin_creators` RPC.
- **Sources** `admin_creators(p_search, p_status: all|suspended|active, p_role, p_from, p_to, p_page, p_limit)`.
- **Reuse** `DataTable`, `FilterBar`, `SearchInput`, `Pagination`, `StatusPill`, `Amount`, `Avatar` (existing
  `Avatar`/`initials`), `PageHeader`, `queryKeys.adminCreators`.
- **New code** list row component, `useAdminCreators` hook.
- **Actions** Row click → detail; suspend/unsuspend quick-action (PIN + typed confirm); storefront-hide/show.
- **Permissions** READ: RPC (is_admin); OP/SEC writes: `admin_set_creator_status` RPC, audit, PIN.
- **Filters/Search/Sort** search: username/name/email; status: all|active|suspended; role: creator|admin;
  date range: joined; sort: created_at desc (default), name, balance.
- **Pagination** 20/page, `total_count`; URL `status`, `q`, `page`.
- **URL state** `view=creators&q&status&role&page`.
- **Realtime** realtime invalidation of `adminCreators` on withdrawals/ledger (balance/orders derived caches).
- **States** `ListSkeleton` / `EmptyState` ("No creators match") / `ErrorState`.
- **Confirmations** suspend/unsuspend: typed `username`; PIN modal.
- **Security** RPC-only reads of email; no bulk export without PIN.
- **Financial impact** none (derived figures labeled "authoritative balance" from ledger).
- **Dependencies** Phase 5 (RPC `admin_creators`, `admin_set_creator_status`).

#### Page: Creator detail
- **Route** `/admin/creators/:id`
- **Purpose** Full account view: identity, storefront state, financials, moderation, audit trail.
- **Data** profile; storefront config (`creator_storefront` incl. `is_published`); balance summary
  (`creator_balance_summary`); recent transactions (`creator_transactions`, first page); recent orders/bookings
  (reuse creator RPCs); withdrawals (`admin_withdrawals` filtered by creator); audit rows for this entity.
- **Sources** by-id `admin_creator(id)` (profile + storefront + balance + counts) + reuse the creator RPCs.
- **Reuse** `TabPanel` (Profile / Storefront / Financials / Orders / Bookings / Withdrawals / Audit),
  `AuditStampChip`, `Amount`, `StatusPill`, existing meta maps.
- **New code** tab components, storefront-config read grid, `useAdminCreator(id)`.
- **Actions** Suspend/restore; storefront hide/show; publish-state read-only; role change; note that account
  deletion is out-of-scope (record retained; suspend is the operational control).
- **Permissions** SEC WRITE preactions: suspend/role = PIN + audit. Financial tabs read-only.
- **Filters/Search/Sort** tabs internally: transactions/order/bookings lists reuse their list contracts but
  scoped to creator; no cross-entity search here.
- **Pagination** each list tab paginated (20).
- **URL state** `/admin/creators/:id` + optional `tab` param.
- **Realtime** realtime invalidation on ledger/withdrawals/orders/bookings for this creator (shared registry).
- **States** full-page `LoadingState`; `EmptyState` if creator not found; `ErrorState` on forbidden.
- **Confirmations** suspend typed `username`; PIN for suspend/role-change.
- **Security** email shown only to admin; role-change guarded; no client-side writes.
- **Financial impact** read-only; exact balances from ledger only.
- **Dependencies** Phase 5.

---

### 18.2 Catalogue module: products & sessions (C-PRO, C-SES)

**IMPLEMENTED 2026-09-22** — migration `20260922000001_admin_catalogue.sql` (applied live; regression 87/87
PASS) + module `src/features/admin/catalogue/`. Deviations from the spec below, all recorded in adminphase §9:
`p_limit`/`p_offset` instead of `p_page`; **no `merch_tags` column** — merchandising rides `is_featured`/
`is_bestseller`; moderation PIN params end `text default null` (live `42P13` fix); list sources expose fee-
snapshot `sales` aggregates instead of a scoped booking/order list, and detail pages show inline fee breakdown +
occupancy instead of TabPanel order/access tabs (order/booking explorer lands in Phase 8).

Architecture rules
- Products `status ∈ (draft, published, archived)`; sessions `status ∈ (active, inactive, archived)`.
  Archive is the admin moderation control; there is no paused state — archive/unarchive only.
- Owner protection: product/session deletion FKs are `set null` / UI-guarded for creators; Admin never deletes —
  archive. Historical order rows keep their fee snapshot; titles are live JOINs → show `(deleted item)` when null.
- Featured/bestseller flags are supported columns; Admin may change them (governance) via a moderation RPC —
  they drive creator-storefront merchandising.
- Product delivery files live in `product-files` storage bucket; add an admin read policy (Phase 0) for preview.

#### Page: Products list
- **Route** `/admin?view=products`
- **Purpose** Browse/search all products platform-wide; spot drafts, archived, unmoderated, low/high price.
- **Data** `products` + creator username/name; counts per status; price; featured/bestseller; last update.
- **Sources** `admin_products(p_search, p_status: all|draft|published|archived, p_creator, p_price_min,
  p_price_max, p_merch_tag, p_page, p_limit)`.
- **Reuse** `DataTable`, `FilterBar`, `SearchInput`, `Pagination`, `StatusPill`, `Amount`, `MerchTagChips`.
- **New code** row component, `useAdminProducts`.
- **Actions** Row → detail; quick archive/restore (typed confirm); toggle featured/bestseller (OP write).
- **Permissions** READ: RPC; OP writes: `admin_moderate_product` RPC + audit.
- **Filters/Search/Sort** search: title/creator; status; merch tag; price range; sort: created_at, price, updated.
- **Pagination** 20/page; `total_count`.
- **URL state** `view=products&q&status&tag&page`.
- **Realtime** realtime invalidate on product table changes (extend registry), no persistent channel needed.
- **States** `ListSkeleton` / `EmptyState` / `ErrorState`.
- **Confirmations** archive: typed `ARCHIVE`; featured toggle: `ConfirmDialog`.
- **Security** RPC-only; no storage file read on list (thumbnail comes from `thumbnail_url` public image or
  signed URL only on detail).
- **Financial impact** none (price display only).
- **Dependencies** Phase 6 (+Phase 0 product-files admin policy).

#### Page: Product detail
- **Route** `/admin/products/:id`
- **Purpose** Inspect a single listing: content, pricing, delivery file, sales, revenue, trace to orders.
- **Data** product row; creator link; orders referencing it (`admin_orders` filtered by product, reuse
  `creator_orders` logic server-side); GTV, units, fee snapshots; product_access count; file preview (signed URL
  via existing `get-delivery` pattern / storage admin policy).
- **Sources** by-id admin RPC + `admin_orders` scoped by product.
- **Reuse** stat cards (`StatCard`), `Amount`, `StatusPill`, `DataTable`, `TabPanel` (Overview / Orders / Access).
- **New code** file-preview component (signed URL), `useAdminProduct(id)`.
- **Actions** Archive/restore; featured/bestseller; view order list; download/preview delivery file (admin).
- **Permissions** OP write via moderation RPC; SEC read (file) via signed URL access.
- **Filters/Search/Sort** orders tab reuses order list contract scoped by product.
- **Pagination** orders tab 20/page.
- **URL state** `/admin/products/:id`.
- **Realtime** invalidation on orders/ledger for revenue figures (registry).
- **States** full-page `LoadingState`; `EmptyState` if deleted (render `(deleted item)`); `ErrorState`.
- **Confirmations** archive typed; file access is read-only.
- **Security** signed URLs expire; admin policy on `product-files` (Phase 0) limits to admins.
- **Financial impact** read-only; revenue figures derived from orders (authoritative) with fee split shown.
- **Dependencies** Phase 6.

#### Page: Sessions list
- **Route** `/admin?view=sessions`
- **Purpose** Browse/search all sessions; spot inactive/archived, high-value sessions, capacity signals.
- **Data** sessions + creator; price; duration; status; slots available/booked; featured/bestseller.
- **Sources** `admin_sessions(p_search, p_status: all|active|inactive|archived, p_creator, p_page, p_limit)`
  (+ slot availability aggregate).
- **Reuse** same shared list components; `DurationBadge` (existing formatting helpers).
- **New code** row component, `useAdminSessions`.
- **Actions** Row → detail; archive/restore; featured toggle (OP).
- **Permissions** READ: RPC; OP: `admin_moderate_session` + audit.
- **Filters/Search/Sort** search: title/creator; status; sort: created_at, price, duration.
- **Pagination** 20/page.
- **URL state** `view=sessions&q&status&page`.
- **Realtime** invalidate on sessions/slots changes.
- **States** standard.
- **Confirmations** archive typed; featured confirmed.
- **Security** RPC-only.
- **Financial impact** none.
- **Dependencies** Phase 6.

#### Page: Session detail
- **Route** `/admin/sessions/:id`
- **Purpose** Inspect a session: slots, occupancy, bookings, revenue, fee snapshot, meeting logistics.
- **Data** session; slots (status aggregate); bookings (reuse booking RPC scoped to session); GTV/revenue;
  buyer contacts only where bookings exist; `meeting_link` handling same as creator view (link displayed,
  sensitive).
- **Sources** by-id admin RPC + scoped booking list.
- **Reuse** stat cards, `DataTable`, `TabPanel`, `Amount`, `StatusPill`.
- **New code** slot-occupancy grid, `useAdminSession(id)`.
- **Actions** Archive/restore; view bookings; confirm/complete booking actions delegated to booking module
  (link-out to `/admin/bookings/:id`).
- **Permissions** OP write via moderation RPC.
- **Filters/Search/Sort** bookings tab scoped by session.
- **Pagination** bookings 20/page.
- **URL state** `/admin/sessions/:id`.
- **Realtime** invalidation on bookings/slots.
- **States** standard; session deleted → `(deleted item)`.
- **Confirmations** archive typed.
- **Security** buyer contact details only within booking records; never in list pages.
- **Financial impact** read-only; revenue from bookings (authoritative).
- **Dependencies** Phase 6.
### 18.3 Themes module (C-THM) — prebuilt storefront themes

Architecture rules
- **Greenfield table** `public.storefront_themes`:
  `id uuid pk, name text, description text, thumbnail_url text, theme_config jsonb (storefront theming schema
  identical to `creator_storefront`'s theming jsonb), status ∈ (draft, published, archived), created_by uuid
  refs profiles, created_at, updated_at`.
  RLS: `admin_all` policy (insert/update/delete admin; select admin + creator). No anon select.
- **Compatibility contract**: a theme is a **storefront-config candidate** — exactly the theming + section JSON
  the real storefront renders, validated against the same schema used by `save-storefront`
  (`themeVars.ts`, `sections.ts`). A creator "apply theme" copies chosen fields into their `creator_storefront`,
  which they can then edit freely.
- **The Admin composer is not a new builder** — it reuses `StorefrontBuilderView`, `EditorCanvas`,
  `InspectorPanel`, `StructurePanel`, `EditorToolbar` with a "theme mode": the working copy lives in
  `storefront_themes.theme_config` instead of `creator_storefront`, and publishes via `admin_save_theme` /
  `admin_publish_theme` instead of `save-storefront`.
- Creator-side apply: RPCs `list_published_themes()` (creator) + `creator_apply_theme(p_theme_id)` that copies
  a *whitelisted subset* of theme_config fields into the caller's `creator_storefront` (only the fields the
  storefront actually supports; never `id`/`slug`/socials/account data). Entry point: a "Themes" modal from the
  creator Storefront builder toolbar. Theme application is reversible by the creator via the normal editor;
  it never touches orders/payments.

#### Page: Theme Library
- **Route** `/admin?view=themes`
- **Purpose** Govern the prebuilt theme catalogue: list all (draft/published/archived), duplicate, publish,
  archive, edit.
- **Data** `storefront_themes` + created_by username; thumbnails; used-by count (derived — how many
  `creator_storefront` rows reference `applied_theme_id`; add that column in Phase 7) .
- **Sources** `admin_themes(p_status, p_page, p_limit)`.
- **Reuse** `DataTable`, `StatusPill`, `PageHeader`, thumbnail image.
- **New code** theme-card grid (cover + status + actions), `useAdminThemes`.
- **Actions** New theme → `/admin/themes/new`; Edit → `/admin/themes/:id`; Duplicate (new draft copy of
  theme_config); Publish/Unpublish; Archive. All via `admin_save_theme`, `admin_duplicate_theme`,
  `admin_publish_theme`, `admin_set_theme_status`.
- **Permissions** OP/SEC writes; all RPC-guarded + audit.
- **Filters/Search/Sort** search name; status filter; sort created_at.
- **Pagination** 20/page.
- **URL state** `view=themes&status&q&page`.
- **Realtime** none required (on-demand + invalidation).
- **States** `ListSkeleton`; `EmptyState` "No themes yet — create your first".
- **Confirmations** publish/archive typed; duplicate confirmed.
- **Security** admin-only write RPCs; no anonymous access; theme_config validated server-side.
- **Financial impact** none.
- **Dependencies** Phase 7 (table + RPCs + workspace routes).

#### Page: Theme workspace (create & edit)
- **Route** `/admin/themes/new` and `/admin/themes/:id`
- **Purpose** Compose a prebuilt theme with the real builder; preview against a canonical storefront shell;
  publish for creator use.
- **Data** theme row (or blank draft); section palette; theme properties; live preview.
- **Sources** `get_storefront_theme(id)` RPC; `admin_save_theme(p_theme_id, p_name, p_description,
  p_theme_config, p_thumbnail_url)`; `admin_publish_theme(p_theme_id)`.
- **Reuse** `StorefrontBuilderView`/`EditorCanvas`/`InspectorPanel`/`StructurePanel`/`EditorToolbar` (theme mode),
  existing section components, `themeVars.ts`.
- **New code** theme-workspace wrapper (mode flag, save/publish bar, draft status), preview shell that renders
  the theme_config against a neutral sample creator (username placeholder), `useAdminThemeWorkspace(id)`.
- **Actions** Save draft; Publish; Archive; Preview toggle; Validate (local schema validation against existing
  section rules before save).
- **Permissions** OP/SEC writes via admin RPCs + audit; local validation only — server re-validates.
- **Filters/Search/Sort** section palette search (reuse builder's existing palette).
- **Pagination** n/a (single canvas).
- **URL state** `/admin/themes/:id` (or `/new`), `tab=preview|sections|settings`.
- **Realtime** none.
- **States** full-page `LoadingState`; `ErrorState` on load/save; `EmptyState` for delete/absent theme.
- **Confirmations** publish → typed confirm; archive → typed; leaving unsaved changes → discard dialog.
- **Security** theme_config never applied server side without admin RPC; JSON schema-validated; audit on
  publish/save.
- **Financial impact** none.
- **Dependencies** Phase 3 shared `Modal`+`ConfirmDialog` usage; Phase 7 backend + builder reuse.

#### Creator-side theme apply (not an Admin route, but part of the theme module)
- Entry: Storefront builder toolbar → "Prebuilt themes" modal (list `list_published_themes()`).
- Apply → `creator_apply_theme(p_theme_id)` (creator-guarded: `auth.uid()` must equal storefront owner or admin
  acting with explicit record). Result: `creator_storefront`'s theming jsonb updated; creator keeps editing
  freedom; no history mutation; audit not required (creator action), but checkout/transaction integrity untouched.
- If a theme is archived after creators applied it, their storefronts keep the applied values (copy-on-apply).
- **Dependencies** Phase 7 (creator RPCs + modal in creator builder).

**IMPLEMENTED (Phase 7)** — `migration 20260923000000_admin_themes.sql` + `supabase/tests/admin_themes_regression.sql`
(61 assertions, green). Notes vs spec: `used_by` is a derived column returned by `admin_themes` /
`get_storefront_theme` / `list_published_themes` (not a join-time count); `creator_storefront.applied_theme_id`
is provenance only — apply is copy-on-apply so the theme row is not referenced after; the workspace's client-side
`validateThemeConfig` mirrors the DB `_admin_validate_theme_config` exactly; `admin_audit` records
`admin.theme.create / save / duplicate / publish / status`. Frontend: `ThemeLibraryPage`, `ThemeWorkspacePage` +
`ThemeWorkspaceView` (shared builder panels against `EXAMPLE_STOREFRONT`), `useAdminThemes`/`themesApi`/
`themesUrlState`/`themesMeta`/`validateThemeConfig`, creator `ThemesModal` via `EditorToolbar.onPrebuiltThemes`,
`invalidateThemeApply`. Verification: tsc/eslint clean, 142 Vitest tests green, production build + dev smoke on :5174.

---

### 18.4 Commerce module: orders & bookings (C-ORD, C-BOK)

Architecture rules
- Orders trace: `orders` → `payments` (reference_type='order') → `ledger_entries` (reference) → withdrawal.
  Display the full chain on detail with each hop's status and amounts.
- Buyer PII (`buyer_email`, `buyer_name`) appears only on order/booking detail and buyer-cohort views — never
  on exports without PIN, never on list rows by default (collapsed column).
- Fee snapshot columns are the authoritative per-order economics; gross − commission − transaction_fee =
  creator_net (verify but do not recompute — display snapshot).
- Completed bookings have `meeting_link`; a `slot_unavailable` failure is a reconciliation-class issue (see §18.7).
- Refunds here on orders/bookings are *driven from the Payments module* (§18.5) — the single refund entry point.

#### Page: Orders list
- **Route** `/admin?view=orders`
- **Purpose** Platform-wide order ledger: who bought what from whom, at what fee split, in what state.
- **Data** order rows + item title (JOIN, R10-fallback `(deleted item)`), creator, buyer email (collapsed),
  gross/commission/net, status, created.
- **Sources** `admin_orders(p_search, p_status: all|pending|paid|failed|refunded, p_from, p_to, p_creator,
  p_payment_status, p_page, p_limit)`.
- **Reuse** `DataTable`, `FilterBar`, `SearchInput`, `Pagination`, `Amount`, `StatusPill`, `PageHeader`.
- **New code** order row, `useAdminOrders`, buyer-cohort panel (aggregate by buyer_email with order counts+total
  — derived, labeled).
- **Actions** Row → order detail; buyer-cohort search & expand.
- **Permissions** READ: RPC.
- **Filters/Search/Sort** search: order id, item title, buyer email, creator; status; payment status; date range;
  sort: created_at desc, gross.
- **Pagination** 20/page; `total_count`.
- **URL state** `view=orders&q&status&from&to&page`.
- **Realtime** invalidate on orders/payments/ledger table events (registry).
- **States** standard; buyer panel loading uses `StatCardSkeleton`/`ListSkeleton`.
- **Confirmations** none (read surface).
- **Security** email collapsed by default; no bulk PII export without PIN (SEC).
- **Financial impact** authoritative per-order economics displayed from snapshot.
- **Dependencies** Phase 8.

#### Page: Order detail
- **Route** `/admin/orders/:id`
- **Purpose** Full trace for one digital-product purchase: buyer, item, fees, payment, ledger credit, delivery,
  refund state.
- **Data** order; product (title/price/status; `(deleted item)` if null); payment(s); ledger entry(ies)
  (sale/adjustment/refund-related); product_access record; delivery link (signed URL, reuse `get-delivery`).
- **Sources** by-id `admin_order(id)` + payment/ledger lookup RPCs.
- **Reuse** `TabPanel`, trace widget (new shared `TraceChain`), `Amount`, `StatusPill`, `AuditStampChip`,
  buyer-address display.
- **New code** `TraceChain` component (order→payment→ledger→withdrawal; formatted hops),
  `useAdminOrder(id)`.
- **Actions** Read-only by default; if payment captured and order `paid`, refund is a link-out to
  `/admin/payments/:id` (single entry point). Delivery-link regenerate (read/OP).
- **Permissions** READ: RPC; delivery regenerate: OP (signed URL) + audit.
- **Filters/Search/Sort** n/a (single entity).
- **Pagination** n/a.
- **URL state** `/admin/orders/:id`.
- **Realtime** poll payment status? No — payment changes arrive via realtime invalidate; detail refetches.
- **States** `LoadingState`; `EmptyState` if order/ledger missing; `ErrorState` on RPC denial.
- **Confirmations** refund link-out carries context; no inline destructive action.
- **Security** buyer email visible here (authorized admin); ledger immutable (read-only).
- **Financial impact** displays snapshot gross/commission/net; refund reflects only via Payments module.
- **Dependencies** Phase 8 (+Phase 9 refund link-out).

#### Page: Bookings list
- **Route** `/admin?view=bookings`
- **Purpose** Platform-wide 1:1 session bookings; occupancy, confirmations, cancellations, no-shows.
- **Data** bookings + session title (JOIN fallback), slot times, creator, buyer email (collapsed), status,
  fee snapshot, gross/net.
- **Sources** `admin_bookings(p_search, p_status: all|pending|confirmed|cancelled|completed|refunded,
  p_scope: all|upcoming|past, p_from, p_to, p_page, p_limit)` (+ `slot_unavailable` flag filter).
- **Reuse** shared list components.
- **New code** booking row with slot-time formatting (`formatDateTime`), `useAdminBookings`.
- **Actions** Row → detail; upcoming/past scope toggle; slot-unavailable filter surfaces reconciliation issues.
- **Permissions** READ: RPC; confirm/cancel are detail-page actions (OP) via booking RPCs.
- **Filters/Search/Sort** search: booking id, session title, buyer email, creator; status; scope; date range.
- **Pagination** 20/page.
- **URL state** `view=bookings&q&status&scope&from&to&page`.
- **Realtime** invalidate on bookings/slots/orders/payments.
- **States** standard.
- **Confirmations** none on list.
- **Security** as orders list.
- **Financial impact** authoritative fee snapshot displayed.
- **Dependencies** Phase 8.

#### Page: Booking detail
- **Route** `/admin/bookings/:id`
- **Purpose** Full trace for a session purchase including slot state, meeting logistics, payment, ledger,
  completion/cancellation.
- **Data** booking; session (+ `(deleted item)` fallback); slot (time/status); buyer; fee snapshot;
  payment(s); ledger entries; `meeting_link`; cancellation reason/flag; audit.
- **Sources** by-id `admin_booking(id)` + payment/ledger lookups.
- **Reuse** `TraceChain`, `TabPanel`, `Amount`, `StatusPill`, `FormField`/`TextareaField` for cancellation reason.
- **New code** booking follow-up actions panel (confirm/cancel/complete), `useAdminBooking(id)`.
- **Actions** Confirm booking (if pending); Cancel (with required reason — writes `cancelled_at`/reason, and if
  paid, redirects operator to refund flow → Payments); Mark completed (sets completed, keeps ledger).
- **Permissions** OP writes via `admin_confirm_booking` / `admin_cancel_booking` / `admin_complete_booking`
  RPCs + audit; cancel with money → PIN (FIN).
- **Filters/Search/Sort** n/a.
- **Pagination** n/a.
- **URL state** `/admin/bookings/:id`.
- **Realtime** invalidate registry incl. slots.
- **States** standard + `slot_unavailable` warning banner when flag set and payment captured (reconciliation
  guidance).
- **Confirmations** cancel: typed session title + reason; money cancel prompts refund flow.
- **Security** meeting link on this page only; RPCs enforce state-transition legality (idempotent replays).
- **Financial impact** cancellation of a paid booking does not auto-credit; operator uses refund entry point.
- **Dependencies** Phase 8 (+Phase 9).
### 18.5 Payments module (C-PAY)

Architecture rules
- Payments are the money-movement truth to/from Razorpay. Status enum:
  `created | pending | authorized | captured | failed | refunded`. Events arrive via `razorpay-webhook`
  (raw-body HMAC verified; `payment.*` events applied by `confirm_payment_capture`/`fail_payment`/`refund_payment`
  — all **service-role only**, so the Admin UI can never call them directly).
- **Refund path (new, closes risk R5)**: add `admin_refund_payment(p_payment_id, p_reason, p_pin_token)`
  — `SECURITY DEFINER`, `is_admin()` + PIN check, then internally invokes `refund_payment` on the existing
  engine (reuses idempotency, captures refund amount, ledger reversal via `adjustment`, order/booking →
  `refunded`/`cancelled`). One entry point; never client-side refunds.
- Payment detail is the money-operation screen: **poll 15 s**, explicit Refresh, PIN-gated refunds, badge on
  all money amounts, `verified_at` shown.
- Legacy `payout.*` webhook events are ACKed-with-no-effect; do not give them UI presence beyond an informational
  note in the payment events feed.

#### Page: Payments list
- **Route** `/admin?view=payments`
- **Purpose** Platform-wide view of every payment attempt: status distribution, aged captures, failures, refunds.
- **Data** payments + creator, reference type/id, amount, razorpay ids, status, verified_at, created/updated.
- **Sources** `admin_payments(p_search, p_status: all|created|pending|authorized|captured|failed|refunded,
  p_type: order|booking, p_from, p_to, p_page, p_limit)` + `refund_flag`/`slot_unavailable` derived columns.
- **Reuse** list components, `StatusPill`, `Amount`, `Pagination`.
- **New code** payment row, aged-payment highlight rule (captured > 24 h without full booking → warning),
  `useAdminPayments`.
- **Actions** Row → payment detail.
- **Permissions** READ: RPC.
- **Filters/Search/Sort** search: payment id, razorpay order/payment id, reference id; type; status; date range;
  age buckets (e.g. `>=2d`).
- **Pagination** 20/page.
- **URL state** `view=payments&q&status&type&from&to&page`.
- **Realtime** realtime invalidate; no push for immutable money rows beyond cache.
- **States** standard.
- **Confirmations** none.
- **Security** razorpay IDs shown (operator-only); no PII here by default.
- **Financial impact** read-only status ledger (pre-operation).
- **Dependencies** Phase 9 (RPC `admin_payments`).

#### Page: Payment detail
- **Route** `/admin/payments/:id`
- **Purpose** The operations desk for one payment: full state, events, buttons to capture/fail/refund,
  trace to order/booking and ledger.
- **Data** payment; payment events feed (webhook-derived, deduplicated); linked order or booking; ledger
  entries for the reference; creator summary; verified_at; jsonb flags.
- **Sources** by-id `admin_payment(id)` (payment + events + reference summary) — new RPC; reuse reference
  lookups (`admin_order(id)` / `admin_booking(id)`).
- **Reuse** `TraceChain`, `TabPanel`, `FormField`/`TextareaField` (refund reason), `ConfirmDialog` (typed),
  PIN modal, `Amount`, `StatusPill`.
- **New code** payment-events feed, operation panel, `useAdminPayment(id)`.
- **Actions** (guard transitions are legal — RPC enforces; buttons only enabled for legal transitions)
  - Capture (authorized → captured): calls `admin_capture_payment` wrapper (internally `confirm_payment_capture`).
  - Fail (created/pending/authorized → failed): `admin_fail_payment` wrapper.
  - Refund (captured → refunded): `admin_refund_payment` — **FIN write**: typed reason + PIN; shows expected
    refund amount (= gross − captured fees as recorded) and ledger reversal consequence in the confirm text.
  - Link-out to order/booking detail; link-out to ledger.
- **Permissions** FIN writes: PIN + audit; read: RPC.
- **Filters/Search/Sort** n/a (single entity).
- **Pagination** n/a.
- **URL state** `/admin/payments/:id`.
- **Realtime** poll 15 s + realtime invalidate.
- **States** `LoadingState`; `EmptyState` (payment deleted/never existed); `ErrorState` incl. "Illegal transition".
- **Confirmations** refund = typed amount + reason + PIN; capture/fail = `ConfirmDialog`.
- **Security** wrappers re-verify `is_admin()`; event payloads never rendered raw (structured list).
- **Financial impact** THE money screen: refund triggers ledger `adjustment` reversal and order/booking status
  changes atomically server-side; display consequence preview.
- **Dependencies** Phase 9 (`admin_capture_payment`, `admin_fail_payment`, `admin_refund_payment`,
  `admin_payment(id)`).

---

### 18.6 Transactions & Ledger module (C-TRN, C-BAL)

Architecture rules
- Ledger = immutable audit trail of money per creator. Platform-wide ledger is a **read-only union** view over
  `ledger_entries` + type + joined titles/creator/bank reference: `admin_transactions` RPC.
- Adjustments are the only creator-facing correction primitive: add `admin_add_adjustment(p_creator_id, p_amount,
  p_reason, p_pin_token)` — FIN write; positive/negative `amount` mapped to ledger `adjustment` with sign rules
  identical to existing engine; requires reason; audit + PIN; labeled "piecework correction" (not a refund;
  refunds go through Payments).
- Balances always equal the running `balance_after` of the latest ledger entry per creator
  (`creator_balance_summary` semantics). A mismatch anywhere is a reconciliation finding.

#### Page: Transactions & Ledger
- **Route** `/admin?view=transactions`
- **Purpose** Platform-wide financial movement feed: every sale, withdrawal, reversal, adjustment.
- **Data** ledger entries + creator, type, amount with sign + balance_before/after, item title (JOIN fallback),
  reference (order/booking/withdrawal/manual UTR), created_at. Each row shows **final balance after**.
- **Sources** `admin_transactions(p_type: all|sale|withdrawal|withdrawal_reversal|adjustment, p_from, p_to,
  p_creator, p_page, p_limit)`. Platform total (net) derived with label "derived platform total".
- **Reuse** `DataTable`, `FilterBar`, `Pagination`, `Amount`, `StatusPill`-style type chips.
- **New code** ledger row with sign coloring, `useAdminTransactions`.
- **Actions** Row drill (order/booking/payment/withdrawal detail); adjustment button (FIN, PIN) when a
  creator correction is needed; CSV export of current page (SEC/PIN).
- **Permissions** READ: RPC; adjustments/export: SEC FIN + PIN + audit.
- **Filters/Search/Sort** type; creator; date; search reference_id; sort created_at desc.
- **Pagination** 20/page.
- **URL state** `view=transactions&q&type&from&to&page`.
- **Realtime** invalidate on ledger_entries events.
- **States** standard.
- **Confirmations** adjustment modal (reason + amount + PIN); export PIN.
- **Security** immutable read; adjustments appended, never edited.
- **Financial impact** read-only ledger + adjustment entry point (FIN).
- **Dependencies** Phase 10 (`admin_transactions`, `admin_add_adjustment`, Phase 0 audit writer).

#### Page: Balances
- **Route** `/admin?view=balances`
- **Purpose** One screen: every creator's available balance and health, sorted by exposure.
- **Data** per creator: current balance (**authoritative**, ledger-derived), pending withdrawal debits (reserved),
  available-to-withdraw, last activity; invariant flag (per §18.7 check).
- **Sources** `admin_balances(p_search, p_sort: balance|pending|name, p_page, p_limit)` serving
  `creator_balance_summary`-equivalent data platform-wide + a ledger-invariant scan flag.
- **Reuse** `StatCard` grid, `DataTable`, `Amount`, `StatusPill`.
- **New code** balance row, `useAdminBalances`.
- **Actions** Row → creator detail (financials tab); run invariant re-check link (→ Reconciliation).
- **Permissions** READ: RPC.
- **Filters/Search/Sort** search creator; sort balance desc/asc, name.
- **Pagination** 20/page.
- **URL state** `view=balances&q&sort&page`.
- **Realtime** invalidate on ledger/withdrawals events (keeps numbers live without polling all rows).
- **States** standard; invariant warning banner when any flag set.
- **Confirmations** none.
- **Security** balances read-only; no export without PIN.
- **Financial impact** pure truth-display; corrected only via withdrawals/adjustments/refunds (all FIN).
- **Dependencies** Phase 10 (`admin_balances`).

---

### 18.7 Reconciliation module (C-REC)

Architecture rules
- A single `admin_run_reconciliation(p_since)` RPC executes all checks server-side in one transaction-safe sweep
  and returns `{ findings[] }`. Findings are **materialized** to `reconciliation_findings(id, kind, severity,
  entity_type, entity_id, details, created_at, resolved_at, resolved_by)` for persistence and resolution
  tracking (table added Phase 12; RLS admin-only).
- Check catalogue (each is a labelled finding):
  1. **Ledger invariant**: per creator `perfect(hsum) → balance_after` and `balance_after = balance_before+amount`.
  2. **Capture/ledger coverage**: every `payment.status = captured` must have a `sale` ledger entry for the
     reference (`orders`↔ledger, `bookings`↔ledger) — catches `slot_unavailable` orphans (R6/R7).
  3. **Orders/payments symmetry**: every `order.status = paid` ↔ exactly one captured payment of the same
     reference; `refunded` ↔ refunded payment; `failed` → no ledger credit.
  4. **Withdrawal debits**: every pending/approved withdrawal has a matching `withdrawal` ledger entry; rejected
     has `withdrawal_reversal`; completed has Manual reference_id; approved-but-never-completed beyond N days
     (configurable) flagged as aged.
  5. **Fee snapshot sanity**: `gross − commission − transaction_fee = creator_net` within 0.01 and non-negative;
     snapshots present on all paid rows.
  6. **Dangling identifiers**: `reference_type/id` pointing at missing orders/bookings/products (deleted titles).
  7. **Platform revenue cross-check**: orders-derived platform take vs ledger-derived; differences are findings.
  8. **Orphan payments**: `authorized`/`captured` older than thresholds never completed (aged), created-stuck.
- Operator resolution: each finding → either "auto-restore" action (e.g. re-run `complete_booking`/`fail_payment`
  wrappers) or "manual note" (resolved with reason + audit). Resolution is FIN/SEC guarded. Never an automatic
  engine write from the browser.

#### Page: Reconciliation
- **Route** `/admin?view=reconciliation`
- **Purpose** Run the invariant sweep, review findings by severity/kind, resolve with tracked audit, and see
  aged/in-flight items for operational health.
- **Data** findings list; summary counts by kind/severity; last run time + duration; health pane (aged payments,
  orphan `slot_unavailable`, approved-stale withdrawals, webhook failures surfaced from events).
- **Sources** `admin_run_reconciliation(p_since)` (on-demand); `admin_reconciliation_findings(p_status, p_kind,
  p_page, p_limit)`; `admin_resolve_finding(p_finding_id, p_resolution, p_pin_token)`.
- **Reuse** stat cards, `DataTable`, `FilterBar`, `Pagination`, `StatusPill` (severity), `ConfirmDialog`.
- **New code** findings table, resolution modal, health pane, `useAdminReconciliation`.
- **Actions** Run sweep (manual, confirmed); expand finding → linked detail; resolve (typed + reason + PIN);
  filter by kind/severity/open.
- **Permissions** Reads: RPC; run: OP; resolve/money-restore: FIN SEC + PIN + audit.
- **Filters/Search/Sort** kind; severity; open/resolved; date; sort severity desc, created desc.
- **Pagination** 20/page.
- **URL state** `view=reconciliation&status&kind&page`.
- **Realtime** invalidate on ledger/orders/payments/bookings (registry) — not push.
- **States** `LoadingState` while sweep runs (long-op notice + result), `EmptyState` "All checks passed".
- **Confirmations** run sweep and resolves confirmed; auto-restore actions typed.
- **Security** findings are admin-only; resolution stamped (resolved_by, resolved_at) + audit.
- **Financial impact** the only screen that officially reconciles ledger↔orders↔payments; fixes are performed
  through existing engines (booking complete / payment fail / manual adjustment), never ad-hoc SQL.
- **Dependencies** Phase 12 (`reconciliation_findings` table, RPCs).

---

### 18.8 Withdrawals module (C-WDR) — extend the live surface

Architecture rules (respect existing verified logic)
- Lifecycle RPCs already exist and are correct: `create_withdrawal_reservation`, `review_withdrawal` (approve/
  reject), `complete_withdrawal` (Manual reference/UTR mandatory; conflicting replays reported, never
  overwritten), `admin_withdrawals` (paged). **Do not rewrite them.**
- The only backend gap is risk **R9** (client can mint a reservation): revoke `authenticated` execute on
  `create_withdrawal_reservation` (Phase 0) — the creator still uses the `create-withdrawal` edge function
  (service-role) which validates payout details + writes the bank snapshot.
- Stats: existing client computes stats by fetching up to 500 rows/status and summing amounts client-side
  (`useAdminWithdrawalStats`) — replaced by `admin_withdrawal_stats()` (exact per-status `{count, amount}`,
  no cap; RPC created in Phase 3, client rewrite in Phase 11).
- Search/export of withdrawals is added server-side (creator, Manual reference, date range) — extend
  `admin_withdrawals` signature, never text-search client-side.

#### Page: Withdrawals (queue) — extends existing
- **Route** `/admin?view=withdrawals`
- **Purpose** Live adjudication queue (already live). Realtime-kept: pending → approve/reject; approved →
  complete with Manual reference.
- **Data** as today (paged rows + status stats) plus added search/filter (creator, reference, date) + detail
  link-out.
- **Sources** `admin_withdrawals(status,page[, q, from, to])`, `admin_withdrawal_stats()`.
- **Reuse** existing `WithdrawalsManagement`, `useAdminWithdrawals`, realtime hook, `Amount`, `StatusPill`,
  `Pagination`, details modal (existing) upgraded to the **Withdrawal detail page**.
- **New code** queue search bar; link to `/admin/withdrawals/:id`.
- **Actions** Approve / Reject (reason) / Complete (reference) as today; view detail.
- **Permissions** FIN writes + audit (exists) + PIN per §11 (add); reads: RPC.
- **Filters/Search/Sort** status tabs (existing) + q (creator name/username/email, Manual reference) + date range.
- **Pagination** 20/page (existing).
- **URL state** `view=withdrawals&status&q&page`.
- **Realtime** realtime (existing, kept).
- **States** existing skeletons + `EmptyState` "Queue clear".
- **Confirmations** typed for reject reason + complete reference (existing) + PIN.
- **Security** R9 closed Phase 0; PIN on money actions added Phase 11; audit per action (mostly existing via
  ledger; add `admin_audit_log` entries).
- **Financial impact** adjudication drives ledger `withdrawal` debit / `withdrawal_reversal` credit and Manual
  UTR completion — all server-side atomic.
- **Dependencies** Phase 11 (R9 pre-fixed Phase 0).

#### Page: Withdrawal detail
- **Route** `/admin/withdrawals/:id`
- **Purpose** One withdrawal's full context: creator, bank snapshot, reservation/approval/completion history,
  ledger impact, Manual reference, UTR verification aid.
- **Data** withdrawal row (`reference_id`, `reviewed_by/at`, bank snapshot account fields, status), creator
  summary + balance before/after from ledger entries (`withdrawal` debit at reservation time; `withdrawal_reversal`
  if rejected; completed_at), audit rows, notes.
- **Sources** by-id `admin_withdrawal(id)` (withdrawal + ledger + creator summary).
- **Reuse** `TraceChain`, `StatCard` truth grid, `Amount`, `StatusPill`, `Timeline` (existing pattern),
  `AuditStampChip`.
- **New code** withdrawal timeline, bank-detail masked display (last4), `useAdminWithdrawal(id)`.
- **Actions** If pending: approve/reject (same RPCs as queue, with typed confirm + PIN); if approved: complete
  (manual reference type-in + preview of ledger credit back if rejected); view audit trail; link creator detail.
- **Permissions** FIN writes: PIN + audit; reads: RPC.
- **Filters/Search/Sort** n/a.
- **Pagination** n/a.
- **URL state** `/admin/withdrawals/:id`.
- **Realtime** invalidate on withdrawals/ledger events (keeps status fresh while open).
- **States** `LoadingState`; `EmptyState` when withdrawal absent; `ErrorState` on illegal transition attempt.
- **Confirmations** approve/reject/complete all typed + PIN.
- **Security** masked bank details default; full snapshot visible on this admin-only page.
- **Financial impact** shows exact ledger impact (reservation debit, reversal credit, net) — no re-derivation.
- **Dependencies** Phase 11.
### 18.9 Overview module (C-OPS) — operational control plane home

STATUS: ✅ IMPLEMENTED (Phase 4). Live at `/admin?view=overview` — stat grid with authoritative chips,
period selector, operational-alerts aside, recent-activity mini-lists. Details in 3 files:
`src/features/admin/overview/{lib,hooks,components}/…`, `pages/OverviewPage.tsx`.

Architecture rules
- One RPC `admin_platform_stats(p_from, p_to)` returns everything for the first screen:
  total creators (active/suspended), products (published), sessions (active), orders paid, bookings confirmed,
  GTV (orders+bookings gross, authoritative), platform take (commission+fees per snapshots, authoritative),
  creator balances total (ledger-derived, authoritative), pending withdrawals amount, open reconciliation
  findings, aged payments count. Server computes; the browser never aggregates.
- Operational alerts pane (derived but actionable): suspected `slot_unavailable` unpaid credits, approved-but-
  stale withdrawals, payments captured > 24h without completion, failed webhook strikes — each links to the
  module that resolves it (Reconciliation / Payments / Withdrawals).
- Figures carry source labels: AUTHORITATIVE (ledger/orders/payments) vs DERIVED (trends, cohorts).

#### Page: Overview
- **Route** `/admin` (default view)
- **Purpose** "Is the platform healthy? Where is money?" — stat banners, alert list, recent activity, quick
  links into every module.
- **Data** `admin_platform_stats(from,to)`; recent withdrawals/orders/payments (reuse list RPCs page 0);
  open reconciliation findings (top 5); operational alerts.
- **Sources** `admin_platform_stats` (new), existing list RPCs page-0 calls, reconciliation summary.
- **Reuse** `StatCard`, `PageHeader`, `DataTable`, `StatusPill`, `Amount`, `LoadingState`, `EmptyState`.
- **New code** stat-grid (labeled authoritative/derived), alerts aside, `useAdminOverview(from,to)`.
- **Actions** Period selector (default "last 30 days", data window e.g. 90 days); alert click-throughs;
  refresh (manual + 60 s polling).
- **Permissions** READ: RPC.
- **Filters/Search/Sort** period range only.
- **Pagination** recent lists 5–10 rows each, "view all" links to full lists.
- **URL state** `?from&to` (view defaults to overview).
- **Realtime** polling 60 s + realtime invalidation on the registered money keys; "updated HH:MM:SS" label.
- **States** `StatCardSkeleton`, `ListSkeleton`, `ErrorState` (with graceful partial: stat cards may render if
  individual RPC fails — each card tolerant).
- **Confirmations** none.
- **Security** read-only; no PII in the overview.
- **Financial impact** read-only truth summary; numbers authoritative-labelled.
- **Dependencies** Phase 4 (`admin_platform_stats` + statutory list RPCs from Phases 5/8/9/11).

---

### 18.10 Revenue & Profit module (C-REV, C-PRF)

Architecture rules
- Platform revenue = commission + transaction fees per order/booking snapshots (authoritative). All period
  aggregations are **derived** (computed on request) and labelled so.
- Profit = platform collected (commission + transaction fees) **minus the Razorpay gateway fee**. The gateway cost
  is the **actual recorded fee** (`payments.razorpay_fee_amount`, captured from payment data) when present, and the
  configured default rate (`platform_settings.razorpay_fee_rate`, default 2.4%) otherwise. Estimates are labelled;
  payments are separate merchant money, so Profit is never wired to payout/reconciliation.
- Actual fees are written once by `record_payment_gateway_fee` (set-if-null idempotent, service-role only) from
  the `payment.captured` webhook, the verify-capture path, and the `backfill-razorpay-fees` edge function.
- Snapshots and `fee_config_version` let Revenue/Profit slice by fee version (history of settings changes),
  which makes the numbers explainable to operators.

#### Page: Revenue
- **Route** `/admin?view=revenue`
- **Purpose** Platform revenue summary + trend: where money comes from (orders vs bookings), by creator, by fee
  version, over time; CSV export.
- **Data** totals (gross, commission, fees, platform take, net-to-creators) for the period; breakdown by creator
  (page); day/week/month buckets for trend chart; top products/sessions by GTV; fee-version breakdown.
- **Sources** `admin_revenue_summary(p_from, p_to, p_bucket: day|week|month, p_creator, p_product, p_session)`
  returns rows of buckets + aggregated creator/product/session views (server-side aggregation, capped 100 rows).
- **Reuse** `StatCard`, `Amount`, `DataTable`, `PageHeader`, shared `Chart` primitive (`src/components/ui/Chart`).
- **New code** reporting period/filter/primitives (`reporting/`), top-N tables, `useAdminRevenueSummary`.
- **Actions** Period 7d/30d/90d/12m presets + From/To; bucket; creator/product/session filters; export CSV
  (current view, PIN).
- **Permissions** READ: RPC; export: SEC + PIN.
- **Filters/Search/Sort** range; bucket; creator/product/session; sort GTV desc.
- **Pagination** creator/product/session breakouts capped 100 server-side (label "top N"), export for full.
- **URL state** `view=revenue&from&to&bucket&creator&product&session`.
- **Realtime** invalidate on new orders/bookings (registry) — not a live cash counter.
- **States** `StatCardSkeleton`, `ChartSkeleton`, `EmptyState` for empty period, `ErrorState`.
- **Confirmations** export requires PIN.
- **Security** derived aggregates only; no buyer PII.
- **Financial impact** read-only; used for operator reporting & board figures.
- **Dependencies** Phase 4 (`admin_platform_stats` provides base), Phase 14 (aggregation RPC, buckets, export).

#### Page: Profit
- **Route** `/admin?view=profit`
- **Purpose** Net platform figure after the actual/estimated Razorpay gateway fee, per period, with the estimate
  split visible.
- **Data** collected (commission + transaction fees) by bucket; gateway fee split into actual (recorded) and
  estimated (gross × fallback rate); profit per bucket (= collected − gateway cost); assumptions banner showing
  the fallback rate and actual/estimated row counts; trend.
- **Sources** `admin_profit(p_from, p_to, p_bucket)` — same captured-side source as `admin_revenue_summary`, plus
  `payments.razorpay_fee_amount` and the settings fallback rate.
- **Reuse** stat cards, trend chart, `Amount`, `PageHeader`, shared `Chart` primitive.
- **New code** assumptions banner, collected-vs-profit chart, `useAdminProfit`.
- **Actions** Period presets + From/To; bucket; export CSV (PIN).
- **Permissions** READ: RPC; export: SEC + PIN.
- **Filters/Search/Sort** range; bucket.
- **Pagination** n/a.
- **URL state** `view=profit&from&to&bucket`.
- **Realtime** invalidate on orders/bookings + settings.
- **States** standard.
- **Confirmations** export requires PIN.
- **Security** derived/modeled — label "estimate" for the estimated portion.
- **Financial impact** labeled derived estimate; never used for payout math (payouts use ledger truth).
- **Dependencies** Phase 14.

---

### 18.11 Configuration module (C-FEE)

Architecture rules
- **Single source of fees**: `platform_settings` row updated only by `update_platform_settings` RPC (extended).
  Fee value changes apply to future purchases only (`fee_config_version` increments); history never changes —
  displayed in Revenue's fee-version breakdown.
- Validation at the RPC: rates within domain bounds (0–100 for commission, 0–50 for transaction fee), new
  `minimum_withdrawal_amount` bounds (≥ 0, ≤ available min rule enforcement is in withdrawal engine, this is
  only config), `updated_by` always stamped (currently missing — **Phase 13 fixes**), `version` optimistic-locked.
- Currency displayed but **not editable** (single INR).

#### Page: Settings (fees & platform)
- **Route** `/admin?view=settings`
- **Purpose** Configure platform economics + operational limits (fee rates, minimum withdrawal, PIN expiry,
  admin-notifications toggles, retention).
- **Data** `platform_settings` single row (id=1): commission_rate, transaction_fee_rate,
  minimum_withdrawal_amount, version, currency (read-only), updated_by, updated_at; app-level settings
  (grouped: Fees / Withdrawals / Security / General).
- **Sources** existing `settings` query key (client) + `update_platform_settings` RPC (extended signature
  `(p_commission_rate, p_transaction_fee_rate, p_minimum_withdrawal_amount, p_version, ...)`).
- **Reuse** `FormField`, `TextareaField`, `PageHeader`, `ConfirmDialog`, PIN modal, `usePlatformSettings`.
- **New code** settings form driver (dirty-state, optimistic-lock conflict handling), toggles section,
  `useAdminSettings`.
- **Actions** Save fees (typed confirm + PIN + audit; shows impact copy "applies to new purchases only");
  save security/opts toggles; manage admins list (read-only + link to audit).
- **Permissions** FIN/config writes: PIN + audit; reads: RPC/RLS.
- **Filters/Search/Sort** n/a.
- **Pagination** n/a.
- **URL state** `view=settings`.
- **Realtime** invalidate `settings` key on remote change.
- **States** `LoadingState`; stale-version conflict → explicit error with refresh (version mismatch).
- **Confirmations** fee save typed confirm; PIN.
- **Security** optimistic-lock prevents clobbering; audit logs value before/after.
- **Financial impact** THE platform-leverage write: future fee splits (verified via a new "dry-run" helper shown
  in the same screen against a sample order).
- **Dependencies** Phase 13 (extended RPC + client type sync `minimum_withdrawal_amount`, `version`).

---

### 18.12 Security & Audit module (C-GOV)

Architecture rules
- Audit log is read-only, admin-only, exportable (PIN). Records at minimum: actor, action, entity, details
  (before/after for money), timestamp. Written inside every admin write RPC transaction (Phase 0 writer + all
  phases).
- Admin governance actions (role grants, PIN resets, suspend, settings) all emit audit rows (SEC class).
- Role management: `admin_set_role(p_user_id, p_role, p_pin_token)` — cannot demote the last admin; audit + PIN.

#### Page: Audit Log
- **Route** `/admin?view=audit`
- **Purpose** Searchable ledger of every admin action: who touched what, when, with what detail.
- **Data** `admin_audit_log` rows (actor name, action, entity type/id, details jsonb, created_at), filters:
  actor, action group, entity, date range.
- **Sources** `admin_audit(p_action, p_actor, p_entity_type, p_entity_id, p_from, p_to, p_page, p_limit)`.
- **Reuse** `DataTable`, `FilterBar`, `SearchInput`, `Pagination`, `PageHeader`, `AuditStampChip`.
- **New code** detail drawer (pretty jsonb diff of `details`), `useAdminAudit`.
- **Actions** Filter; expand row detail; export CSV (PIN, SEC).
- **Permissions** READ: RPC; export: SEC + PIN.
- **Filters/Search/Sort** action, actor, entity, date; sort created_at desc.
- **Pagination** 20/page.
- **URL state** `view=audit&q&action&actor&from&to&page`.
- **Realtime** invalidate on any admin write (registry includes audit).
- **States** standard; `EmptyState` "No audit activity".
- **Confirmations** export PIN.
- **Security** read-only; no UPDATE/DELETE grants; retention configurable (Settings).
- **Financial impact** none (observability).
- **Dependencies** Phase 0 (table + writer), Phase 15 (viewer RPC + page).

---

### 18.13 Cross-cutting: purchase/delivery/file preview reuse

- All signed URLs (deliverable file, product sample, product-files storage) reuse the existing
  `get-delivery` edge function / storage signed-url pattern; Admin merely adds an admin-read policy on
  `product-files` (Phase 0) so previews work for admin, and preview components re-use existing
  `ContentProtection`/`PdfViewer`-style components where present.
- Every module keeps buyer PII away from list defaults (collapsed), restricts exports to PIN, and reuses
  `Amount`/`StatusPill`/meta maps rather than copy-pasting formatting.

### 18.14 Clipping module (C-CLP)

Authoritative: `docs/clippingfeature.md` + `docs/clippingphase.md`. Summary only.

#### Pages

- **Campaigns list** (`/admin?view=clips`): banner thumb, title, status pill, platforms, budget bar, participants,
  pending reviews, schedule. Status filter + title search in the URL; row links to the detail page.
- **Campaign creation** (`/admin/clips/campaigns/new`): title, banner upload to the `clip-banners` bucket,
  description, instructions, Drive link, budget, ₹/1K rate (pre-filled from the platform default), platforms,
  schedule, optional caps. Creates a `draft`, invisible to creators.
- **Campaign detail** (`/admin/clips/campaigns/:id`): lifecycle actions (publish / pause / close / delete, all
  PIN-gated with typed confirms), Budget section, edit form (financial terms need a PIN), Participants
  (code, rotate + remove, both PIN-gated), campaign-scoped review queue, and the one-request financial
  **Report** (reward totals, committed vs total, pending liability labelled "committed, not yet withdrawable",
  funnel, spend-per-1K, per-platform and per-participant money).
- **Submission detail** (`/admin/clips/submissions/:id`): video link, code snapshot vs current code, triage
  checklist, verified-views entry (mandatory source note, PIN), approve (PIN, dry-run preview, credits LOCKED),
  reject (PIN, enum reason + mandatory note), defer (PIN, mandatory note).

#### Finance touchpoints (all additive, existing figures unchanged)

- Transactions renders `clip_reward` rows with the campaign title; the type filter gains `clip_reward`.
- Balances gains Locked-clips and Available (= balance − locked, display-only) columns.
- Creator detail gains a Clipping section (campaigns, clips by status, earned/locked/unlocked).
- Reconciliation gains five detection-only kinds (`clip_missing_ledger`, `clip_orphan_ledger`,
  `clip_reward_amount_mismatch`, `clip_budget_mismatch`, `clip_locked_after_close`); they report, never repair.
- Audit Log gains human labels for the twelve clipping actions. Profit is deliberately untouched
  (order-economics; clipping cost lives in the ledger, Balances and the campaign budget bars).
- Settings gains the `clip_default_rate_per_1k_views` field (form pre-fill only; campaigns store their own rate).

## 19. Default database records (new tables/seed)

| Table / seed | Records |
|---|---|
| `admin_audit_log` | none (append-only) |
| `reconciliation_findings` | none (created by sweep) |
| `storefront_themes` | seed **one** published starter theme whose `theme_config` matches the existing default storefront theming (so "apply theme" is non-empty from day one); seed is idempotent in migration |
| `platform_settings` | unchanged single row (fees/currency/minimum) — migrations only touch fee bounds, never other values |

No other new tables. Where a module needs a derived view (balances, revenue buckets, withdrawal stats),
prefer **SQL functions/views**, not materialized tables, unless reconciliation materialization is chosen for
the findings table only.

## 20. Admin configuration options (Settings surface)

| Option | Owner | Default | Effect |
|---|---|---|---|
| commission_rate / transaction_fee_rate | Fees | 8 / 3 (%) | future purchase splits only; `fee_config_version` bumps |
| minimum_withdrawal_amount | Withdrawals | 100 (from engine) | creator eligibility + UI hint |
| currency | Display | INR | read-only today |
| admin_pin_expiry_minutes | Security | 10 | PIN token TTL |
| audit.retention_days | Security | keep-all | retention of `admin_audit_log` (informational) |
| operational.age_thresholds | Ops | 24 h captured / 7 d approved-stale | drives aged-payment + aged-withdrawal alerts |
| profit.margin_rate | Reporting | 25 (%) | Profit estimate assumption (display-only in Profit screen) |
| clip_default_rate_per_1k_views | Clipping | 50.0000 (₹/1K) | pre-fill for a new campaign's rate; existing campaigns keep their own |

## 21. Global acceptance criteria

Measurable, end-to-end gates the finished Admin system must satisfy (each phase also has its own DoD in
`docs/adminphase.md`; these are final-state):

1. **Route completeness**: every route in §7 renders a real page with working state handling; zero file
   placeholders remain under `/admin/**`.
2. **No client-side money math**: greping the Admin source for arithmetic on money columns
   (`amount`, `gross`, `commission`, `net`) beyond display formatting returns zero hits; all splits come from
   RPCs.
3. **Every write is a guarded RPC**: no `supabase.from(...).insert/update/delete` or `.rpc` to any function not
   in the approved inventory; every financial RPC requires `is_admin()` + PIN and appends an
   `admin_audit_log` row.
4. **Ledger truth respected**: Balances/Withdrawals/Financials display ledger-derived figures only; a UI label
   distinguishes AUTHORITATIVE vs DERIVED on every money dashboard.
5. **Reconciliation self-check**: `admin_run_reconciliation` on a seeded dataset containing (a) one captured
   payment with a missing sale entry (`slot_unavailable`), (b) one aged approved withdrawal, (c) one
   fee-snapshot mismatch, (d) one orphan payment returns exactly those 4 findings; resolving each changes
   status and writes audit + `resolved_by`.
6. **Refund path correct**: `admin_refund_payment` on a captured order payment sets order → `refunded`, appends
   one negative `adjustment` ledger entry, sets payment → `refunded`, records audit; a second call is rejected
   (`unchanged`/idempotent) and balance re-summed invariant holds.
7. **Withdrawal R9 closed**: an `authenticated` (non-admin) client cannot call `create_withdrawal_reservation`
   after Phase 0 (grant revoked); the `create-withdrawal` edge function path still works end-to-end.
8. **Suspended creator isolation**: suspending a creator (a) removes them from `profile_storefront`, (b) shows
   a banner on every module displaying them, (c) blocks new checkout-visible listings.
9. **PIN enforcement**: each FIN/ SEC WRITE action is blocked without a valid, unexpired `admin_verify_access`
   token; expiry prompts re-auth; PIN is stored hashed (never retrieved).
10. **Performance envelope**: each `admin_*` list RPC returns within 2 s on a seeded dataset of 100 creators /
    10k orders / 5k payments and never exceeds LIMIT 100; first-page latency < 400 ms under stale cache.
11. **Realtime correctness**: a simulated withdrawal/order update reflects on the Withdrawals/Orders lists
    within 3 s without manual refresh (channel + invalidation registry verified).
12. **No PII leakage**: buyer email/name appear only on detail pages and buyer-cohort view; list defaults
    collapse them; CSV export gated by PIN; no PII in any non-admin RPC.
13. **Title resilience (R10)**: deleting a product leaves historical orders showing `(deleted item)` with the
    correct fee snapshot and monetary amounts intact, and the Ledger remains balanced.
14. **Theme isolation**: creating/publishing/archiving a theme never mutates any creator storefront
    (`copy-on-apply` proven), and a creator applying a theme does not change their orders/payments rather than
    data (fields whitelist proven).
15. **Audit completeness**: every FIN/SEC/OP write resolvable from the Audit Log with actor, action, entity,
    details, timestamp; Audit page filters and CSV export work.

### 21.1 Verified acceptance evidence (Phase 17 live close-out)

All measured on the live project (`ssexwmtmwkoilivtacpk`) at the Phase 17 gate. Acceptance suite
`supabase/tests/admin_acceptance.sql` (58 asserts), regression pass `supabase/tests/*_regression.sql`
(727 asserts, 0 fails), E2E `e2e/admin-smoke.spec.ts` (8/8), security
`scripts/admin-security-audit.mjs` (all checks passed).

| Criterion | Evidence |
|---|---|
| 1 Route completeness / zero placeholders | E2E 8/8 + admin page walk; `AdminPage` default/placeholder fallback only for unknown `?view=` |
| 2 No client-side money math | code-rule test (grep of admin source for money arithmetic); all sums server-side |
| 3 Every write a guarded RPC | `admin_auth`/`admin_foundation` suites (service-only + PIN RPC posture); every FIN/SEC write audited — asserted across `admin_*` regression suites |
| 4 Ledger truth respected | `admin_finance` + `manual_withdrawals` suites; AUTHORITATIVE chips rendered (E2E screens) |
| 5 Reconciliation self-check | acceptance suite C5 + `admin_reconciliation_regression` (exactly 4 findings) |
| 6 Refund path correct | acceptance suite C6 + `admin_payments_regression` (idempotent second call) |
| 7 Withdrawal R9 closed | `admin_foundation_regression` + live-auth-posture (8/8) |
| 8 Suspended creator isolation | `admin_creators_regression` |
| 9 PIN enforcement | `admin_auth_regression` (68 asserts incl. reuse/rotate/expiry) |
| 10 Performance envelope | `admin_performance_regression` (self-seed 100 creators/10k orders/5k payments; page-0 < 2000 ms; cap 100) |
| 11 Realtime correctness | `admin_performance_regression` registry + `invalidation.test.ts`/`realtimeInvalidate.test.ts` |
| 12 No PII leakage | checkout/auth suites + admin E2E (buyer PII collapse on lists verified by code) |
| 13 Title resilience (R10) | `admin_data_regression` + `admin_reconciliation` (deleted item + intact snapshots) |
| 14 Theme isolation | `admin_themes_regression` (61 asserts, copy-on-apply + whitelist proven) |
| 15 Audit completeness | acceptance suite C15 (filters/export + actor/action/entity) + `admin_payments`/`admin_reconciliation` suites (audit rows on every write); Audit page reachable in E2E |

## 22. Out of scope (explicitly excluded from the Admin build)

- **Razorpay automatic Payouts** (legacy `payout.*` webhook path); payouts remain manual with Manual reference
  (UTR) recording. The legacy events stay ACKed-and-ignored. *(adminfeatures §8.7)*
- **Multi-currency** and currency conversion; single INR applies. *(adminfeatures §9.6)*
- **Effective-dated / scheduled fee changes** (e.g. "apply 10% from next month"); one current value with
  version increments only. *(adminfeatures §9.5)*
- **Creator self-service admin** (creator never reaches `/admin`), public financial portal, creator-payout
  sub-accounts.
- **Customer accounts / buyer login**; anonymous checkout with recorded buyer PII remains. *(adminfeatures §7.7)*
- **Autonomous refunds** (no-clerical-access auto-refund); refunds always require an admin decision.
- **Advertising / cross-platform analytics dashboards**, A/B testing tooling, email/SMS notification
  infrastructure (pending-withdrawal alerts remain in-product via `RealtimeNotice`).
- **GDPR full data-portability export** of all buyer records; scope keeps top-level search + CSV per module.
- **Bulk product/session editing** for creators by admins; admins inspect and archive, they do not author
  creator content.
- **Theme marketplace / payments for themes**, per-creator theme drafts shared across accounts, and importing
  themes from external files.

## 23. Cross-document traceability

- **`adminfeatures.md` §4–§17** (capabilities + gaps + risks) → this document's modules: every capability
  register ID (§6.2) maps to modules §18.x; every page implements the corresponding rows of the Feature Coverage
  Matrix §18 and carries the related risk (R1–R10) where applicable (explicitly named in page Dependencies).
- **Risks disposition**: R1/R3 → existing + reuse; R2 → Phase 13 (settings); R4 → Phase 0/15 (audit); R5 →
  Phase 9 (admin_refund_payment); R6/R7 → Phase 12 (reconciliation sweep); R8 → Phase 13 (version/updated_by);
  R9 → Phase 0 (grant revocation); R10 → Phase 8 (deleted-item fallback display).
- **Phase mapping**: see `docs/adminphase.md` (§0 dependency graph + per-phase DoD + feature→phase matrix in
  §7).

**Quality checklist (final state gate for this document and the implementation)**

- [ ] Every page in §7 has a spec block in §18 with all fields (route, purpose, data, sources, reuse, new code,
      actions, permissions, filters/search/sort, pagination, URL state, realtime, states, confirmations,
      security, financial impact, dependencies).
- [ ] No page or action references a table/column that is not in §4.3 or explicitly added (storefront_themes,
      admin_audit_log, reconciliation_findings).
- [ ] No financial action bypasses a guarded RPC / ledger rule from §12–§13.
- [ ] Route tree and navigation (§7–§8) are consistent with each other and with the existing `/admin`
      conventions.
- [ ] The 15 acceptance criteria (§21) are falsifiable (seeded data + observable outcome).
- [ ] Out-of-scope items (§22) match `adminfeatures.md`'s deferred/excluded notes and risks R1–R10.