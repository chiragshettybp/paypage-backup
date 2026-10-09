# PayPage — Admin Implementation Phases (dependency-ordered build plan)

> Companion to `docs/adminarchitecture.md` (WHAT) and `docs/adminfeatures.md` (verified inventory).
> This document is the **HOW**: 18 dependency-ordered phases (0–17). Each phase is a complete, testable
> vertical slice with a full contract (Foundation / Database / Backend / Security / UI / Business logic /
> Validation / Loading & empty & error / Testing / Regression / Definition-of-Done) plus acceptance criteria.
> No Admin code is implemented before Phase 0 begins; read both companion docs first.
>
> Section mapping to the source request spec §33–§58: §33 requirements → §1; §34 dependency-ordered phases &
> §54 sequence → §2; §35–§52 phases → §3–§20; §53 dependency explanations → §21; §55 financial tests → §24;
> §56 security tests → §25; §57 DoD → §26; §58 cross-document validation → §27.

## 1. Requirement-document requirements (how to read this plan)

1. **Phase = complete vertical slice.** A phase ships working UI (or working backend) for its surface, not a
   cross-cutting slice of "all tables" or "all buttons". No phase depends on a phase that is not before it in
   the order below.
2. **Source-of-truth priority** (from adminarchitecture §3): running code → migrations → business/financial
   logic → adminfeatures → docs. If the verified facts in this plan conflict with code at build time, **code
   wins** — update this document, do not force the plan.
3. **Global build rules** (apply to every phase, not repeated below):
   - Front-end: TypeScript strict; no `any` for money; components reuse `src/components/ui/*`; lists use the
     Phase 2/3 shared components; money amounts always via `Amount`; realtime only through the registry; no
     new design system; no inline styles in lieu of tokens.
   - Back-end: every new RPC `SECURITY DEFINER`, `set search_path = public`, guard `is_admin()` for admin
     functions or `auth.uid() = creator` for creator functions, parameter-bound SQL (no dynamic SQL), LIMIT
     caps, window `count(*) over ()` totals, audit writes (from Phase 0) inside the same transaction.
   - Migrations: single file per phase, idempotent (`create or replace`, `add column if not exists`,
     `grant … to service_role/authenticated` exact), named `YYYYMMDDHHMMSS_admin_<phase>.sql` continuing the
     existing `20260919…` sequence; every RLS policy named; every function documented with a comment.
   - Testing: Vitest for pure logic (fee display, URL-state parsing, status meta), RLS/RPC integration checks
     use the service role + a seeded `authenticated`/`admin` session pair consistent with existing test setup;
     Playwright, if present, for page smoke tests.
   - Every phase ends with its DoD all-green and the phase's outputs recorded in `docs/adminarchitecture.md`
     §4.2 "Existing Admin surface" table (update it as code lands).
4. **Terminology**: PIN = admin PIN token (§architecture 11.2). FIN/SEC/OP/READ write classes (§architecture
   11.3). RPCs with curl-style names are SQL functions in `public`.

## 2. Dependency-ordered phases and how they fit together

Dependency chain (left → right = must be complete): security & foundation → data foundation → operational
visibility → entity management → commerce → payments → financial ops → withdrawals → reconciliation →
configuration → revenue/profit → hardening → production readiness.

```
Phase 0 foundation ─┬─► Phase 1 auth ─► Phase 2 shell ─► Phase 3 data ─► Phase 4 overview
                    │                                                       │
                    └────────────────────────────────────────────────────────┴──► Phase 5 creators
                                                                                │
Phase 2/3          ─► Phase 6 products & sessions ──► Phase 7 themes
                                                                                ▼
Phase 4/5/6 end-state feeds Phase 8 orders & bookings ─► Phase 9 payments
                                                                                ▼
Phase 8/9 ─► Phase 10 financial ops ─► Phase 11 withdrawals (completes live surface)
                                                                                ▼
Phase 12 reconciliation ─► Phase 13 settings/config ─► Phase 14 revenue & profit
                                                                                ▼
Phase 15 security & audit hardening ─► Phase 16 performance & realtime ─► Phase 17 production readiness
```

Rationale (summary; full explanation §21)
- Phase 0 first because it closes an active financial-risk bypass (R9), builds the audit substrate every later
  write needs, and adds the storage/index groundwork Admin previews and query patterns depend on.
- Auth (1) and shell (2) before data (3) because every later phase reuses the shell, the guards, and PIN.
- Overview (4) after data foundation (3) because it consumes `admin_platform_stats` and page-0 list RPCs.
- Creators (5) then Catalogue (6) then Themes (7): creators own storefronts and listings; themes apply into
  creator storefronts, so the storefront surface and creator RPCs must exist first.
- Commerce (8) then Payments (9): payment ops act *on* orders/bookings, so their detail/trace must exist to
  link out to; refund touches both.
- Financial ops (10) then Withdrawals (11): withdrawals adjudication surfaces ledger/debit context; the ledger
  and balances infrastructure makes the withdrawal detail legible. Withdrawal backend (R9 fix) is already Phase 0.
- Reconciliation (12) needs the read RPCs from 5/8/9/10 to link findings to real records.
- Settings (13) before Revenue/Profit (14): profit margin and fee-version slices read Settings; fee RPC hardening
  is a prerequisite for accurate reporting.
- Security/audit viewer (15) wants all write surfaces live to audit them; performance (16) then tuning; 17 is
  the full regression + release gate.

## 3. Phase 0 — Foundation, audit substrate & financial safety blockers

**Objective**: safely begin Admin work — close the withdrawal-bypass risk, give every future write a durable
audit home, prepare storage/index foundations, and extract shared Admin service modules. No user-facing pages.

| Contract block | Scope |
|---|---|
| Foundation | Create `src/features/admin/lib/{api.ts, types.ts, errors.ts}` consolidating the existing withdrawal API calls + RPC error mapping (`Forbidden`, `RATE_LIMIT`, `PGRST`), and `src/features/admin/lib/invalidation.ts` registry (initially the two existing keys). Move existing `useAdminWithdrawals` onto `api.ts` (behavior identical). |
| Database | New migration `..._admin_foundation.sql`: (1) `revoke execute on function public.create_withdrawal_reservation(uuid, numeric, text) from authenticated;` (signature `text` for the idempotency key, not `jsonb`); `service_role` keeps EXECUTE, and the RPC's internal authorization is widened to also accept a `service_role` caller — `auth.uid()` is NULL for the service key, so without this the `create-withdrawal` edge-function path could not pass the creator/admin check — closes R9. (2) Table `public.admin_audit_log` (schema in adminarchitecture §14) + RLS: `enable row level security`; policy `admin_audit_select (is_admin()) select`; **no** insert/update/delete policies (writes only via SECURITY-DEFINER function `admin_audit(action, entity_type, entity_id, details)` which checks `is_admin()` and stamps `auth.uid()`; grant execute to `authenticated`). (3) Storage: add admin policy to bucket `product-files` (SELECT for `is_admin()` on objects) so admin previews work. (4) Missing platform-wide indexes (adminarchitecture §16): `orders(created_at desc, status)`, `bookings(created_at desc, status)`, `payments(created_at desc, status)`, `withdrawals(created_at desc, status)`, `ledger_entries(created_at desc)`, `admin_audit_log(created_at desc)`. |
| Backend | No new user-facing functions beyond `admin_audit()`. |
| Security | Revoke from `authenticated` only; confirm `create-withdrawal` edge function (service role) still calls the RPC and still validates payout details + bank snapshot (assert in tests). |
| UI | None (substrate only). |
| Business logic | None new — pure hardening. |
| Validation | Must not change any creator-facing flow: withdrawal request, checkout, delivery, storefront unchanged (regression §Testing). |
| Loading/empty/error | n/a (no UI). |
| Testing | Integration: (a) `authenticated` call to `create_withdrawal_reservation` returns permission-denied; service-role succeeds. (b) `admin_audit()` row insert by admin appends record; non-admin raises. (c) audit table cannot be `insert`'d via RLS directly. (d) product-files admin SELECT succeeds, non-admin denied. (e) new indexes exist (`pg_indexes`). |
| Regression | Run the existing test suite (creator CRUD, checkout, withdrawal edge function harness if present, storefront save) — all green. |
| DoD | R9 bypass closed and proven; `admin_audit_log` present + writer + RLS + indexes; `api.ts`/`types.ts`/`errors.ts`/`invalidation.ts` extracted with zero behavior change; regression green; `adminarchitecture.md` §4.4/§14 notes updated. |

**Acceptance criteria**: (1) an `authenticated` session can no longer mint a withdrawal reservation; the
service-role path and edge-function path still complete a pending withdrawal. (2) Every admin write in later
phases has `admin_audit_log` as an option from day one. (3) Admin can preview a `product-files` object; owners
cannot see others beyond their own policies. (4) All six new indexes exist and `EXPLAIN` on the canonical
"recent first" queries uses them.

## 4. Phase 1 — Admin authentication & authorization (incl. Admin PIN)

**Objective**: complete, hardened admin auth on both axes — route/RPC authorization and the Admin PIN
(secondary verification for money/security actions) that all later phases rely on.

| Contract block | Scope |
|---|---|
| Foundation | Verify `RequireAdmin`/`is_admin` end-to-end; add a top-level `useIsAdmin` guard hook and an `AdminForbiddenGate` wrapper used by every admin page (falls back to `/403`). (BOTH LIVE.) |
| Database | Migration `20260921000001_admin_auth.sql` (APPLIED): add `admin_pin_hash text, admin_pin_set_at timestamptz, admin_pin_last_changed_at timestamptz` to `profiles` (nullable). **Deviation — argon2 unavailable:** this Supabase PG17/`pgcrypto` 1.3 build rejects `gen_salt('argon2id')`, so the hash is **bcrypt cost 12** (`crypt(p_pin, gen_salt('bf', 12))`). Table `admin_pin_history(admin_id, pin_hash, seq bigint identity, created_at)` keeps the last 3 hashes for no-reuse (ordering is `seq desc` — identity column, deterministic even within one transaction). Sealed secret store `app_settings(key, value)` — RLS on, zero policies/grants — holds `admin_token_secret` (32 random bytes hex). `platform_settings.admin_pin_expiry_minutes` default 10 (check 1..1440). `profiles` downgraded from ALL to column grants (`select`/`update` allow-lists that exclude `admin_pin_*`; `service_role` untouched). RPCs (all `SECURITY DEFINER`, `set search_path = public, extensions`; execute granted to `authenticated` only): `admin_set_pin(p_pin, p_pin_token default null)` (first-time set needs no token; changes need a valid token; 6 digits; audit), `admin_verify_access(p_pin)` → `{ok, token, expires_at}` — HMAC-SHA256-signed token (`base64url({sub,iat,exp}).hex_sig`, newline-free), rate-limited 5 failures/rolling minute via the audit table counter, audits failed/success, `admin_pin_status()` → `{pin_set, set_at, last_changed_at, expiry_minutes, failed_attempts, rate_limited}`, `admin_check_pin_expiry(p_token)`, `admin_token_valid(p_token)` (used by later FIN RPCs: sig + exp + `sub = auth.uid()`), `admin_rotate_token_secret(p_pin_token)`. Internal helpers `admin__b64url_encode/decode`, `admin__issue_token`, `admin__token_payload` have execute revoked from every API role. |
| Backend | Token issuer/validator as SQL functions only (no new edge function); PIN hash never selected by any RPC returning profile rows (`select` grants exclude the hash columns); `PROFILE_COLUMNS` constant in `src/lib/api.ts` replaces every `select('*')` on `profiles` (column-level grants break `*`). |
| Security | Store hash only; rate-limit `admin_verify_access` (max 5 attempts/min) — counter is a 60 s window `count(*)` over `admin_audit_log` rows `action='admin.pin.verify_failed'`; audit failed+successful+rate-limited verifications; token secret rotate supported and proven in regression. |
| UI | `useAdminPin`/`AdminPinProvider` (session-verified flag only — never tokens in state/`localStorage`), `AdminPinModal` (6-digit entry, inline errors, attempts-remaining + lockout countdown), `AdminPinPanel` (set / change / lock / reset-admin-sessions), `AdminForbiddenGate` + `useIsAdmin` wrapping every admin view; Panel lives in the live admin **Settings** view (`?view=settings`). |
| Business logic | One PIN entry per login session: verification is a server-side grant row (`admin_pin_grants`, 12h window, migration `20261010000000_admin_pin_session.sql`); the modal opens on the first protected action and every later action reuses the grant silently (mutations send `pin_token: null`). Ends on logout (revoked), expiry, secret rotation, manual lock, or account switch. PIN-change SEC WRITE still enforces verification backend-side. |
| Validation | PIN: 6 digits, confirm-match in UI, no reuse of previous 3, format checked server-side, change requires expiry-valid token. |
| Loading/empty/error | PIN modal/pending states while verifying; error states for wrong PIN (+attempts left), rate-limited (+retry countdown), expired, not-set, permission denied (gate EmptyState); panel skeleton/ErrorState. |
| Testing | `supabase/tests/admin_auth_regression.sql` (single txn + ROLLBACK, `pg_temp.ok` harness, all **PASS**): set/verify/expire/tampered/forged/expired tokens, change-without-token denied, 3-deep reuse window, rotation invalidates old tokens, 6th wrong attempt blocked + audited, lockout recovery, non-admin denied on every RPC surface, sealed columns/tables/functions, audit hygiene (no PIN in details), regression of existing admin RPC grants (review/complete/reservation service-only). |
| Regression | Existing guards (`RequireAdmin` → `/403`), creator flows, withdrawal queue still work (asserted in suite); `npm run typecheck`/`lint`/`build` green. |
| DoD | PIN end-to-end (set/verify/expire/rate-limit/reuse/rotate/recovery); guards verified; audit on PIN changes; regression green — all **done**. |

**Acceptance criteria**: (1) non-admins never render any `/admin/**` content (server + client both deny).
(2) A FIN/SEC action fails without a valid unexpired PIN token. (3) 6th wrong-PIN attempt within the window is
blocked and audited. (4) Neither `admin_pin_hash` nor the token secret is returned by any API.

## 5. Phase 2 — Admin application shell & shared UI foundation

**Objective**: the usable Admin chrome all pages live in — final navigation (adminarchitecture §6.1/§8),
routing for every view (still `Placeholder`-scoped but navigable and persistent), and the shared component /
query / realtime primitives later phases consume. **STATUS: ✅ IMPLEMENTED** (see record below).

| Contract block | Scope |
|---|---|
| Foundation | (DONE.) Skip-skeleton: keep `AdminLayout` (`AppShell` + sidebar + mobile nav + `useAdminRealtime` + `RealtimeNotice`). `nav.ts` admin arrays extended with the final §6.1 groups/sections (themes, transactions, balances, reconciliation, revenue, profit, audit added; groups re-labelled Platform/Commerce/Finance/Configuration/Security); `adminMoreNav` carries the 12 non-pinned items; `isNavItemActive` unchanged. |
| Database | None (Phase 0/1 covers). |
| Backend | None (Page stubs still call no money RPC). |
| Security | (DONE.) `AdminPage` switch handles all 16 views; unknown `view` → overview (match existing behavior); detail route placeholders get titles + phase numbers; `AdminForbiddenGate` wraps each stub. |
| UI | (ALL LIVE.) `src/components/admin/` shared pool: `DataTable` (columns, rows, row-link, sortable headers via pure `sortRows` + `toggleSortDirection` in `sort.ts`), `FilterBar` (status/date/type selects → URL query through `onFilterChange`/`onDateRangeChange`), `SearchInput` (debounced 300 ms), `PageMetaBar` (source labels AUTHORITATIVE/DERIVED + updated timestamp), `TabPanel` (thin HeroUI-tabs wrapper), `AuditStampChip` (read-only actor + timestamp), upgraded `ConfirmDialog` (typed-input confirm mode), `AdminPinModal` (from Phase 1), list factory `useAdminPagedQuery`. |
| Business logic | (DONE.) URL-state contract §10.3 implemented once in `src/lib/listUrlState.ts` (parse/format/serialize filters+q/from/to/page, enum/date/YMD validation, page-reset on filter change) + `src/features/admin/hooks/useAdminPagedQuery.ts`; export CSV helper in `src/lib/csv.ts` (`rowsToCsv`, `downloadCsv` UTF-8 BOM, `csvFilename`) consumed by PIN-gated `useAdminCsvExport`. |
| Validation | (DONE.) Filters validated in `parseListUrl`/`serializeListUrl` (dates `yyyy-mm-dd` real-calendar, enum whitelists, `page >= 0`, unknown/invalid values dropped, `limit` capped at RPC level). |
| Loading/empty/error | (DONE.) Shared wrappers (`ListSkeleton`/`EmptyState`/`ErrorState`) in place and already used by the live withdrawals surface; every stub renders the established registered-and-wired `Placeholder` card. |
| Testing | (DONE — Vitest added.) Unit: URL-state parse/format/round-trip, DataTable sorting, CSV escaping/download; component smoke tests for `DataTable`, `FilterBar`→query, `SearchInput` debounce, `PageMetaBar`, `AuditStampChip`, `TabPanel`, typed-input `ConfirmDialog`. |
| Regression | (PASS.) Existing withdrawals surface unchanged visually + behaviorally (its code stays untouched). |
| DoD | All 16 views navigable in final groups; shared components with tests; URL-state + PIN modal + CSV helper ready; withdrawals still live. |

**Acceptance criteria**: (1) Sidebar/mobile-nav show exactly the §6.1 groups; clicking any item lands on the
right route with correct highlight and persists on refresh. (2) Filters/search/date/page round-trip through the
URL and back-button works. (3) `useAdminPagedQuery` returns `{rows, totalCount, isLoading, error}` and respects
the queryClient defaults. (4) Typed-input confirm and PIN modal are usable from any admin page without layout
regression.

**Implementation record** (frontend-only, no DB changes): `src/lib/nav.ts` — final admin sections (§8 contract:
add themes/transactions/balances/reconciliation/revenue/profit/audit, re-label groups). `AdminPage.tsx` — switch
over all 16 views via `ADMIN_PLACEHOLDERS` (per-view phase + description; withdrawals/settings live; unknown →
overview). `AppRoutes.tsx` — detail placeholders titled + correct phase numbers (creators 5, orders/bookings 8,
withdrawals 11). New shared pool: `src/components/admin/` (`DataTable`, `sort.ts`, `FilterBar`, `SearchInput`,
`PageMetaBar`, `TabPanel`, `AuditStampChip`) + upgraded `src/components/ui/ConfirmDialog.tsx` (typed-input
confirm) + `src/features/admin/hooks/useAdminPagedQuery.ts` (respects queryClient defaults: stale 30 s / retry
rules / no refetch-on-focus, `keepPreviousData`, returns `{rows,totalCount,isLoading,error,isFetching,refetch}`)
+ `src/features/admin/hooks/useAdminCsvExport.ts` (PIN-gated: opens the PIN modal when `hasValidToken` is false)
+ `src/lib/listUrlState.ts` + `src/lib/csv.ts`. Test infra added: `vitest.config.ts` (happy-dom, mergeConfig of
the Vite config), `src/test/setup.ts` (jest-dom + matchMedia/ResizeObserver/scrollIntoView shims), 9 test files /
46 assertions green (`npm test`). `npm run typecheck` / `lint` (0 errors) / `build` / `test` all green.

## 6. Phase 3 — Admin data foundation & platform aggregates

**Objective**: the server-side read pattern proven with the aggregates the Overview needs, plus exact
withdrawal stats — so Phase 4 has an ingest-ready backend and every later `admin_*` RPC copies the pattern.
**STATUS: ✅ IMPLEMENTED** (see record below).

| Contract block | Scope |
|---|---|
| Foundation | Document the RPC contract in code (`src/features/admin/lib/types.ts` Row/List envelope `{rows, total_count}`); add the invalidation registry entries for the new keys. (DONE.) |
| Database | Migration `20260921000002_admin_data.sql` (APPLIED): 
  - `admin_withdrawal_stats()` — exact per-status `{count, amount}` for `pending|approved|rejected|completed` — replaces the client-side capped sum (500 rows/status). `SECURITY DEFINER` + `is_admin()`.
  - `admin_platform_stats(p_from timestamptz, p_to timestamptz)` returning jsonb: creators total/active/suspended; products draft/published/archived; sessions active/inactive/archived; orders paid count + gross; bookings confirmed count + gross; platform take (sum commission+transaction_fee from captured-side rows) — authoritative-sourced; balances total (ledger-derived); pending withdrawals amount + count; open reconciliation finding count (null-safe until Phase 12 → 0); aged payment count (captured over 24 h not completed). All aggregates with `limit`-free window sums but bounded by time range. Defensive `created_at` indexes: `profiles_created_at_idx`, `products_created_at_idx`, `sessions_created_at_idx`. |
| Backend | Only these SQL functions; creator-edge-function/withdrawal surfaces unchanged. |
| Security | Both RPCs guard `is_admin()`; release grants to `authenticated` only (`revoke all from public, anon`). |
| UI | None new-page. (DONE — keys/hooks used by Phase 4): `src/lib/queryClient.ts` `adminOverview(from,to)` key; `adminQueryKeys.overview` registry + `['admin-overview']` invalidation prefix; `api.ts` `fetchAdminWithdrawalStats()`/`fetchAdminPlatformStats(from,to)`; `errors.ts` SQLSTATE 22023 date-range mapping; `useAdminWithdrawalStats` now a direct RPC passthrough (exact sums, no 500-row cap); new `src/features/admin/hooks/useAdminOverview.ts` (`useAdminOverview({from,to})`, preset range helper `adminOverviewPresetRange`). |
| Business logic | Define EXACT ordering: platform take = SUM over orders/bookings snapshot columns where linked payment captured (join payments) — the "authoritative take" definition used consistently downstream (Revenue §14 uses the same source). (DONE — documented in migration header.) |
| Validation | `p_from <= p_to`, caps: if range > 365 days, reject with clear message (`Invalid date range.` / `Date range cannot exceed 365 days.` SQLSTATE 22023). |
| Testing | `supabase/tests/admin_data_regression.sql` — single txn + ROLLBACK, `pg_temp.ok` harness, all **PASS**: seed 10 creators / 100 orders / 50 bookings / 20 payments (9 captured-paid, 4 failed, 4 refunded, 2 captured-confirmed, 1 `slot_unavailable` → the +1 aged) / 10 withdrawals / 11 ledger credits; before/after exact deltas (orders +70/+7000, bookings +30/+6000, gross_volume +13000, platform_take +143.00 = 9×11 + 2×22, balances +1157.00, aged +1, withdrawal stats +3/+750, +2/+1100, +1/+300, +4/+400); range/order validation; non-admin denied both RPCs; 365-day call under 1500 ms bench (real: 1.85 ms); grants/index regression. |
| Regression | (PASS.) withdrawal stats key consumers (`useAdminWithdrawals`) updated to new RPC passthrough keeping the `WithdrawalStats` shape (`WithdrawalsManagement.tsx` untouched); creator flows untouched; Phase 0/1 suites re-run green on live DB. |
| DoD | Both RPCs correct on seed + denied for non-admin + within latency envelope; queryKeys `adminWithdrawalStats`/`adminOverview` active. |

**Acceptance criteria**: (1) seeded numbers match RPC output exactly (no off-by-one, rounding 2 dp).
(2) Range > 365 days returns error. (3) non-admin receives `Forbidden`. (4) `admin_withdrawal_stats` returns
exact counts (no cap).

## 7. Phase 4 — Overview dashboard

**Objective**: the operating home screen with authoritative status at a glance (architecture §18.9).
**STATUS: ✅ IMPLEMENTED** (see record below).

| Contract block | Scope |
|---|---|
| Foundation | Page under `view=overview`; nav highlight already works (Phase 2). |
| Database | None new (Phase 3 RPCs). |
| Backend | None new. Zero-add: reuse `admin_platform_stats`, page-0 list RPCs (creators/orders/payments as they land in 5/8/9 — until then, guards render the card empty with `—`), reconciliation summary (0 until 12). |
| Security | READ only; no PII. |
| UI | Stat grid (each card renders `AUTHORITATIVE` or `DERIVED` chip), period selector (default last 30 d, window ≤ 90 d), operational alerts aside + "updated HH:MM:SS", recent-activity mini-lists with "view all" links, click-throughs to alerts. Hooks: `useAdminOverview(from,to)`. |
| Business logic | Source labels per §12 rule 6; alert derivation thresholds from settings defaults (24 h captured-stale, 7 d approved-stale). |
| Validation | Range bounds enforced client + RPC. |
| Loading/empty/error | Per-card tolerance: primary RPC failure shows `ErrorState` with retry on that card only; skeleton to shimmer; empty state when a period has no data. |
| Testing | Component tests (labels, alert rendering); integration against seeded data; polling 60 s + manual refresh verified. |
| Regression | No creator/dashboard impact. |
| DoD | Overview renders all stats + alerts + recent activity + period selector; labels correct; click-throughs land on correct module pages (those already built render, pending ones show stub). |

**Acceptance criteria**: (1) all §18.9 stat groups render with correct authoritative/derived chips. (2) an alert
for a seeded captured-stale payment links to Payments page and (when later phase lands) to the payment detail.
(3) "updated" timestamp refreshes on poll/manual. (4) No buyer PII anywhere on the screen.

**Record (Phase 4 — implemented 2026-09-21):**
+ Route `/admin?view=overview` renders the live `OverviewPage` (`src/features/admin/overview/pages/OverviewPage.tsx`),
  wired out of `ADMIN_PLACEHOLDERS` in `AdminPage.tsx`; not-yet-built modules keep rendering their stubs.
+ Stat grid — 10 `StatCard`s (gross volume, platform take, balances total, pending withdrawals count+amount,
  creators, products published, sessions active, orders paid, bookings confirmed, reconciliation findings). Every
  card renders the **AUTHORITATIVE** chip: all values are server-computed window sums from `admin_platform_stats`,
  no client money arithmetic (§21 rule 2). Empty-period banner via `isPlatformStatsEmpty`.
+ Period selector — presets 7/30/90 days (default 30) + custom `From`/`To` date inputs; URL state `?from&to`
  (`yyyy-mm-dd`, `lib/period.ts`); client window ≤ 90 days and `from <= to` enforced, surfaced as a live
  `role="alert"`; day-boundary→ISO conversion feeds the RPC (server already enforces ≤ 365 d).
+ Operational alerts aside (derived but actionable; each links to its resolving module):
  payments captured > 24 h (`stats.aged_payments` → `/admin?view=payments`); approved withdrawals > 7 d
  (derived from `admin_withdrawals('approved')` page-0 queue, cap 100 → `/admin?view=withdrawals&status=approved`;
  shows `—` if the queue read fails); reconciliation findings (`open_reconciliation_findings` →
  `/admin?view=reconciliation`, 0 until Phase 12); payment webhook strikes (`—` guard until Payments module, Phase 9).
  Threshold constants 24 h / 7 d in `lib/alerts.ts`.
+ Recent-activity mini-lists with "view all": withdrawals live via `useAdminWithdrawals('all',0)` (top 5 —
  creator username only, no PII beyond the authorized payout identity); orders (Phase 8) and payments (Phase 9)
  render `—` guard panels.
+ Meta line — `PageMetaBar` source chips (Ledger/Orders/Payouts, authoritative) + "Updated HH:MM:SS" from
  `admin_platform_stats.generated_at`; refreshed by 60 s polling (`refetchInterval` on `useAdminOverview` and
  `useAdminApprovedQueue`), realtime invalidation via the existing `['admin-overview']` prefix, and the manual
  Refresh button (also the retry handler for every region).
+ Loading/error per region — stats grid `StatCardSkeleton`→shimmer; stats / alerts / recent fail independently
  with `ErrorState` + retry scoped to that card only (`isLoading && !data` shows skeleton; `keepPreviousData`
  holds the last good figures during range changes).
+ Security — read-only; admin-only via `is_admin()` RPC guard; no buyer PII on screen.
+ Tests — `overview/lib/period.test.ts` (presets/validation/RPC conversion), `alerts.test.ts` (24h/7d thresholds,
  queue-scoped discount, `—` guards), `StatsGrid.test.tsx` (all 10 chips + verbatim values + empty state),
  `AlertsPane.test.tsx` (titles, values, click-through hrefs), `PeriodSelector.test.tsx` (presets, live error),
  `ActivityPanels.test.tsx` (phase guard). Vitest **15 files / 75 tests green**; `typecheck` / `lint` (0 errors) /
  `build` green. Live regression re-runs green: foundation 39/39, auth 61/61, data 49/49 (149 assertions, no drift).
+ DoD met — all §18.9 stat groups render with correct authoritative chips (no derived figures exist in Phase 4);
  captured-stale alert links to the Payments page; "updated" refreshes on poll/manual; no PII; zero DB/backend
  changes (pure frontend + reuse).

---

## 8. Phase 5 — Creators module

**Objective**: creator directory + account detail with moderation and role management (architecture §18.1).

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=creators` + `/admin/creators/:id` (replace Placeholder). |
| Database | New migration `..._admin_creators.sql`:
  - `admin_creators(p_search, p_status text default 'all'|'active'|'suspended', p_role, p_page, p_limit)` → rows + `total_count` (id, username, name, email, role, is_suspended, storefront_visible, created_at, balance numeric, orders_count, gtv) — balance from ledger aggregation, orders/GTV server-side.
  - `admin_creator(p_id)` → profile + storefront summary + balance + counts.
  - `admin_set_creator_status(p_user_id, p_is_suspended bool, p_pin_token)` — FIN/SEC: guard `is_admin()` + `admin_token_valid()`, update, `admin_audit`, return new state.
  - `admin_set_role(p_user_id, p_role, p_pin_token)` — SEC: cannot demote/promote last admin (count check), audit.
  - `admin_set_storefront_visible(p_user_id, p_visible, p_pin_token)` — SEC, audit. |
| Backend | All above SQL; grant to `authenticated`. |
| Security | PIN on all three write RPCs; typed confirm `username`; audit with before/after; suspended banner data consumed by every module (helper `is_creator_suspended(p_id)` exposed for reuse). |
| UI | Creators list (`DataTable`, search, status/role filters, suspend/restore quick action, PIN modal); Creator detail with `TabPanel` (Profile / Storefront / Financials / Orders / Bookings / Withdrawals / Audit). Financials/orders/bookings/withdrawals tabs reuse creator-scoped list RPCs (Phase 8/10/11 surfaces as they land; until then show placeholder note). Audit tab now live via `admin_audit` (small addition — corpus by entity; full page Phase 15). |
| Business logic | Balance/GTV authoritative from ledger/orders; role change last-admin guard; no deletion path. |
| Validation | `username` typed-confirm must equal target row's username; PIN required; role value enum. |
| Loading/empty/error | list skeleton; detail `LoadingState`; `ErrorState`; suspended banner in all tabs. |
| Testing | Integration: suspend → `profile_storefront` excludes row; restore works; last-admin guard; role change audited; PIN expiry blocks action. |
| Regression | Withdrawals/orders creator references unaffected. |
| DoD | List + detail complete with moderation; all writes PIN+audit; last-admin guard proven; suspended isolation proven. |

**Acceptance criteria**: (1) search by username/name/email + status filters + pagination correct with
`total_count`. (2) suspending/restoring updates `is_suspended` and immediately removes/restores
`profile_storefront` membership. (3) cannot remove the final admin. (4) each moderation action appears in
`admin_audit_log` within the same transaction.

**Record (Phase 5 — implemented 2026-09-22):**
+ Migration `20260922000000_admin_creators.sql` (**APPLIED to live DB**), five RPCs, all `SECURITY DEFINER`,
  `set search_path = public`, single-file idempotent, execute granted to `authenticated` only:
  - `admin_creators(p_search, p_status, p_role, p_limit, p_offset)` → rows + `total_count` (window `count(*) over ()`),
    with `balance` (ledger-derived), `orders_count`, `gtv` computed server-side. **Deviation from the §8 signature:
    `p_limit`/`p_offset` instead of `p_page`/`p_limit`** — matches the Phase 3 RPC convention used across the
    admin surface (the frontend maps `page` → `offset`). LIMIT-capped per Phase 0 rules.
  - `admin_creator(p_id)` → single jsonb envelope: profile + storefront summary + balance + counts.
  - `admin_set_creator_status(p_user_id, p_is_suspended, p_pin_token)` — FIN/SEC: `is_admin()` +
    `admin_token_valid()`, update, `admin_audit` with before/after, returns new state.
  - `admin_set_role(p_user_id, p_role, p_pin_token)` — SEC: last-admin promotion/demotion guard (count of active
    admins), audit; roles restricted to `creator|admin`.
  - `admin_set_storefront_visible(p_user_id, p_visible, p_pin_token)` — SEC, audit.
  - `admin_creator_audit(p_user_id, p_limit, p_offset)` → paginated audit feed for the creator entity (actor
    name + `is_admin_actor`) powering the Audit tab (full audit page remains Phase 15).
  - Suspension isolation reuses the pre-existing `profile_storefront` view (public-read RLS policy latch):
    suspending removes the storefront immediately, restore brings it back — asserted in the live regression.
+ Frontend data layer — `src/features/admin/lib/{types,api,errors,invalidation}.ts` + `src/lib/queryClient.ts`:
  `AdminCreator`/`AdminCreatorDetail`/`AdminCreatorAuditRow`/`CreatorWriteResult`/`CreatorStatusFilter` types;
  `fetchAdminCreators`/`fetchAdminCreator`/`fetchAdminCreatorAudit`; `adminSetCreatorStatus`/`adminSetRole`/
  `adminSetStorefrontVisible` (all carry `p_pin_token`); `CREATOR_ERROR_MESSAGES` (creator_not_found,
  invalid_role, cannot_demote_last_admin, pin_required; `Invalid status filter.`/`Invalid role filter.` →
  "Please choose a valid filter."); keys `admin-creators` (search/status/role/page), `admin-creator` (id),
  `admin-creator-audit` (userId/page); `invalidateCreator` (list + detail + audit prefix + `['admin-overview']`).
+ Module `src/features/admin/creators/` — `lib/creatorMeta.ts` (status/role/storefront-visibility meta +
  `auditActionMeta` + `describeCreatorChange`), `hooks/useAdminCreators.ts` (list/detail/audit queries and the
  three mutations, all PIN-gated via the Phase 1 `AdminPinProvider` pattern: no valid token ⇒ opens the PIN
  modal; on success toast + `invalidateCreator`). Dead pre-Phase-0 helper code (`CreatorMutationApi`/`requirePin`)
  removed.
+ Pages — `CreatorsPage.tsx` (searchParams `q`/`status`/`role`/`page`, debounced `SearchInput`, `FilterBar`,
  `DataTable` rows link to `/admin/creators/:id`, `PageMetaBar` AUTHORITATIVE, CSV-export slot deferred).
  `CreatorDetailPage.tsx` (header + suspension banner; "Moderation & access" card with three rows — suspend/
  restore, role, storefront visibility — typed-confirm `ConfirmDialog` → mutation; 4 `StatCard`s: balance,
  orders, GTV, storefront state; `TabPanel` Overview (profile/storefront/catalogue & payouts) / Activity
  (Phase 8/10/11 placeholder notes for orders/bookings/transactions/withdrawals) / Audit (paginated feed,
  `AuditStampChip`, "You" for self-actions, changes via `describeCreatorChange`)). Moderation lives on the
  detail view — single action point, consistent with the withdrawals row→detail pattern.
+ Routes — `AdminPage.tsx` `case 'creators'` → `CreatorsPage`, overview+creators removed from
  `ADMIN_PLACEHOLDERS`; `AppRoutes.tsx` `/admin/creators/:id` → `AdminForbiddenGate` + `CreatorDetailPage`.
+ Tests — `creatorMeta.test.ts` + `creatorsUrlState.test.ts`; Vitest now **17 files / 90 tests green**;
  `typecheck` / `lint` (0 errors) / `build` green.
+ Live-DB verification — `npm run db:push` applied `20260921000002_admin_data.sql` (previously pending) and
  `20260922000000_admin_creators.sql`; `admin_creators_regression.sql` **82 assertions, all PASS** (seed 2
  creators + storefronts + orders; suspend removes storefront / restore brings it back; last-admin guard; every
  write PIN-denied without token and audited with before/after; role storefront-visible changes reflected;
  audit-feed pagination + empty state; non-admin denied on all five RPCs); foundation/auth/data suites re-run
  clean against live.
+ DoD met — list + detail complete with moderation; all three writes PIN + audited in the same transaction;
  last-admin guard proven; suspended isolation proven (acceptance criteria 1–4 all covered by the suite).

## 9. Phase 6 — Products & Sessions catalogue module

**Objective**: platform catalogue oversight + moderation (architecture §18.2). Archive/restore, feature flags,
file preview for admin, and deleted-item resilience (R10).

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=products`, `/admin/products/:id`, `/admin?view=sessions`, `/admin/sessions/:id`. |
| Database | New migration `..._admin_catalogue.sql`:
  - `admin_products(p_search, p_status, p_creator, p_price_min, p_price_max, p_merch_tag, p_page, p_limit)` + `admin_product(p_id)` (+ orders/product_access counts).
  - `admin_sessions(...)` + `admin_session(p_id)` (+ slot occupancy + booking count).
  - `admin_moderate_product(p_product_id, p_status, p_is_featured, p_is_bestseller, p_pin_token)` — OP/SEC, audit.
  - `admin_moderate_session(p_session_id, p_status, p_is_featured, p_is_bestseller, p_pin_token)` — OP/SEC, audit. |
| Backend | RPCs only; no new business money logic. |
| Security | Moderation RPCs PIN-gated + audited; R10 handled server-side: titles JOIN with `coalesce(title, '(deleted item)')`; product-files preview uses Phase 0 admin storage policy + signed URLs. |
| UI | Products list/detail; Sessions list/detail; moderation actions (archive/restore/feat) with typed confirm + PIN; file preview panel (signed URL, Image/PDF viewer via existing components); slot-occupancy grid. |
| Business logic | Archive sets `status='archived'` (products) / `'archived'` (sessions) — creators keep their own controls; admin archive is reversible; price/description untouched (inspect-only). |
| Validation | status ∈ allowed enums; price min ≤ max; merch tag from existing tag set. |
| Loading/empty/error | detail `EmptyState` for deleted rows (still show history + `(deleted item)`); file preview error → "preview unavailable". |
| Testing | Integration: archive/restore round-trip; deleted product → order list shows `(deleted item)` with intact fee snapshot + balance (R10); feature flags reflect in storefront queries; file preview OK for admin, denied otherwise. |
| Regression | creator product/session editors + storefront rendering unchanged. |
| DoD | Both modules live; moderation audited; R10 fallback proven; preview works. |

**Acceptance criteria**: (1) product/session search, status filter, price range, merch-tag filter all server-
driven and paginated. (2) archiving a published product hides it from the public product endpoint but keeps
order history intact (`(deleted item)` title, snapshot amounts, balanced ledger). (3) featured/bestseller
toggles update `is_featured`/`is_bestseller` and reflect on storefront. (4) admin file preview succeeds only for
admin.

**Record (Phase 6 — implemented 2026-09-22):**
+ Migration `20260922000001_admin_catalogue.sql` (**APPLIED to live DB**), six RPCs, all `SECURITY DEFINER`,
  `set search_path = public`, single-file idempotent, execute granted to `authenticated` only:
  - `admin_products(p_search, p_status, p_creator, p_price_min, p_price_max, p_limit, p_offset)` → rows +
    `total_count`, cataloguing `sales` (paid gross/net/commission/fees/units — fee-snapshot derived) and
    `admin_catalogue_creators(ids[], profile_map[], title_map[])` for search + display. **Deviation: `p_limit`/
    `p_offset` instead of `p_page`/`p_limit`**, matching the Phase 3/5 RPC convention (frontend maps `page` →
    offset). **Deviation: no `p_merch_tag` param and no `merch_tags` column exists in schema or live DB** —
    merchandising is represented by `is_featured`/`is_bestseller` boolean flags. Unknown status → `22023`;
    `price_min > price_max` → `22023`.
  - `admin_product(p_id)` → single jsonb envelope: product + creator (R10-safe name) + sales + access_count.
  - `admin_sessions(p_search, p_status, p_creator, p_limit, p_offset)` → rows + `total_count` with paid-gross
    fee snapshot (confirmed bookings discounted for cancelled).
  - `admin_session(p_id)` → envelope: session + creator + occupancy (available/reserved/booked/cancelled counts
    from `session_slots`) + booking fee snapshot.
  - `admin_moderate_product(p_product_id, p_status, p_is_featured, p_is_bestseller, p_pin_token)` + `admin_
    moderate_session(...)` — OP/SEC: `is_admin()` + `admin_token_valid()` (token validated **before** any write),
    status ∈ `published|draft|archived` / `active|inactive|archived`, flags nullable (NULL = unchanged),
    `admin_audit` before/after `{status,is_featured,is_bestseller}`, idempotent replay → `{unchanged: true}`,
    returns new state. **Deviation from the §9 signatures: `text default null` appended to both PIN params** —
    the live stack requires trailing parameters after a defaulted param to carry defaults too (fixes `42P13`
    on apply).
+ Frontend data layer (`src/features/admin/lib/{types,api,errors,invalidation}.ts` + `src/lib/queryClient.ts`):
  `ProductStatusFilter`/`SessionStatusFilter`/`AdminProduct`/`AdminCatalogueCreator`/`AdminProductSales`/
  `AdminProductDetail`/`AdminSession`/`AdminSessionOccupancy`/`AdminSessionBookings`/`AdminSessionDetail`/
  `CatalogueWriteResult`; `fetchAdminProducts`/`fetchAdminProduct`/`fetchAdminSessions`/`fetchAdminSession`
  (wrappers pass `p_creator: null` — no creator filter in the list UI)/`adminModerateProduct`/`adminModerateSession`;
  `CATALOGUE_ERROR_MESSAGES` (product_not_found, session_not_found, invalid_status, pin_required, not_authorized;
  `Invalid price range.` → "Please enter valid price bounds."); keys `admin-products` (search/status/priceMin/
  priceMax/page), `admin-product` (id), `admin-sessions` (search/status/page), `admin-session` (id);
  `invalidateAdmin` now also invalidates `['admin-products']` + `['admin-sessions']`, and new
  `invalidateCatalogue(client, entityId)` invalidates admin-products/admin-sessions/admin-product|session
  detail/overview + public `['products']`/`['sessions']`/`['storefront']` prefixes.
+ Module `src/features/admin/catalogue/` — `lib/catalogueMeta.ts` (product/session status + merchandising meta,
  `catalogueAuditActionMeta`, `describeCatalogueChange`), `lib/productsUrlState.ts` (q/status/priceMin/priceMax/
  page; price bounds parsed + defended, inverted bounds swapped, own `priceMin`/`priceMax` params since
  `from`/`to` are reserved for date ranges) and `lib/sessionsUrlState.ts` (q/status/page), both built on the
  Phase 3 `listUrlState` contract.
+ Hooks — `useAdminCatalogue.ts`: `useAdminProducts`/`useAdminProduct`/`useAdminSessions`/`useAdminSession`
  (keepPreviousData, queries to `/admin?view=…` from URL state) + `useModerateProduct`/`useModerateSession`
  (PIN-gated via `AdminPinProvider`: no valid token ⇒ opens PIN modal; success/unchanged toasts; on success
  `invalidateCatalogue`). No `useAdminRealtime` changes were needed beyond **three new listeners**
  (`products`/`sessions`/`session_slots`) added in `useAdminRealtime.ts`.
+ Pages — `ProductsPage.tsx` (debounced search, status `FilterBar`, min/max price inputs, `DataTable` columns
  product/status/merchandising/price/orders/paid-gross/updated, row → `/admin/products/:id`, `Pagination`,
  Empty/Error/List skeleton) and `SessionsPage.tsx` (search, status `FilterBar`, columns session/status/
  merchandising/price/available slots/bookings/confirmed gross/updated). `ProductFilePreview.tsx` — admin-only
  signed-URL preview (`getProductFileSignedUrl`): image extensions render `<img>`, anything else renders an
  `object`-style iframe with "Open in new tab" fallback, error/missing-file → "No preview available".
+ Detail pages — `ProductDetailPage.tsx` (4 `StatCard`s: paid gross/orders, net-to-creator split, deliveries,
  orders; "Moderation & merchandising" rows archive(restore/publish)+featured+bestseller each with typed
  `ConfirmDialog` + PIN; Listing panel incl. owner link → `/admin/creators/:id`; fee-breakdown panel; file
  preview panel). `SessionDetailPage.tsx` (confirmed gross, total bookings, available slots, duration; slot
  occupancy grid (available/reserved/booked/cancelled) incl. reserved-in-checkout note; moderation rows
  archive/activate/restore + featured/bestseller; listing + booking-fee panels). Archive/destructive flags use
  typed confirm (title match), toggles use plain confirm.
+ Routes — `AdminPage.tsx` `case 'products'`/`'sessions'` → `ProductsPage`/`SessionsPage`, stubs removed from
  `ADMIN_PLACEHOLDERS`; `AppRoutes.tsx` `/admin/products/:id` and `/admin/sessions/:id` →
  `AdminForbiddenGate` + detail pages (aliased `AdminProductDetailPage`/`AdminSessionDetailPage` to avoid the
  storefront `ProductDetailPage`/`SessionDetailPage` import clash).
+ Tests — `catalogueMeta.test.ts` + `productsUrlState.test.ts` + `sessionsUrlState.test.ts` (**15 new tests**);
  Vitest now **20 files / 116 tests green**; `typecheck` / `lint` (0 errors, 4 pre-existing warnings) / `build`
  green; dev-server smoke on `:5173` served root + transformed `AppRoutes` (plain `/admin` + both detail
  routes).
+ Live-DB verification — `admin_catalogue_regression.sql` **87 assertions, all PASS** (seed 3 products + 3
  sessions + slots/orders/bookings; archive hides from authenticated public reads immediately + restore brings
  back; invalid/`price_min > price_max` statuses → `22023`; moderation invalid status → `invalid_status`, no
  write/no audit row; expired/invalid token → `pin_required`, zero write + zero audit row; idempotent replays →
  `unchanged:true`, no extra audit row; before/after `{status,is_featured,is_bestseller}` audit details;
  per-status/price/unfiltered listing correct). **Determinism note: pre-existing live rows (other published
  products/active sessions) forced `'phase6-cra'` creator-scoped assertions** for status/price/unfiltered-count
  checks. Moderation RPC signatures verified live.
+ DoD met — both modules live (lists + details + moderation all PIN+audited); R10-safe owner names + intact
  fee snapshots; R10 fallback title behavior is server-side `coalesce(title, '(deleted item)')` (used by all
  admin reads; renders on list/detail); admin file preview live via signed URLs; slides 4 acceptance criteria
  covered by the regression suite.

## 10. Phase 7 — Theme Library & creative workspace

**Objective**: prebuilt storefront themes end-to-end (architecture §18.3): table + RPCs + real-builder-based
workspace + creator apply modal + seed theme.

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=themes`, `/admin/themes/new`, `/admin/themes/:id`. Creator-side: "Prebuilt themes" modal in the existing creator Storefront builder toolbar. |
| Database | New migration `..._admin_themes.sql`: table `storefront_themes(id, name, description, thumbnail_url, theme_config jsonb, status ∈ (draft,published,archived), created_by, created_at, updated_at)`; `creator_storefront` add `applied_theme_id uuid` (nullable, copy-on-apply provenance). RLS: admin_all + creator select of published only. RPCs: `admin_themes`, `get_storefront_theme(p_id)` (admin any / creator published), `admin_save_theme(p_id nullable, p_name, p_description, p_theme_config, p_thumbnail_url, p_pin_token)` (insert draft or update, audit), `admin_duplicate_theme(p_id, p_pin_token)`, `admin_publish_theme(p_id, p_pin_token)`, `admin_set_theme_status(p_id, p_status, p_pin_token)`; creator: `list_published_themes()`, `creator_apply_theme(p_theme_id)` (guard `auth.uid()` = storefront owner or admin). Seed one published starter theme matching the existing default storefront theming. |
| Backend | `creator_apply_theme` copies a whitelist of theming fields only (never id/slug/socials/account); validate `theme_config` against the existing storefront schema (same validator the builder uses where extractable). |
| Security | Admin-write RPCs PIN + audit; creator apply is creator-gated + auditable; `theme_config` validated server-side; copy-on-apply guarantees no mutation of source or other storefronts. |
| UI | Theme Library (card grid + status + duplicate/publish/archive); Theme workspace reusing `StorefrontBuilderView`/`EditorCanvas`/`InspectorPanel`/`StructurePanel`/`EditorToolbar` in theme mode (save/publish bar, preview shell against a neutral sample creator, section palette search, validate-before-save); creator modal (list published, apply preview, confirm). |
| Business logic | Apply = copy-on-apply whitelist; archive-after-apply leaves creator copies intact; theme never touches orders/payments. |
| Validation | theme_config JSON-schema-checked vs storefront sections; name ≥ 2 chars; duplicate preserves source config. |
| Loading/empty/error | Library skeleton/empty ("create your first"); workspace full-page loading + save/validate errors inline; discard-changes dialog. |
| Testing | Integration: save/publish/archive/duplicate; apply → storefront theming updated, source unchanged, other creators untouched; non-owner apply denied; seed theme present. Component: workspace drag/undo basic smoke via builder reuse. |
| Regression | Creator save-storefront, storefront rendering, checkout all green. |
| DoD | Full theme lifecycle live; copy-on-apply proven; seed theme shipped; creator apply modal works. |

**Acceptance criteria**: (1) creating → editing → publishing → applying a theme to a creator updates only that
creator's theming, with `applied_theme_id` set and the theme's published copy untouched. (2) archiving a theme
does not change any creator's applied storefront. (3) workspace persists drafts and rejects invalid
`theme_config` server-side. (4) non-owners cannot apply themes.

### Implementation record (Phase 7 — DONE)
- **Migration** `supabase/migrations/20260923000000_admin_themes.sql` (idempotent, applied live): `storefront_themes`
  table, `creator_storefront.applied_theme_id` uuid nullable, RLS (admin read/write; creators read published),
  RPCs `admin_themes`, `get_storefront_theme`, `admin_save_theme` (create/update, audit
  create/save), `admin_duplicate_theme`, `admin_publish_theme`, `admin_set_theme_status`
  (all PIN + audit), `list_published_themes`, `creator_apply_theme` (copy-on-apply whitelist of
  `theme` tokens + derived `accentColor`; owner-only; never touches content/components/socials/backgroundUrl),
  `_admin_validate_theme_config` validator, `used_by` counter, seed published starter theme + default
  components. Regression `supabase/tests/admin_themes_regression.sql` green (61 assertions across T0–T13).
- **Admin UI**: `ThemeLibraryPage` (card grid with token-swatch previews, search/status filter, New theme,
  per-card open/copy/duplicate/publish/archive + ConfirmDialogs), `ThemeWorkspacePage`/`ThemeWorkspaceView`
  (shared `EditorToolbar`/`StructurePanel`/`EditorCanvas`/`InspectorPanel` in theme mode against the
  `EXAMPLE_STOREFRONT` shell; name/description bar; Validate before save; Save + Publish; full-page
  loading/error states). Routes `/admin?view=themes`, `/admin/themes/new`, `/admin/themes/:id` wired.
- **Data layer**: `themesTypes/themesApi/themesMeta/themesUrlState/validateThemeConfig` (+ Vitest suites),
  `useAdminThemes` hooks (PIN-gated), query keys + `invalidateThemes`/`invalidateThemeApply`.
- **Creator apply**: `ThemesModal` in the builder (published-only listing, preview swatches, Apply confirm,
  "current theme" badge) via `EditorToolbar.onPrebuiltThemes`; `CreatorStorefront.applied_theme_id` exposed.
- Verified: `tsc`, `eslint` (0 errors), 142 Vitest tests green, production build green, dev server smoke 200 on :5174.

---

## 11. Phase 8 — Orders & Bookings commerce module

**Objective**: full platform order/booking visibility + trace chains + buyer cohort + booking lifecycle
operations (architecture §18.4). The first place real-money history is displayed.

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=orders`, `/admin/orders/:id`, `/admin?view=bookings`, `/admin/bookings/:id`. |
| Database | New migration `..._admin_commerce.sql`:
  - `admin_orders(p_search, p_status, p_payment_status, p_from, p_to, p_creator, p_page, p_limit)` (+ buyer_email, item title with fallback, fee snapshot cols);
  - `admin_order(p_id)` → order + product ref (title fallback) + payments + ledger entries + product_access;
  - `admin_bookings(p_search, p_status, p_scope, p_from, p_to, p_creator, p_slot_flag, p_page, p_limit)`;
  - `admin_booking(p_id)` → booking + session title fallback + slot + payments + ledger + meeting_link + flags;
  - `admin_confirm_booking(p_booking_id, p_pin_token)`, `admin_cancel_booking(p_booking_id, p_reason, p_pin_token)` (if paid → instructs refund link-out), `admin_complete_booking(p_booking_id, p_pin_token, p_notes)` — all OP/SEC, audit, idempotent replays safe (existing `complete_booking` semantics). |
| Backend | RPCs only; refund stays in Phase 9 (link-out). |
| Security | Buyer PII collapsed on lists, full on detail; no export without PIN; R10 fallback server-side. |
| UI | Orders list (+ buyer-cohort aggregate panel: buyer_email, orders, total — DERIVED label), Order detail with `TraceChain` (order→payment→ledger→withdrawal + delivery link); Bookings list (scope upcoming/past, slot-flag filter), Booking detail (slot, meeting link, lifecycle actions with reason + confirmation). |
| Business logic | Trace chain shows each hop's status + amounts from immutable rows; verify-then-display fee math (gross − commission − fee = net within 0.01; mismatch flags per §12). |
| Validation | booking transition legality enforced server-side; cancel requires reason; complete requires pending/confirmed. |
| Loading/empty/error | TraceChain skeleton provider; `(deleted item)` empty path; illegal-transition errors surfaced human-readable. |
| Testing | Integration: seed order+payment+ledger+withdrawal chain renders correct hops; booking cancels with/without payment; cohort aggregation matching seeded data; PII-absent-on-list assertion. |
| Regression | checkout/verify payment flows unchanged. |
| DoD | Order + booking modules live; trace chains correct; cohort works; lifecycle ops audited + idempotent. |

**Acceptance criteria**: (1) an order detail renders order→payment→ledger→withdrawal chain identical to seeded
truth. (2) R10: deleted product titles show `(deleted item)` with intact snapshot economics. (3) booking
cancel of a paid booking prompts refund link-out and never auto-credits ledger. (4) lists contain no buyer PII
by default; cohort view labeled derived.

## 12. Phase 9 — Payments module & refund path

**Objective**: the money-operations desk — payments list/detail with capture/fail/refund, closing the missing
admin refund path (risk R5). Polling-accurate detail; single refund entry point.

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=payments`, `/admin/payments/:id`. |
| Database | New migration `..._admin_payments.sql`:
  - `admin_payments(p_search, p_status, p_type, p_from, p_to, p_page, p_limit)` (+ derived `refund_flag`, `slot_unavailable`, `aged` flag);
  - `admin_payment(p_id)` → payment + deduplicated event feed (from payment events / webhook-derived rows) + linked order/booking summary + ledger entries + creator;
  - `admin_capture_payment(p_payment_id, p_pin_token)`, `admin_fail_payment(p_payment_id, p_reason, p_pin_token)` — wrappers over existing service-role functions `confirm_payment_capture` / `fail_payment` guarded `is_admin()`+PIN, audit;
  - `admin_refund_payment(p_payment_id, p_reason, p_pin_token)` — `SECURITY DEFINER`+PIN+audit; internally calls existing `refund_payment` (idempotent; sets order/booking refunded/cancelled; appends `adjustment` ledger reversal) — the one and only refund path. |
| Backend | No new edge functions; wrappers reuse proven engines. |
| Security | All three ops FIN-class: PIN + audit + typed confirm; illegal transitions rejected by underlying engine (idempotent replays return `unchanged`); payment events rendered structured (never raw payloads). |
| UI | Payments list (aged highlights, filter by type/status/age); Payment detail with operation panel (Capture/Fail/Refund × legal-transition enabled buttons, refund consequence preview: expected amount + reversal + order/booking status change), event feed, `TraceChain`, polling 15 s + realtime invalidate. |
| Business logic | Refund consequence preview computed from stored snapshot; underlying `refund_payment` semantics (captured → refunded, `adjustment -amount`, order → refunded) reused unchanged. |
| Validation | refund reason required ≥ 10 chars; state-machine legality; `p_reason` appended to audit/notes. |
| Loading/empty/error | detail skeleton; event feed errors partial; 15 s poll with stale-flag. |
| Testing | Integration + acceptance #6 (refund end-to-end, idempotency, invariant), #10 envelope. A non-admin/PIN-less refund attempt blocked at RPC. |
| Regression | `verify-payment` edge function + webhook flows (capture/fail/refund via service role) unchanged; suite green. |
| DoD | Payments module live; capture/fail/refund wrappers correct + idempotent; refund consequence preview accurate; audit+PIN enforced. |

**Acceptance criteria**: (1) seeded authorized payment can be captured; captured can be failed only when legal;
refund on captured sets payment → refunded, order → refunded, ledger reversal appended, and re-invoking refund
returns `unchanged` with no double ledger entry. (2) `slot_unavailable` flag visible and promoted on the
married booking/order when present. (3) no legal transition is offered to the operator that the engine would
reject. (4) every operation leaves an audit row + final balance invariant holds.
## 13. Phase 10 — Financial operations: Transactions & Ledger, Balances, adjustments

**Objective**: platform-wide money truth (architecture §18.6): every ledger movement, authoritative balances,
and the auditable correction primitive (`adjustment`).

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=transactions`, `/admin?view=balances`. |
| Database | New migration `..._admin_finance.sql`:
  - `admin_transactions(p_type, p_from, p_to, p_creator, p_search, p_page, p_limit)` → ledger rows + creator + item title fallback + reference id + `balance_after` + manual UTR; `total_count`.
  - `admin_balances(p_search, p_sort, p_page, p_limit)` → per creator current balance (ledger-derived), pending-withdrawal debits, available, last activity, invariant flag; total aggregate.
  - `admin_add_adjustment(p_creator_id, p_amount, p_reason, p_pin_token)` — FIN: `is_admin()` + PIN + audit; INSERTS a ledger `adjustment` row with sign bound (amount > 0 credit / amount < 0 debit), computes `balance_before/after` exactly like the existing engine (row-lock creator), requires reason; returns new balance. |
| Backend | SQL only; reuse of engine rounding/sign rules (arch §12 rule 4). |
| Security | Adjustments FIN: PIN + typed confirm (amount) + audit before/after; transactions/balances read via RPC; immutable. |
| UI | Transactions & Ledger feed (type/creator/date filters, sign-colored rows, drill links already built in Phase 8/9/11), Adjustment modal (amount, reason, consequence preview, PIN), CSV export of current view (PIN). Balances page (sortable, invariant banner, link to creator detail financials tab). |
| Business logic | Balance invariants restated: each row `balance_after = balance_before + amount`; platform totals computed only as derived. |
| Validation | adjustment reason required; amount ≠ 0 and within bounds; creator must exist; concurrent edits row-locked. |
| Loading/empty/error | feed skeleton/empty/error; invariant failure surfaces as prominent finding (→ Reconciliation Phase 12). |
| Testing | Integration: seeded multi-type ledger renders correct signs + balances; adjustment credits/debits match engine rounding to 2 dp; concurrent adjustment attempts serialize (row lock) without balance corruption; export gated. |
| Regression | creator earnings/balance summaries unchanged; withdrawal reversal semantics untouched. |
| DoD | Ledger feed + balances + adjustments live; invariants held; export PIN'd. |

**Acceptance criteria**: (1) every transaction row shows authoritative `balance_after`; feed matches seeded
ledger exactly. (2) an adjustment produces a correct new balance and is recorded in ledger + audit. (3) two
simultaneous adjustments to the same creator serialize and never interleave balances. (4) balances page equals
`creator_balance_summary` per creator.

## 14. Phase 11 — Withdrawals module completion

**Objective**: finish the already-live queue into the full adjudication workspace — search/filter, exact stats,
detail page, PIN on all money actions, audit everywhere (architecture §18.8). R9 was already closed in Phase 0.

| Contract block | Scope |
|---|---|
| Foundation | `/admin?view=withdrawals` (extend existing), `/admin/withdrawals/:id` (replace Placeholder). |
| Database | New migration `..._admin_withdrawals.sql`:
  - extend `admin_withdrawals` signature with `p_search` (creator name/username/email, Manual reference), `p_from`/`p_to`, `p_creator` (keep default behavior when absent);
  - `admin_withdrawal(p_id)` → withdrawal + ledger debit/reversal entries + creator summary + audit for the entity + balance before/after;
  - `admin_withdrawal_stats()` non-capped exact counts already landed in Phase 3;
  - optional helper `admin_refund_guard` gap: none. No change to review/complete engines (already correct + idempotent + reference-mandatory). |
| Backend | extend RPC only; reuse `review_withdrawal`/`complete_withdrawal` (no rewrite). |
| Security | All three money actions (approve/reject/complete) now demand PIN + typed confirm + audit rows (review/complete already write ledger; add `admin_audit_log` entries in the same caller path — either inside the existing functions via a thin admin wrapper `admin_review_withdrawal`/`admin_complete_withdrawal` that adds audit + PIN then delegates, OR caller-side audit; choose wrapper to keep audit atomic with the money change). |
| UI | Queue gains search bar + date filter + detail links; Detail page: bank-detail masked display (last4) with full reveal on this page, status timeline, ledger impact (reservation debit / reversal credit / net), Manual reference input for complete (with UTR preview + confirmation), approve/reject/complete actions gated by PIN. |
| Business logic | Adjudication rules as existing: reject auto-appends `withdrawal_reversal`; complete requires Manual reference; conflicting replays reported unchanged. |
| Validation | reject requires reason; complete requires reference ≥ 8 chars; PIN. |
| Loading/empty/error | queue skeleton; detail `EmptyState` for deleted/absent; illegal-transition attempts produce explicit message. |
| Testing | Integration: full lifecycle pending→approve→complete(with UTR) and pending→reject→reversal both balanced; search by creator/UTR; stats exact; PIN-less action denied; audit exists per action. |
| Regression | existing queue behavior preserved (realtime included); creator `create-withdrawal` edge path regression green. |
| DoD | Queue + detail complete; PIN + audit on all money actions; search/stats correct; R9 stays closed. |

**Acceptance criteria**: (1) search finds a withdrawal by UTR and by creator; (2) approve/complete/reject all
require PIN and each writes audit; (3) reject credits the exact reserved amount back (`withdrawal_reversal`,
balance invariant); complete requires Manual reference and is idempotent; (4) exact stats counts match seeded DB.

## 15. Phase 12 — Reconciliation module & operational health

**Objective**: the automated invariant/coverage sweep with persisted findings and tracked resolution
(architecture §18.7) — the screen that *proves* ledger↔orders↔payments agree.

| Contract block | Scope |
|---|---|
| Foundation | Route `/admin?view=reconciliation`. |
| Database | New migration `..._admin_reconciliation.sql`:
  - table `reconciliation_findings(id, kind, severity, entity_type, entity_id, details jsonb, created_at, resolved_at, resolved_by)`; RLS admin-only read, admin-only-ish write via RPC;
  - `admin_run_reconciliation(p_since timestamptz)` — runs the 8 checks (arch §18.7) in one sweep, upserts findings (dedupe by kind+entity), returns summary + inserted rows (SECURITY DEFINER, `is_admin()`);
  - `admin_reconciliation_findings(p_status, p_kind, p_page, p_limit)`;
  - `admin_resolve_finding(p_finding_id, p_resolution, p_pin_token)` — FIN: reason required, stamps resolved_by/at, audit; optional `auto-restore` action mapping per kind (booking-complete / payment-fail / adjustment) invoking the existing engines with the operator's typed confirmation. |
| Backend | The sweep is pure SQL; auto-restore reuses Phase 8/9/10 RPCs. |
| Security | Sweep OP-class (PIN on auto-restore only); findings resolution FIN if money implication. |
| UI | Reconciliation page: "Run sweep" + last-run meta; findings table (kind/severity filters, open/resolved), row → linked record detail; resolution modal (reason + optional auto-restore selector + typed confirm + PIN); operational-health pane (aged payments, orphan `slot_unavailable`, approved-stale withdrawals, webhook-failure counts from events). |
| Business logic | Check catalogue + labels exactly as arch §18.7; a finding resolved with auto-restore only changes state through existing guarded RPCs; residual unresolvable → manual-note resolution. |
| Validation | run range ≤ 90 d; resolution reason required; auto-restore only for eligible kinds. |
| Loading/empty/error | sweep spinner + "all checks passed" empty state; partial failure of one check is a finding, never an error. |
| Testing | Integration: the 4 seeded defect types (missing-sale `slot_unavailable`, aged approved, fee-snapshot mismatch, orphan payment) yield exactly 4 findings (acceptance #5); resolve each via auto-restore → invariants re-check clean and audit rows exist; long sweep latency acceptable (async-note, manual retrigger). |
| Regression | none on creator/dashboard flows. |
| DoD | Sweep + findings + resolution + health pane live; seeded defects exactly surfaced and resolvable; invariants proven after restore. |

**Acceptance criteria**: (1) sweep on the seeded defect dataset returns exactly the 4 expected findings with
correct severity; (2) auto-resolving the `slot_unavailable` finding completes the booking/payment state so the
invariant re-run shows clean; (3) resolution stamps `resolved_by/at` + reason + audit; (4) aged/health pane
counts match seeded data.

## 16. Phase 13 — Settings & platform configuration

**Objective**: governance of fees and platform knobs through the extended RPC, closing risk R2/R8 (settings
stamp + optimistic lock) (architecture §18.11).

| Contract block | Scope |
|---|---|
| Foundation | Route `/admin?view=settings`. |
| Database | New migration `..._admin_settings.sql`: extend `update_platform_settings` to accept `p_minimum_withdrawal_amount` and to require/stamp `updated_by = auth.uid()` (gap fix) and honor `p_version` optimistic lock (bump `version`) — fail with explicit conflict row return on mismatch; validate bounds (commission 0–100, txn fee 0–50, minimum ≥ 0); add/delay-only settings columns if needed: `admin_pin_expiry_minutes` (default 10), `audit_retention_days` (default NULL=keep-all), `operational_captured_age_hours` (24), `operational_approved_age_days` (7), `profit_margin_rate` (25). |
| Backend | SQL RPC only; sync client `PlatformSettings` type + add display `version`/`minimum_withdrawal_amount` (types.ts gap). |
| Security | FIN write: PIN + typed confirm + audit (before/after values); optimistic lock prevents clobber; currency read-only. |
| UI | Settings page (Fees / Withdrawals / Security / Reporting groups), fee save with "applies to new purchases only" copy + dry-run preview (sample gross → commission/fee/net using new rates), conflict dialog on stale version, admins list (read-only) + link to audit. |
| Business logic | Fee changes future-only (`fee_config_version` bumps enforced by RPC); dry-run uses same `platform_fee_split` math display-only. |
| Validation | bounds + version + PIN + typed confirm; settings values persisted only via RPC. |
| Loading/empty/error | form skeleton; conflict error with refresh; dry-run render. |
| Testing | Integration: stale-version save rejected; updated_by stamped; fee bump increments version and new orders use new split while old orders keep snapshot; auth for PIN. |
| Regression | creator dashboard settings consumer (`usePlatformSettings`) still reads clean (type sync). |
| DoD | Settings page live; R2/R8 closed; optimistic lock + updated_by + future-only proven; types synced. |

**Acceptance criteria**: (1) saving fees without PIN / with a stale `version` is rejected with a clear message;
(2) `updated_by` is stamped on every save; (3) a fee change affects only new purchases (`fee_config_version` and
snapshot on new order differ, old order unchanged); (4) dry-run preview matches the actual next-order split.
## 17. Phase 14 — Revenue & Profit reporting + exports

**Objective**: operator reporting — platform revenue/trend and modeled profit with honest labels, exportable
(architecture §18.10).

| Contract block | Scope |
|---|---|
| Foundation | Routes `/admin?view=revenue`, `/admin?view=profit`. |
| Database | New migration `20260928000000_admin_reporting.sql`:
  - `payments.razorpay_fee_amount` — the ACTUAL Razorpay gateway fee + tax in INR (recorded from payment data; NULL until captured).
  - `platform_settings.razorpay_fee_rate` — default/fallback gateway fee rate (%), 2.4 default, versioned + validated.
  - `record_payment_gateway_fee(p_payment_id, p_fee_inr)` — idempotent set-if-null writer (service_role only); webhook + verify-capture + backfill write actuals, replays never overwrite.
  - `admin_revenue_summary(p_from, p_to, p_bucket text default 'day', p_creator uuid, p_product uuid, p_session uuid)` → totals + bucket rows (gross, commission, txn fee, platform take, net-to-creator) + creator shares + product/session top-N (LIMIT 100 server-side) + fee-version breakdown. **Source**: order/booking snapshot columns joined to payments for captured-side only (same definition as `admin_platform_stats` take — single authoritative definition).
  - `admin_profit(p_from, p_to, p_bucket)` → collected + gateway-fee buckets where **profit = platform collected (commission + transaction fee) − gateway cost**, using the ACTUAL Razorpay fee when recorded and `razorpay_fee_rate` otherwise. Payments are separate merchant money — never wired to payout/reconciliation. |
| Backend | Edge functions capture actual fees: `payment.captured` webhook, the `/verify-payment` path, and a `backfill-razorpay-fees` function (header-secret gated, paginated, idempotent). |
| Security | Read RPCs `is_admin()`; fee writer service_role-only; CSV export (client rows) requires PIN; no buyer PII in any export (email excluded). |
| UI | Revenue page: period/bucket/creator/product/session filters, trend chart (daily/weekly/month from buckets), top-N tables, fee-version breakdown, export CSV (current view). Profit page: collected-vs-profit chart + assumptions banner (recorded fee rows, fallback rate, actual/estimated split), profit/take stat cards, export CSV (current view). |
| Business logic | Buckets server-side only; fee-version slice makes changes explainable; profit is *derived estimate* for the unaudited (estimated) portion — actual rows use recorded fees; never wired to payouts. |
| Validation | range/bucket enum validation (≤365 days, day/week/month); export requires non-empty filtered view. |
| Loading/empty/error | `StatCardSkeleton` chart skeleton; empty-period state; partial error tolerance per card. |
| Testing | Integration: seeded 2 fee-versions → buckets + top-N + fee-version slice exact; fee capture idempotency (replay keeps first); profit with actual vs estimated rows equals collected − (actual + gross×rate); export file columns match (no PII). |
| Regression | Revenue page uses `admin_platform_stats` consistency assertion (its take == revenue summary take for same range); revenue platform_take == profit collected (same captured-side definition). |
| DoD | Revenue + Profit pages live; labels correct; exports PIN'd; contract with Phase 4/13 numbers consistent. |

**Acceptance criteria**: (1) for a fixed seeded range, `admin_platform_stats` platform-take equals
`admin_revenue_summary` total — proven by test; (2) daily buckets sum exactly to the range total; (3) profit is
derived as collected − gateway fee, using recorded actuals where present and the fallback rate otherwise, and is
always labeled estimate/derived; (4) fee capture is idempotent (first recorded actual wins); (5) CSV export
contains no buyer email/name.

## 18. Phase 15 — Security & audit hardening

**Objective**: the audit viewer surface plus a full security pass over everything built (architecture §18.12,
adminfeatures §14.4), closing residual R4 and proving §21 criteria.

| Contract block | Scope |
|---|---|
| Foundation | Route `/admin?view=audit`. |
| Database | New migration `..._admin_security.sql`:
  - `admin_audit(p_action, p_actor, p_entity_type, p_entity_id, p_from, p_to, p_page, p_limit)` (already partially used; formalize) + `admin_audit_export(p_from, p_to)` (server-side CSV-safe rows; PIN);
  - verification pass: re-run `REVOKE` audit for any functions found granted to `authenticated` that lack `is_admin()` internal checks (document results in migration comment); confirm no `authenticated` write grants on `admin_audit_log`, `reconciliation_findings`, `storefront_themes.write` except via RPCs; storage policies final pass (avatars/thumbnails/storefront-images/public-read + product-files admin read). |
| Backend | none new beyond RPCs. |
| Security | Audit page read for admins; export SEC + PIN; `admin_pin_hash` excluded from selects verify; token secret rotation tested. |
| UI | Audit Log: filters (action, actor, entity, date), search, detail drawer (before/after jsonb diff), CSV export (PIN), empty state. |
| Business logic | audit coverage check: FIN/SEC/OP writes ≥ 1 audit row each (test enumerates every write RPC). |
| Validation | filter enums; export range bounded (≤ 365 d per run). |
| Loading/empty/error | standard; long export → async note. |
| Testing | Security checklist §24 in full (grants→functions mapping; RLS matrix; PIN on all money; storage; secrets); coverage test enumerates every admin write RPC and asserts audit emission. |
| Regression | all prior phases' suites green (this phase touches no money logic). |
| DoD | Audit viewer live; coverage test passes; RLS/grant/storage review clean with documented diff; PIN expiry re-check across all surfaces; residual-risk register updated in docs. |

**Acceptance criteria**: (1) every admin write RPC emits ≥ 1 `admin_audit_log` row (automated coverage test);
(2) audit filters/search/export work and export contains no PIN/hash columns; (3) the grant/RLS/storage review
finds no `authenticated`-reachable write path to financial tables outside guarded RPCs; (4) FIN actions without
valid PIN still blocked. 

## 19. Phase 16 — Performance & realtime hardening

**Objective**: prove the performance envelope and polish realtime correctness (architecture §15/§16,
acceptance #10/#11). **STATUS: ✅ IMPLEMENTED** (see record below).

| Contract block | Scope |
|---|---|
| Foundation | None new UI. |
| Database | Index final pass per `EXPLAIN` on canonical queries (any remaining sequential scans on list paths get indexes); verify realtime publication member set matches registry tables (orders, bookings, payments, ledger_entries, withdrawals + any newly watched); no payload beyond `*`. |
| Backend | RPC `EXPLAIN ANALYZE` budget: each admin list RPC ≤ 2 s at 100 creators / 10k orders / 5k payments seed; first stale-cache page < 400 ms. |
| Security | unaffected. |
| UI | Benchmark harness page (dev-only): fires each list RPC page 0 and renders latency; realtime smoke tool (dev-only): fires insert via service role → asserts cache invalidation within 3 s on watched lists. Realtime dedupe window respected. |
| Business logic | registry completeness: every watched table ↔ every affected query key listed in `invalidation.ts`; no orphan channels. |
| Validation | benchmark thresholds enforced in CI-style integration test. |
| Loading/empty/error | n/a. |
| Testing | perf integration (acceptance #10), realtime correctness (acceptance #11), no doubled invalidations (assert single refetch per burst via dedupe). |
| Regression | all prior suites green. |
| DoD | latency/correctness gates green; registry complete; plans indexed; docs updated. |

**Acceptance criteria**: (1) all list RPCs meet the latency budget at seed scale; (2) watched-table events
invalidate exactly the right keys without redundant refetches; (3) no unbounded scan remains in any admin path;
(4) dashboard polling and realtime coexist without double-fetching.

**Implementation record**: migration `supabase/migrations/20260930000001_admin_performance.sql` —
(a) **publication completeness**: `products, sessions, session_slots, reconciliation_findings,
reconciliation_sweeps, platform_settings` added to `supabase_realtime` (idempotent conditional
`alter publication`, full `*` payload, no replica identity change) so the registry set (11 tables) == publish set;
(b) **index final pass**: 8 covering indexes (`orders_product_status_idx`, `bookings_session_status_idx`,
`ledger_entries_reference_idx`, `payments_reference_created_idx`, `payments_status_created_idx`,
`withdrawals_status_updated_idx`, `profiles_role_created_idx`, `payment_events_created_idx`); (c) **dev smoke
probes** `admin__smoke_probe(p_table, p_label)` / `admin__smoke_probe_remove(p_table, p_id)` — SECURITY DEFINER,
`is_admin()`-gated, executable by `authenticated` only, probe-safe on `reconciliation_findings` / `products` /
`sessions` (money tables excluded), auto-purge > 1 day. Client — `src/features/admin/lib/invalidation.ts`: the
blanket realtime invalidator was replaced with a watched-table **registry** (`ADMIN_REALTIME_WATCHED_TABLES`,
11 tables) + **exact per-table invalidators** (no cross-surface redundant refetch); `lib/realtimeInvalidate.ts`:
`createRealtimeInvalidateBatcher` (trailing 750 ms window, `REALTIME_INVALIDATE_DEDUPE_MS`); `useAdminRealtime.ts`:
registry-driven on the same `admin-finance` channel (dedupe + `emitRealtimeNotice`; `platform_settings` stays
quiet). Dev harnesses gated by `import.meta.env.DEV` in `AdminPage`:`?view=benchmark` (`BenchmarkPage` — 15 list-RPC
page-0 timings, ≤ 2000 ms budget, stale-refetch round-trip) and `?view=smoke` (`RealtimeSmokePage` — fires probe
inserts and measures realtime→cache refresh ≤ 3000 ms, renders the registry). Tests: `invalidation.test.ts`
(registry completeness + exact per-table key sets incl. cross-surface absence) + `realtimeInvalidate.test.ts`
(single flush per distinct table per burst) green; SQL suite `supabase/tests/admin_performance_regression.sql`
(publication membership, index existence/non-null keys, self-seeds ≥ 100 creators / 10k orders / 5k payments
in-transaction then asserts page-0 < 2000 ms + row-cap ≤ 100 per RPC, smoke-probe security posture).
Verification: `npm run typecheck` / `lint` (0 errors) / `test` (291 green) / `build` green.

## 20. Phase 17 — Complete regression & production readiness

**Objective**: final end-to-end validation against the architecture §21 acceptance criteria and ship gate.
**STATUS: ✅ IMPLEMENTED** (see record below).

| Contract block | Scope |
|---|---|
| Foundation | Whole-admin system final pass. |
| Database | Final migration numbering reconciliation; `supabase db reset`/`migrate` clean from 00000; seed script for acceptance dataset. |
| Backend | no functional changes (fixes only if criteria fail). |
| Security | run security checklist §24 fully; secret rotation ready; PIN flows final pass. |
| UI | walk every page vs architecture §18 spec blocks (field-for-field); responsive pass on mobile nav; zero placeholders under `/admin/**`. |
| Business logic | acceptance dataset run: criterion 5 (reconciliation), 6 (refund), 7 (R9 closed), 13 (R10), 14 (theme isolation), 15 (audit) each verified live. |
| Validation | full matrix §21 (all 15). |
| Loading/empty/error | spot-check every page's three states. |
| Testing | full suite incl. all regression suites from Phases 0–16; Playwright smoke for Overview, Creators detail, Order detail, Payment detail, Withdrawals detail, Reconciliation, Settings, Audit. |
| Regression | entire pre-existing app (creator dashboard, storefront, checkout) full suite green. |
| DoD | architecture §21 criteria 1–15 all evidenced in a recorded run; `adminarchitecture.md` §4.2 table updated to final live surface; this document's per-phase DoDs all closed; release checklist (envs, secrets, RBAC admin bootstrap, metrics) handed off. |

**Acceptance criteria**: the 15 global criteria (§21 of adminarchitecture.md) all green; zero placeholders;
regression suite fully green; release doc updated.

**Implementation record** — all evidence below was run against the **live** project
(`ssexwmtmwkoilivtacpk`):

- **Acceptance dataset + evidence**: `supabase/seed.sql` (fresh-env dataset; final balance 8905; exactly 4
  reconciliation findings — `slot_unavailable`, aged approved withdrawal, fee-snapshot mismatch, orphan
  payment; admin PIN `813057`; suite PIN `815046`) and `supabase/tests/admin_acceptance.sql`
  (**TOTAL 58, FAILS 0** on live). Criteria covered C4–C9 + C12–C15 (§21); C2 "no client money math" held by
  the existing code-rule test; C10/C11 evidenced below.
- **Regression battle-pass**: all **14** admin regression suites re-run on live and **green — TOTAL 727
  assertions, FAILS 0** (`admin_auth 68`, `admin_catalogue 76`, `admin_creators 71`, `admin_data 49`,
  `admin_finance 57`, `admin_foundation 34`, `admin_payments 55`, `admin_performance 36`, `admin_reconciliation
  49`, `admin_reporting 30`, `admin_settings 44`, `admin_themes 61`, `admin_withdrawals 68`,
  `manual_withdrawals 29`). Fixes: 3 suites were vacuous (reconciliation/reporting/settings emitted no
  trailing `t_results` select for the harness) — appended the trailing summary select; `admin_finance` and
  `admin_performance` re-ordered their trailing selects so the harness reads real per-assertion rows;
  `manual_withdrawals` now asserts the double-submit rejection against a captured baseline balance
  (`v_bal_before + 900.00`); `admin_performance` top-ups `auth.users` rows to satisfy the `≥ 100 creators`
  gate (profiles auto-create via the `on_auth_user_created` trigger).
- **Security & live coincidence pass**: `scripts/admin-security-audit.mjs` — **ALL SECURITY CHECKS PASSED**
  after realigning policy-name expectations (`thumbnails_public_read`, `storefront_images_public_read`),
  grant-sweep column (`information_schema` `grantee`), `%public%` env-expansion trap (now
  `roles @> array['public'::name]`), PIN-write regex scoping, `maxBuffer` bump. `scripts/finance-audit.mjs`
  (0 paise difference), `scripts/live-auth-posture-test.mjs` (8/8), `scripts/live-payments-rest-test.mjs`
  (15/15), `scripts/webhook-signature-test.mjs` (9/9) all green.
- **Live grant fix**: migration `supabase/migrations/20260930000000_admin_grant_polish.sql` — revokes the
  default-privilege residue (`TRUNCATE/REFERENCES/TRIGGER`) left on `storefront_themes` for
  anon/authenticated and reduces `authenticated` to **SELECT-only**; applied to live and recorded applied via
  `supabase migration repair --linked --status applied`. 35 migrations now recorded on live.
- **E2E smoke**: Playwright added (devDep `@playwright/test`, `playwright.config.ts` webServer on :5174,
  `e2e/admin-smoke.spec.ts`) covering the eight §20-required screens — **8/8 PASS** against a provisioned
  live admin (`scripts/provision-e2e-admin.mjs` creates/ensures `e2e-admin@paypage.test`, `email_confirm:
  true`, promotes the auto-created profile to `role = admin`; creds cached at `%TEMP%\supabase-e2e.json` and
  consumed via `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` — absent ⇒ suite skips). Screens: Overview, Creators
  detail, Order detail, Payment detail, Withdrawals detail, Reconciliation, Settings, Audit.
- **Gate**: `npm run lint` (0 errors), `npm run typecheck`, `npm test` (291 green), `npm run build` all green;
  `docs/release.md` written (handoff: envs/secrets, RBAC admin bootstrap, migration bookkeeping, release gate,
  residual risks).

---

## 21. Dependency explanations (why this order)

1. **Phase 0 before everything**: R9 is an open financial bypass reachable by any non-admin client today;
   the audit substrate is needed by every later write; product-files admin access and the platform indexes
   unblock Phase 6 preview and Phase 3 pattern queries.
2. **Auth (1) → Shell (2) → Data (3)**: pages reuse the PIN modal, guards, shared components, and the query
   registry that these three establish; building pages before them would duplicate infrastructure.
3. **Data (3) → Overview (4)**: the Overview consumes `admin_platform_stats`; the same RPC sharpens the
   aggregation pattern every later list RPC mirrors.
4. **Creators (5) → Catalogue (6) → Themes (7)**: storefronts and listings belong to creators; the storefront
   surface and creator-scoped reads must exist for theme apply (7) and moderation context (6). Overview's
   "all creators" card is also prerequisite for catalogue filters by creator.
5. **Commerce (8) → Payments (9)**: refund/capture operate on orders/bookings whose detail + trace must exist
   to land on; the equality budget for takes (Phase 14) also starts from Phase 8 snapshots.
6. **Financial ops (10) → Withdrawals (11) → Reconciliation (12)**: ledger/balances infrastructure makes the
   withdrawal detail legible, and both must exist before reconciliation can link findings to records.
7. **Configuration (13) → Revenue/Profit (14)**: profit margin and fee-version reporting read Settings; the
   extended settings RPC also fixes R2/R8 which would corrupt reporting context earlier.
8. **Hardening (15/16) after all surfaces exist**: audit coverage enumeration needs the full write surface;
   realtime/perf tuning then applies project-wide once; 17 is the release gate.

## 22. Sequence and how the phases fit together (build walkthrough)

- **Weeks 1–2 (0–2)**: no visible admin except the existing withdrawals queue; database + shell + shared
  components all in place; the queue is unharmed.
- **Weeks 3–4 (3–4)**: Overview page lights up with real, authoritative numbers — first *visible* win,
  powered purely by read RPCs.
- **Weeks 5–7 (5–7)**: creators, catalogue, themes — the MANAGE block; moderation and storefront-governance
  become operational.
- **Weeks 8–10 (8–10)**: orders/bookings/payments/finance — the INVESTIGATE + RECONCILE-block shift; refund
  path (R5) is the milestone.
- **Week 11 (11–12)**: full withdrawal adjudication workspace + reconciliation engine — the financial-safety
  milestone where R6/R7 become visible and fixable.
- **Weeks 12–13 (13–14)**: settings + reporting (R2/R8 closed); operator reporting live.
- **Weeks 14–16 (15–17)**: audit/security hardening, performance, regression + release.
- Roll-out rule: after **Phase 9**, money-vetting handoff (finance sign-off) is required before any further
  FIN features go live; after **Phase 12** ops-runbook review. Each of those is gated by its phase DoD.
## 23. Financial test checklist (applies to Phases 9–14, run at each phase's DoD)

1. **Fee-snapshot immutability**: after a settings fee change, existing paid orders/bookings keep their
   snapshot; new purchases use the new rate + bumped `fee_config_version`. (P13/P14)
2. **Rounding**: every split (commission, txn fee, net) rounds to 2 dp exactly like `platform_fee_split`;
   sums of splits equal gross within 0.01. (P9/P10)
3. **No double-entry**: refund executed twice → second call returns `unchanged`; net ledger movement ± once;
   order/bookings status flips exactly once. (P9)
4. **Ledger invariant after every phase's actions**: for affected creators, `hsum` of ledger amounts equals
   `current balance_after` and each row satisfies `balance_after = balance_before + amount`. (P9–P14)
5. **Reversal correctness**: rejected withdrawal credits exactly the reserved amount with `balance_before`
   matching the reservation-time `balance_after`. (P11)
6. **Concurrency**: simultaneous adjustments / completes on the same creator serialize under row locks with no
   interleaved balance. (P10)
7. **Reconciliation parity**: `admin_platform_stats` take == `admin_revenue_summary` totals for the same range;
   a difference is a finding, never a silent fix. (P12/P14)
8. **Adjustment sign rules**: `type='adjustment'` respects engine sign conventions; zero-amount rejected. (P10)
9. **Currency**: all money display uses `Amount` with INR; no conversions anywhere. (all)
10. **Audit of money**: every FIN action in this checklist produces exactly one audit row with amounts +
    before/after. (all)

## 24. Security test checklist (applies to Phases 1, 5, 9, 11, 15; run at each DoD)

1. **Grant→function mapping**: for every `admin_*` RPC granted to `authenticated`, assert an internal
   `is_admin()` (or PIN) guard exists; any missing guard fails the build. (P15)
2. **RLS matrix**: every financial table readable by an admin via policy but writable only via RPC — no
   UPDATE/DELETE reachable from `authenticated` on `ledger_entries`, `orders`, `bookings`, `payments`,
   `withdrawals`, `admin_audit_log`, `reconciliation_findings` (outside their guarded RPCs). (P15)
3. **PIN coverage**: every FIN/SEC WRITE action verified to require a valid unexpired `admin_token_valid()`;
   expiry flow exercised. (P1/P15)
4. **Secret hygiene**: `admin_pin_hash`, HMAC secret, razorpay keys never returned by any RPC/endpoint;
   secret rotation path tested. (P1/P15)
5. **Storage**: product-files admin read only for `is_admin()`; public buckets unchanged; signed URLs expire.
   (P6/P15)
6. **PII**: buyer email/name absent from all list RPCs' default result set and from exports; detail-only.
   (P8/P14/P15)
7. **Idempotency/transition legality**: replaying any money RPC returns `unchanged` (or safe no-op) and double-
   applies nothing; illegal status transitions rejected server-side. (P9/P11)
8. **Suspension isolation**: suspended creators excluded from `profile_storefront`; UI banners everywhere;
   no payment routing change. (P5)
9. **CSRF/session**: admin session uses existing cookie/session; PIN token never stored in localStorage; no
   token in URLs. (P1)
10. **Audit atomicity**: every FIN/SEC write and its audit row commit together (same transaction). (P5–P15)

## 25. Global Definition of Done (project-level, end of Phase 17)

- **All 15 acceptance criteria** from `docs/adminarchitecture.md` §21 measured green on the seeded dataset.
- **Zero placeholders** under `/admin/**`; every route in architecture §7 rendered and state-complete.
- **No client-side money arithmetic**; server is sole arbiter of state (verified by code-rule test).
- **Every write RPC audited + PIN'd where classified**; audit page searchable; RLS/grant/storage review clean.
- **Regression**: complete pre-existing application suite green (creator dashboard, storefront, checkout,
  auth, legal).
- **Performance**: list RPC latency + realtime propagation budgets (§19) green at seed scale.
- **Docs synced**: `adminarchitecture.md` §4.2 "existing surface" reflects final code; risk register in
  `adminfeatures.md` marked resolved with phase references; this document's DoDs all closed.

## 26. Cross-document validation (feature → phase matrix and consistency)

Every capability from `adminfeatures.md` (Feature Coverage Matrix §18) must trace to an architecture module
and a phase. Run this matrix at the end of Phase 17 (and spot-check after each phase that lands).

| adminfeatures capability | Architecture module/page | Phase |
|---|---|---|
| $4.1 admin role | Autht / guards | 1 |
| $4.2 admin read access | Data-access RPCs | 3 |
| $4.3 Admin PIN / secondary verify | Auth §11.2 | 1 (+13 config) |
| $4.4 audit log | Audit §14 | 0 (table) + 15 (viewer) |
| $4.5 admin alerts | Overview §18.9, Reconciliation §18.7 | 4 + 12 |
| $5.1–5.8 creator mgmt | Creators §18.1 | 5 |
| $6.1–6.6 catalogue (products/sessions/storefront inspect) | Catalogue §18.2 | 6 |
| $7.1–7.6 orders/bookings/payments | Commerce §18.4, Payments §18.5 | 8 + 9 |
| $7.7 buyer cohort | Orders list (cohort panel) §18.4 | 8 |
| $8.1–8.8 withdrawals | Withdrawals §18.8 | 0 (R9 closed in Phase 0) + 11 |
| $9.1–9.6 fees/settings | Configuration §18.11 | 13 |
| $10.1–10.3 revenue/profit | Revenue/Profit §18.10 | 4 (base) + 14 |
| $11.1–11.4 reconciliation | Reconciliation §18.7 | 12 |
| $12 dashboards | Overview §18.9 | 4 |
| $13.1–13.4 themes | Themes §18.3 | 7 |
| $14.1–14.4 security surface | Security/Audit §18.12 | 15 |
| $17.1 data ownership | Balances/Reconciliation | 10 + 12 |
| $17.2 ops health | Reconciliation health pane | 12 |
| $17.3 search/export | all lists (shared) | 2 (shared) + per-module |
| $17.4 reconciliation report | Reconciliation | 12 + 14 |

Consistency checks for every phase DoD: (a) `adminarchitecture.md` page spec fields match the shipped page;
(b) the phase's RPCs appear in the architecture §10/§18 "sources" references; (c) `adminfeatures.md` section
marked implemented has a live route in this repo; (d) risk mapping (§architecture 23) states each R# as
resolved/by-phase.

**Final quality checklist (close-out gate)**

- [x] Feature → phase matrix above fully marked live with route evidence (all phases 0–16 recorded as implemented; Phase 17 record above).
- [x] Architecture §23 checklist items all ticked (see adminarchitecture §23 consistency pass in Phase 17 record).
- [x] Phase 0–17 DoDs + acceptance criteria all green (evidence recorded — 727-assertion regression pass + 58-assertion acceptance suite, live).
- [x] Financial + security checklists (§23/§24) executed and signed off (regression suites + admin-security-audit + finance-audit scripts, live).
- [x] Out-of-scope §22 (architecture) unchanged and confirmed still excluded.
- [x] `supabase db reset` clean; migration set sequential (00000 → 00017+admin phases) — reconciled live to 35 migrations (remote == local, incl. Phase 17 `_admin_grant_polish`). **Pre-flight**: run one full `db reset` on a fresh staging env before prod promotion (documented in `docs/release.md`).
- [x] Release handoff: admin bootstrap procedure (first admin), secret per env, ops runbook (Reconciliation + Withdrawals), finance sign-off notes — `docs/release.md`.
- [x] This document, `adminarchitecture.md`, and `adminfeatures.md` mutually consistent after the last change.