# PayPage — Admin Feature Inventory (authoritative)

Analysis of the entire PayPage codebase (16 Supabase migrations, 8 edge functions,
the React/TanStack frontend) as the source of truth for what exists, what is
partial, and what must be built for a complete Admin platform.

- Scope: every **admin** capability (creator, transaction, payment, financial,
  withdrawal, fee, profit, reconciliation, theme, security) plus the operational
  gaps that must be closed for safe platform operation.
- This is an inventory and requirements document — **no implementation yet**.

---

## 1. Platform reference model (things the Admin layer operates on)

Everything below is derived from the migrations and edge functions; the Admin UI
must protect these invariants, never violate them.

| Entity | Purpose | Key columns / notes | Write path |
|---|---|---|---|
| `profiles` | Creator/admin accounts. **There is no customer role.** | `role` ('creator'\|'admin'), `is_suspended`, `storefront_visible`, `phone`, `terms_accepted_at`, `payout_details` jsonb (bank), `social_links` | RLS (`profiles_own_update` allows admin/self; role can only be changed by admin) |
| `products` | Digital products | `status` ('draft','published','archived'), `price`, `file_path` (private storage), `is_featured`/`is_bestseller` | Owner + admin RLS (`*_admin_all`) |
| `sessions` / `session_slots` | 1:1 sessions + booked slots | `status` ('active','inactive','archived'); slot `status` ('available','reserved','booked','cancelled') — **slot is the concurrency guard** | Owner + admin RLS |
| `orders` | Digital-product purchases | `status` ('pending','paid','failed','refunded'); fee snapshot (`commission_*`, `transaction_fee_*`, `creator_net_amount`, `fee_config_version`) | Insert = edge function only (admin-only insert RLS); never free edits |
| `bookings` | Session purchases | `status` ('pending','confirmed','completed','cancelled','failed'); fee snapshot; slot link | Insert = edge function only; lifecycle via RPCs |
| `payments` | Razorpay checkout rows | `status` ('created','pending','authorized','captured','failed','refunded'); unique `idempotency_key`, `razorpay_order_id`, `razorpay_payment_id` | Edge functions + RPCs only |
| `ledger_entries` | **Financial source of truth.** Immutable, append-only. | `type` ('sale','withdrawal','withdrawal_reversal','adjustment'); sign CHECK per type; per-row `balance_after = balance_before + amount` CHECK; one `sale` per order/booking (unique partial index) | RPCs only (`confirm_payment_capture`, `create_withdrawal_reservation`, `review_withdrawal` reject, `refund_payment`) |
| `withdrawals` | Creator payout requests | Manual lifecycle `pending → approved → completed`, `pending → rejected`; bank snapshot at request time; `reviewed_by`/`reviewed_at`; `reference_id` (UTR) mandatory to complete | RPC-only writes (direct insert revoked) |
| `platform_settings` | Single-row fee config | `commission_rate` (8), `transaction_fee_rate` (3), `minimum_withdrawal_amount` (100), `currency` ('INR'), `version` (monotonic), `updated_by`/`updated_at` | Admin RLS + trigger bumps version on fee change |
| `creator_storefront` | Per-creator published config | `config` jsonb (theme + components), `is_published`, `published_at` | Owner + admin RLS; validated by `save-storefront` edge function |
| `testimonials` / `faq_items` | Storefront display content | `is_published`, `position`, admin `_admin_all` RLS | Owner + admin |
| `product_access` | Buyer delivery rows | created at capture; parties read | RPC (`confirm_payment_capture`) |
| `payment_events` | Webhook idempotency ledger | unique `id`, service-role only | Webhook only |
| Storage buckets | `avatars`, `product-thumbnails`, `storefront-images` (public); `product-files` (private, signed URLs only) | owner-folder policies + admin via policies | Edge function generates signed URLs for buyers |

### Guard rails the Admin layer MUST preserve
- Balances are **never stored** — always `SUM(ledger_entries.amount)` (per creator).
- `platform_fee_split()` is the **single** fee math function; snapshots land on the
  order/booking row, so a later fee change **never rewrites history**.
- There is **no payout automation**: Razorpay is checkout-only. Withdrawals are
  manual admin lifecycle; `payout.*` webhooks are acknowledged and ignored.
- Admin writes must also respect the append-only ledger rule — corrections are
  `adjustment` entries, never edits.

---

## 2. What the Admin surface is today

Routes (`src/app/AppRoutes.tsx`, guarded by `RequireAdmin` → `/403`):

| Route | Current state |
|---|---|
| `/admin` (view=overview) | `Placeholder` — nothing |
| `/admin?view=withdrawals` | **Live** — full withdrawal review UI |
| `/admin?view=creators/products/sessions/orders/bookings/payments/settings` | fall into the overview `Placeholder` |
| `/admin/creators/:id`, `/admin/orders/:id`, `/admin/bookings/:id`, `/admin/withdrawals/:id` | `Placeholder` detail routes |

What already works (built for creators, reusable by admin because the RPCs
**authorize admins explicitly**): `creator_balance_summary`, `creator_transactions`,
`creator_orders`, `creator_bookings`, `complete_booking` all accept admin callers
(`or public.is_admin()`). Admin fetch helpers already exist in `src/lib/api.ts`
(`fetchAllCreators`, `fetchCreatorAdmin`, `fetchAllProducts`, `fetchAllSessions`,
`fetchAllOrders`, `fetchAllBookings`, `fetchAllPayments`, `fetchAllWithdrawals`,
`fetchCreatorFinancials`) but are **unused** (no pages).

Verified end-to-end (this audit):
- **Every core table has an admin RLS policy** (`*_admin_all` on products,
  sessions, session_slots, orders, bookings, payments, ledger_entries, withdrawals,
  profiles, creator_storefront, testimonials, faq_items, product_access). Admin
  has full table read/write at the database layer for the whole platform.
- **Withdrawal management is the only live admin surface**: `admin_withdrawals`
  (paginated RPC, `PAGE_SIZE = 20`), `review_withdrawal`, `complete_withdrawal`,
  all `SECURITY DEFINER` and guarded by `public.is_admin()` internally, granted to
  `authenticated` (the role checks happen inside the function).
- **Realtime**: publication covers **all 11 watched admin tables** — `orders`, `bookings`, `payments`,
  `ledger_entries`, `withdrawals` (migration 0001) + `products`, `sessions`, `session_slots`,
  `reconciliation_findings`, `reconciliation_sweeps`, `platform_settings` (migration
  `20260930000001_admin_performance.sql`); `useAdminRealtime` subscribes to channel `admin-finance`
  (registry-driven over 11 tables) and invalidates the exact affected admin query keys via a 750 ms dedupe
  batcher.
- **Known limitation (verified)**: `useAdminWithdrawalStats` computes
  pending/approved counts by fetching up to **500 rows per status** — beyond 500
  the stats and totals are approximate/truncated. Fix by adding a COUNT RPC.

---

## 3. Legend

- **Status**
  - ✅ **EXISTS** — fully live end-to-end (schema + RPC + UI).
  - 🟡 **PARTIAL** — exists in one or two layers only (e.g. schema+RPC without
    admin UI, or UI helper without a page).
  - ⛔ **MISSING** — not present anywhere; must be built.
- **Class**: Core · Required-Infrastructure (RI) · Financial · Security ·
  Operational (Ops) · Configuration (Config) · Optional.
- **Financial impact**: Money / None (display-only) / Direct (moves money) /
  Derived (reports on money).
- **Security sensitivity**: High (money or PII) / Medium (private data) / Low.

---

## 4. Admin foundation & access control

### 4.1 Admin role & route gating — `Core` · ✅ EXISTS
- **Purpose:** Only accounts with `profiles.role = 'admin'` may enter `/admin`.
- **Depends on:** `public.is_admin()` (security-definer), `RequireAdmin` guard.
- **Entities:** `profiles`.
- **Financial impact:** None (gate). **Security:** Medium.
- **Build:** Done. Supabase-managed login; `ProfileMenu` shows "Admin" link when
  `isAdmin`. Admin role itself is only assignable via SQL (`profiles_own_update`
  allows an admin to set role, but there is no UI/RPC).

### 4.2 Admin non-financial access to creator views — `Core` · ✅ EXISTS
- **Purpose:** Admin can see any creator's orders, bookings, payments, ledger,
  balance, transactions because every read RPC and RLS policy branches on
  `is_admin()` (`*_admin_all` policies + phase-7 RPCs).
- **Entities:** `orders`, `bookings`, `payments`, `ledger_entries`, `withdrawals`,
  `profiles`, `creator_storefront`, `testimonials`, `faq_items`, `product_access`.
- **Financial impact:** None (read). **Security:** Medium.
- **Build:** Done at the data layer; needs **UI**.

### 4.3 Admin second-factor / re-auth gate for money actions — `Security` · ✅ IMPLEMENTED
- **Purpose:** Before approve/reject/complete-withdrawal, fee changes, refunds and
  manual adjustments, require a fresh password/re-auth or an admin-only PIN.
- **Depends on:** RPCs `admin_set_pin` / `admin_verify_access` / `admin_check_pin_expiry` /
  `admin_token_valid` / `admin_rotate_token_secret` and the `admin_pin_history` + `app_settings`
  sealed-secret store — **all implemented** in migration `20260921000001_admin_auth.sql`
  (Phase 1, verified live). `admin_verify_access` is rate-limited (5 failures/rolling min),
  audit-emits, and issues a stateless signed token; the later-fin RPCs call `admin_token_valid()`
  before money/security writes.
- **Entities:** `admin_audit_log` (see 11.1) records verification + PIN changes.
- **Financial impact:** Direct (guards money movement). **Security:** High.
- **Build:** Done — UI per money-action surface lands with its own Phase (9+: queue/detail,
  11: payments/refund, 12: adjustments/fees).
- **Live-found fixes:** base64url newline stripping (token sign/verify), `admin_pin_history.seq`
  identity ordering for the 3-deep no-reuse window — both in the migration + synced to remote.
- **Deviation:** argon2id unavailable on this PG17/pgcrypto 1.3 build → bcrypt cost 12.
- **Session lifecycle (one PIN per login):** verification is a server-side grant row
  (`admin_pin_grants`, 12h window, see architecture 11.2), not a 10-minute client token. The PIN dialog
  appears once per login session — on the first protected action — and refresh, navigation, extra tabs,
  and all later actions reuse it silently. It ends on logout (revoked before sign-out), expiry, secret
  rotation, manual lock, or account switch. Action confirmations (typed confirms, approve dialogs) are
  unchanged and separate from PIN verification.

### 4.4 Admin audit trail — `Security` · ⛔ MISSING
- **Purpose:** Permanent, tamper-resistant log of: fee-config changes (who/when/
  new values + resulting `version`), creator suspension, withdrawals reviewed/
  completed/rejected, manual ledger adjustments, refunds, storefront theme
  publish/archive. Today only `withdrawals.reviewed_by/reviewed_at` and
  `platform_settings.updated_by` exist — no history, no table.
- **Entities:** new `admin_audit_log(id, actor_id, action, entity_type, entity_id,
  before jsonb, after jsonb, created_at)` written by RPC/trigger (service-role /
  security-definer).
- **Financial impact:** None (record). **Security:** High.
- **Build:** New — must be built (see risk R4).

### 4.5 Admin notification / alert feed — `Ops` · ⛔ MISSING
- **Purpose:** Surface payment-capture failures, webhook claim failures, stale
  checkout sweeps, reconciliation discrepancies and withdrawal edge cases.
  Currently no alert store; `useAdminRealtime` only revokes query caches and shows
  a generic `RealtimeNotice`.
- **Depends on:** audit log + reconciliation RPCs (8.x, 11.x).
- **Entities:** new `admin_alerts` or derived views.
- **Financial impact:** None. **Security:** Medium.
- **Build:** New — recommended as part of dashboards phase.

---

## 5. Creator management

### 5.1 Creator directory (list / search) — `Core` · 🟡 PARTIAL
- **Purpose:** Browse all creators; search by name/username/email.
- **Depends on:** `fetchAllCreators(search)` exists in `api.ts`; admin RLS read.
- **Entities:** `profiles`.
- **Financial impact:** None. **Security:** Medium (PII).
- **Build:** Missing only the page + wiring under `/admin?view=creators`.

### 5.2 Creator detail profile — `Core` · ⛔ MISSING (route placeholder)
- **Purpose:** A `/admin/creators/:id` page: identity, usernames, contact
  (`phone`, `email`), status (`is_suspended`, `storefront_visible`, `role`),
  `terms_accepted_at`, signup date, and quick links to their products, sessions,
  orders, bookings, balance and withdrawal history.
- **Entities:** `profiles` (+ joined views below).
- **Financial impact:** None. **Security:** High (PII + payout details).
- **Build:** New page; data needs only existing reads + `fetchCreatorFinancials`.

### 5.3 Suspension / activation — `Security` · 🟡 PARTIAL
- **Purpose:** Suspend/restore a creator.
- **Depends on:** `profiles.is_suspended` — already enforced everywhere:
  public storefront RLS (`is_creator_public`), `create-checkout-intent` (403),
  `save-storefront` (403), `canPublish`/`canWithdraw` (UI). Admin can already flip
  it in SQL via `profiles_own_update` (admin branch).
- **Entities:** `profiles`.
- **Financial impact:** Direct (halts new revenue/withdrawals). **Security:** High.
- **Build:** New admin RPC `admin_set_creator_status` (validated, auditable) + UI.
  Should also decide and document behavior on **open withdrawals** under a suspended
  creator (recommend: block new ones; show existing for review).

### 5.4 Creator financials summary (admin) — `Financial` · 🟡 PARTIAL
- **Purpose:** Available / pending / lifetime earnings + ledger `invariant_ok` for
  a chosen creator.
- **Depends on:** `creator_balance_summary(creator)` (grants admin) exists.
- **Entities:** `ledger_entries`, `orders`, `bookings`, `platform_settings`.
- **Financial impact:** Derived. **Security:** High.
- **Build:** UI only — reuse the RPC; surface `pending` explanation and invariant flag.

### 5.5 Creator transactions / ledger (admin) — `Financial` · 🟡 PARTIAL
- **Purpose:** Full append-only history with per-sale gross/commission/fee/net
  snapshot, withdrawal rows + status, manual reference.
- **Depends on:** `creator_transactions(creator, limit, offset)` (grants admin) exists.
- **Entities:** `ledger_entries` + joins (`orders`, `bookings`, `products`,
  `sessions`, `withdrawals`).
- **Financial impact:** Derived. **Security:** High.
- **Build:** UI only; add pagination (total_count already returned).

### 5.6 Creator orders & bookings explorer (admin) — `Core` · 🟡 PARTIAL
- **Purpose:** All orders/bookings where the creator is seller **or** buyer,
  enriched with item title, counterparty username, fee snapshot, status.
- **Depends on:** `creator_orders` / `creator_bookings` (grants admin) exist.
- **Entities:** `orders`, `bookings`, `products`, `sessions`, `session_slots`,
  `profiles`.
- **Financial impact:** Derived. **Security:** Medium.
- **Build:** UI only.

### 5.7 Creator withdrawal & payout history (admin) — `Financial` · 🟡 PARTIAL
- **Purpose:** Per-creator list of requests with status, amount, bank snapshot,
  UTR reference, reviewer/timestamps.
- **Depends on:** `admin_withdrawals` grouped by creator; `creator_transactions`
  already carries `withdrawal_status`/`reference_id_manual`.
- **Entities:** `withdrawals`, `ledger_entries`.
- **Financial impact:** Derived. **Security:** High (bank details).
- **Build:** UI only (filter `admin_withdrawals` by creator_id).

### 5.8 Role administration (promote/revoke admin) — `Security` · 🟡 PARTIAL
- **Purpose:** Grant/revoke `profiles.role = 'admin'`.
- **Depends on:** `profiles_own_update` admin branch already allows it via SQL.
- **Entities:** `profiles`.
- **Financial impact:** None. **Security:** High.
- **Build:** Recommended as a **service-role RPC + confirm gate** rather than a
  bare UPDATE; no UI today.

---

## 6. Platform catalogue (products / sessions / storefront)

### 6.1 Admin product directory — `Core` · 🟡 PARTIAL
- **Purpose:** List/search all products by title; see creator, price, status,
  feature/bestseller tags, thumbnail.
- **Depends on:** `fetchAllProducts(search)` exists; `products_admin_all` RLS.
- **Entities:** `products`, `profiles`.
- **Financial impact:** None. **Security:** Low.
- **Build:** UI only.

### 6.2 Admin session directory — `Core` · 🟡 PARTIAL
- **Purpose:** List/search all sessions; see creator, price, duration, status, slots.
- **Depends on:** `fetchAllSessions(search)` exists; `sessions_admin_all` RLS.
- **Entities:** `sessions`, `session_slots`, `profiles`.
- **Financial impact:** None (slots bookable = revenue only via existing flow).
- **Security:** Low. **Build:** UI only.

### 6.3 Content moderation actions — `Ops` · 🟡 PARTIAL
- **Purpose:** Unpublish/archive problematic products or deactivate sessions.
- **Depends on:** `*_admin_all` update RLS already allows; force-published items
  disappear from public storefront because public read requires
  `published`/`active` + `is_creator_public`.
- **Entities:** `products`, `sessions`.
- **Financial impact:** Direct (halts a catalogue item's new sales).
- **Security:** Medium. **Build:** UI + audited RPCs (prefer RPC over bare UPDATE).

### 6.4 Product/session ownership & order totals — `Core` · ⛔ MISSING
- **Purpose:** Per row: total `paid` orders, active bookings, refund count;
  useful moderation context.
- **Entities:** `orders`, `bookings`.
- **Financial impact:** Derived. **Security:** Low.
- **Build:** New aggregated read (RPC) + UI.

### 6.5 Admin storefront inspection — `Core` · 🟡 PARTIAL
- **Purpose:** View a creator's published/draft `config` (theme + components),
  publish state and `published_at`; see their testimonials/FAQ publish state.
- **Depends on:** `creator_storefront_admin_all`, `testimonials_admin_all`,
  `faq_items_admin_all` — data access exists.
- **Entities:** `creator_storefront`, `testimonials`, `faq_items`.
- **Financial impact:** None. **Security:** Medium (may preview private drafts).
- **Build:** UI only.

### 6.6 Merch-tag administration — `Ops` · 🟡 PARTIAL (via 6.3)
- **Purpose:** Clear a `is_featured`/`is_bestseller` flag if misused.
- **Depends on:** `products_admin_all`/`sessions_admin_all`.
- **Build:** Covered by the moderation UI; no separate work needed.

**No CMS / content-management features beyond the above** — the product itself is
the storefront; nothing beyond catalogue moderation is required.

---

## 7. Transactions (orders / bookings / payments / refunds)

### 7.1 Admin orders list — `Core` · 🟡 PARTIAL
- **Purpose:** All orders, search by buyer email/name, filter by status; columns:
  item, buyer, seller, gross, fee snapshot, net, version, timestamps.
- **Depends on:** `fetchAllOrders(search)` exists; `orders_admin_all` RLS;
  enrichment fields come from `creator_orders`-style join (swap creator for target).
- **Entities:** `orders`, `products`, `profiles`, `payments`.
- **Financial impact:** Derived. **Security:** Medium (buyer PII).
- **Build:** New admin-list RPC (reuse the `creator_orders` join shape) + UI.

### 7.2 Admin bookings list — `Core` · 🟡 PARTIAL
- **Purpose:** All bookings, filter by status/scope; columns similar to orders
  plus slot time.
- **Depends on:** `fetchAllBookings()` exists (no search yet); `bookings_admin_all`.
- **Entities:** `bookings`, `sessions`, `session_slots`, `profiles`.
- **Build:** RPC + UI; add search (buyer email) for parity with orders.

### 7.3 Order / booking detail pages — `Core` · ⛔ MISSING (placeholders)
- **Purpose:** `/admin/orders/:id` and `/admin/bookings/:id` — full row, payment
  links (order id / payment id from Razorpay), fee breakdown, delivery/access
  record, ledger credit for the sale, timeline.
- **Entities:** `orders`/`bookings` + `payments`, `product_access`,
  `ledger_entries`, `profiles`.
- **Build:** New; data is joinable today.

### 7.4 Admin payments list — `Core` · 🟡 PARTIAL
- **Purpose:** Every `payments` row: gross, status (created → refunded), Razorpay
  order/payment ids, `verified_at`, linked order/booking, seller.
- **Depends on:** `fetchAllPayments()` exists; `payments_admin_all`.
- **Entities:** `payments`.
- **Build:** UI only; add status filters (esp. `captured` vs `failed` vs in-flight).

### 7.5 Payment status / verification detail — `Ops` · ⛔ MISSING
- **Purpose:** For an in-flight (`created`/`pending`/`authorized`) payment, show age,
  Razorpay order state, and whether `expire_stale_checkout` will sweep it.
- **Entities:** `payments`, `payment_events`.
- **Build:** New read + UI; use `payment_events` presence to explain webhook state.

### 7.6 Admin refund — `Financial` · ⛔ MISSING (data layer exists, no admin path)
- **Purpose:** Refund a captured payment when money must go back (e.g. mis-buy,
  missing file, seller dispute).
- **Data reality:** `refund_payment(razorpay_payment_id)` exists but is
  **service-role only**, used exclusively by the refund webhook.
- **Entities:** `payments`, `orders`/`bookings`, `ledger_entries` (writes a
  `adjustment` reversal), `session_slots` (frees slot).
- **Financial impact:** Direct (negative money movement). **Security:** High.
- **Build:** New `admin_refund_payment(p_payment_id)` RPC (admin-gated, audited,
  idempotent) + confirmation UI warning of net-of-fees reversal. See risk R5.

### 7.7 Buyer / customer data visibility — `Core` · 🟡 PARTIAL
- **Purpose:** There is **no customer account role** (migration 0000 comment: "There
  is no customer role"). Buyers purchase **anonymously** via guest checkout. The
  entire buyer universe therefore lives inside transaction rows: `orders`
  (`buyer_name`, `buyer_email`, optional linked `buyer_creator_id`), `bookings`
  (same), `product_access.buyer_email`, `payments` (converted counts only — the
  `payments` table stores **no** buyer identity).
- **Depends on:** `fetchAllOrders(search)` (searches `buyer_email`/`buyer_name`)
  exists; `orders_admin_all`/`bookings_admin_all`/`payments_admin_all` reads.
- **Entities:** `orders`, `bookings`, `product_access`, `payments`.
- **Financial impact:** Derived. **Security:** High (buyer PII).
- **Build:** Admin gets operational buyer visibility **from transaction data only** —
  a buyer list/cohort view derived from `orders`+`bookings` (email, name, first/last
  purchase, total spend, item count, dispute/refund count). Do **not** introduce a
  customer role or a users table; keep buyer PII behind admin RLS and never expose
  it on public surfaces (already guaranteed by RLS today).

---

## 8. Withdrawals & payouts

### 8.1 Withdrawal review queue — `Core` · ✅ EXISTS (live)
- **Purpose:** Approve/reject/complete; pending and approved stats; status tabs;
  pagination; realtime updates.
- **Depends on:** `admin_withdrawals`, `review_withdrawal`, `complete_withdrawal`,
  `useAdminRealtime`.
- **Entities:** `withdrawals`, `ledger_entries`.
- **Financial impact:** Direct. **Security:** High.
- **Build:** Done. UI is `WithdrawalsManagement` at `/admin?view=withdrawals`.
  Realtime channel `admin-finance` (withdrawals, ledger_entries, payments, orders,
  bookings) keeps the queue live. Stats are capped at 500 rows per status today
  (see §2) — a COUNT RPC is the fix.

### 8.2 Approve — `Core` · ✅ EXISTS
- **Purpose:** `pending → approved`. Funds are already debited at reservation
  (the `withdrawal` ledger entry); approval changes status + records `reviewed_*`.
- **Build:** RPC + UI done; idempotent (`unchanged` on re-run).

### 8.3 Reject with reason + reversal — `Core` · ✅ EXISTS
- **Purpose:** `pending → rejected` with mandatory reason; writes append-only
  `withdrawal_reversal` restoring exact amount; per-creator lock for balance
  consistency.
- **Build:** RPC + UI done. UI requires the reason before enabling Reject.

### 8.4 Mark completed with manual reference — `Core` · ✅ EXISTS
- **Purpose:** `approved → completed`; mandatory UTR/ref (4–64 chars); conflict on
  already-completed rows is reported, never overwritten; records `completed_at`,
  `reviewed_by/at`. Admin transfers money manually outside PayPage.
- **Build:** RPC + UI done.

### 8.5 Bank-detail snapshot per request — `Ops` · ✅ EXISTS
- **Purpose:** `account_holder_name/account_number/ifsc_code` snapshotted at
  request time by `create-withdrawal`; future Settings edits never rewrite history.
- **Build:** Done. UI shows the snapshot on review.

### 8.6 Withdrawal detail route — `Core` · 🟡 PARTIAL
- **Purpose:** `/admin/withdrawals/:id` route exists but the UI uses a modal.
- **Build:** Either keep the modal (fine) or render a real detail page with the
  creator's ledger context around it.

### 8.7 Payout automation — explicitly OUT OF SCOPE (design decision)
- **Purpose:** None. Razorpay is checkout-only; `payout.*` webhooks are
  acknowledged without effect. Manual lifecycle remains the model.
- **Build:** Do not reintroduce; the doc must record this so planners don't.

### 8.8 Withdrawal request-path hardening — `Security` · ✅ CLOSED (Phase 0)
- **Purpose:** Close a real bypass today. `create_withdrawal_reservation(uuid,
  numeric, text)` is granted to **`authenticated`** (migrations 0005 line 162 and
  00014 line 137) and is `SECURITY DEFINER` with only `p_creator_id = auth.uid() or
  is_admin()` authorization. A creator can therefore call it **directly via REST**
  and create a `pending` withdrawal that:
  - never goes through the `create-withdrawal` edge function, so **no email-confirmed
    check** and **no bank snapshot** is written (`account_holder_name`,
    `account_number`, `ifsc_code` stay NULL) — the admin then sees no payout details
    and cannot pay the request (money is already debited from the ledger).
  - still passes amount/minimum/balance validation and still writes the debit.
- **Entities:** `withdrawals`, `profiles.payout_details`, `create_withdrawal_reservation`.
- **Financial impact:** Direct (creator can mint unpayable withdrawal requests).
  **Security:** High.
- **Build:** Two options — (a) **revoke** `create_withdrawal_reservation` execute
  from `authenticated` (edge function `service_role` becomes the sole path), or
  (b) move the **payout-details snapshot + email check into the RPC** (read
  `profiles.payout_details` and stamp the snapshot columns inside the same
  transaction). Recommended: (a) now, (b) as defence-in-depth.
- **Status:** RESOLVED (Phase 0, migration `20260921000000_admin_foundation.sql`):
  EXECUTE on `create_withdrawal_reservation(uuid, numeric, text)` revoked from
  `authenticated`; `service_role` is the sole direct caller. The RPC's internal
  authorization was widened to accept a `service_role` caller (`auth.uid()` is
  NULL for the service key, so the edge-function path could not previously pass
  the check) — reverify payout-details validation + bank-snapshot write live in
  `create-withdrawal` on deploy. Option (b) remains defence-in-depth.

---

## 9. Dynamic fees / commission / platform settings

### 9.1 Dynamic commission rate — `Financial` · ✅ EXISTS (no UI)
- **Purpose:** `platform_settings.commission_rate` (default 8%).
- **How it works:** `platform_fee_split()` computes all splits server-side;
  snapshot goes onto order/booking rows (`commission_rate/amount` etc.) and the
  NET ledger credit. `bump_platform_settings_version` increments `version` on
  change; `fee_config_version` is stamped per transaction.
- **Historical rule delivered:** old transactions keep their snapshot — a later
  change **never recalculates history**.
- **Entities:** `platform_settings`, `orders`, `bookings`, `ledger_entries`.
- **Financial impact:** Direct (all future sales). **Security:** High.
- **Build:** Data layer ✅; **admin Settings UI missing** (9.4).

### 9.2 Dynamic transaction fee — `Financial` · ✅ EXISTS (no UI)
- **Purpose:** `transaction_fee_rate` (default 3%) — same engine, same snapshot
  mechanism as 9.1. **Build:** same answer.

### 9.3 Minimum withdrawal amount — `Financial` · ✅ EXISTS (no UI)
- **Purpose:** `minimum_withdrawal_amount` (default 100 INR), enforced in
  `create_withdrawal_reservation`; also `MIN_WITHDRAWAL = 100` client constant.
- **Build:** Data + RPC ✅; **admin UI missing** — note the client constant must be
  updated alongside (or sourced from settings) to avoid a UI/DB mismatch.

### 9.4 Admin fee/settings page — `Configuration` · ⛔ MISSING
- **Purpose:** `/admin?view=settings` — view/edit commission rate, transaction fee,
  minimum withdrawal, currency; show current `version` and `updated_by/at`.
- **Depends on:** `updatePlatformSettings()` exists in `api.ts`; admin RLS grants
  write; `platform_settings_read` (anon true) means public pages already read rates.
- **Financial impact:** Direct. **Security:** High.
- **Build:** UI + audit RPC; before-writing checks against making a transaction
  net-negative (see R2); record before/after in audit log. NOTE: `updated_by` is
  NOT set by `updatePlatformSettings` today — set it from `auth.uid()`.
  **Verified type gap:** the client model `PlatformSettings` in `src/lib/types.ts`
  omits `minimum_withdrawal_amount` and `version` (only `id`, `commission_rate`,
  `transaction_fee_rate`, `currency`, `updated_by`, `updated_at`); the settings UI
  must extend the type, and `updatePlatformSettings` must accept
  `minimum_withdrawal_amount` too (it is currently typed to commission/fee only).

### 9.5 Effective-date scheduling of fee changes — `Config` · ⛔ MISSING (design decision)
- **Purpose:** Schedule a fee change to take effect at a future date rather than
  instantly.
- **Reality:** The version-snapshot model is **immediate only**. Old transactions
  are protected, so scheduling is purely about *when new transactions pick up the
  rate*.
- **Build:** Optional. If built, do it as an `effective_at` column + read-side
  resolution in `platform_fee_split`, **not** a rate history table that RPCs
  re-parse. Keep the snapshot guarantee.
- **Recommendation:** ship immediate changes first; scheduling is Optional.

### 9.6 Currency handling — `Config` · 🟡 PARTIAL
- **Purpose:** `platform_settings.currency` default 'INR', single currency
  end-to-end (checkout hardcodes 'INR'; `creator_balance_summary` returns it).
- **Build:** No multi-currency anywhere; do not add currency features to the
  Admin — document as out of scope unless re-planned.

---

## 10. Profit & paypage revenue

### 10.1 Platform revenue summary — `Financial` · ✅ BUILT
- **Purpose:** Total PayPage revenue = Σ commission + Σ transaction fee on
  captured payments with snapshotted fees.
- **Entities:** `orders` / `bookings` via `payments` captured-side join
  (`admin_revenue_summary`, same authoritative definition as
  `admin_platform_stats` platform take).
- **Financial impact:** Derived. **Security:** High (authz + PIN'd export).
- **Built:** RPC `admin_revenue_summary(p_from, p_to, p_bucket,
  p_creator, p_product, p_session)` + `/admin?view=revenue` page (trend chart,
  top-N creator/product/session, fee-version breakdown, code CSV export).

### 10.2 Profit / net after costs — `Financial` · ✅ BUILT
- **Purpose:** Net profit attributable to PayPage = platform collected
  (commission + transaction fee) **− Razorpay gateway fee**.
- **Reality (cost side):** actual gateway fees are now captured from Razorpay
  payment data via `record_payment_gateway_fee` (set-if-null, service-role only)
  from the capture webhook, the verify-capture path, and the
  `backfill-razorpay-fees` edge function. Where no actual is recorded yet, the
  report estimates the cost at `platform_settings.razorpay_fee_rate` (default
  2.4% of gross) and labels the estimate.
- **Built:** RPC `admin_profit(p_from, p_to, p_bucket)` +
  `/admin?view=profit` page (collected-vs-profit chart, assumptions banner,
  actual/estimated split, PIN'd export). Profit is DERIVED/estimate-labeled and
  never wired to payouts (payments are separate merchant money).

### 10.3 Revenue trend / export — `Ops` · ✅ BUILT
- **Purpose:** Period bucketing (day/week/month) and CSV export for finance
  review.
- **Built:** Server-side buckets in both report RPCs (≤365-day window),
  period presets (7d/30d/90d/12m) + From/To, and PIN-gated CSV export of the
  current view (no buyer PII).

---

## 11. Reconciliation, invariants & financial health auditing

### 11.1 Platform-wide integrity check (per creator) — `Financial` · 🟡 PARTIAL
- **Purpose:** Detect broken balances/ledger rows.
- **Depends on:** per-creator `invariant_ok` in `creator_balance_summary`; ledger
  CHECK constraints (sign + balance invariant) already make corruption hard.
- **Entities:** `ledger_entries`.
- **Build:** New RPC looping all creators returning `ok/failed` + count of
  invariant breaks + dangling references — platform-level sweep (admin UI report).

### 11.2 Duplicate / double-Credit detection — `Financial` · 🟡 PARTIAL
- **Purpose:** Alert on anything that could double-count money.
- **Already enforced passively:** unique `payments.idempotency_key` /
  `razorpay_order_id` / `razorpay_payment_id`; `payment_events` dedupe; partial
  unique `ledger_sale_reference_unique` (one `sale` per order/booking);
  `confirm_payment_capture` treats unique violations as already-captured;
  suspending+expired-stale sweeps never touch captured rows.
- **Build:** The **detection UI** is missing (report of chained rows per order:
  payment → order → ledger → balance). New read RPC + admin check screen.

### 11.3 Order ↔ payment ↔ ledger ↔ balance trace — `Financial` · ⛔ MISSING
- **Purpose:** Given an order/booking, show its payment(s), the exact ledger
  `sale` entry, `balance_before/after`, and that SUM(ledger) == displayed
  balance — the admin "audit drill-down".
- **Entities:** `orders`, `bookings`, `payments`, `ledger_entries`.
- **Build:** New join RPC + UI (extends 7.3 detail pages).

### 11.4 Webhook / capture failure surveillance — `Ops` · ⛔ MISSING
- **Purpose:** Surface: payments stuck in `created`/`pending`/`authorized` past the
  30-min sweep, `payment_events` claims released after handler failure, orphan
  orders/bookings (payment row absent), `slot_unavailable` captures flagged for
  refund (money captured, no credit — currently only a jsonb flag in the RPC
  response; **no persistent marker on the payment or booking**).
- **Entities:** `payments`, `payment_events`, `orders`, `bookings`.
- **Financial impact:** Derived (feeds refund decisions). **Security:** High.
- **Build:** New RPC + admin screen. Consider a persistent
  `payments.requires_admin_action` column (or derive from
  `payments.status='captured'` with linked booking `failed`/no `sale` ledger row).

---

## 12. Dashboards

| Dashboard | Class | Status | Source |
|---|---|---|---|
| Admin overview (platform totals, open items) | Core | ⛔ | new RPC from orders/bookings/payments/ledger/withdrawals |
| Creator stats (count activated/suspended, sales) | Ops | ⛔ | `profiles` + `orders`/`bookings` |
| Payment health (captured vs failed vs in-flight) | Ops | ⛔ | `payments` |
| Transaction volumes | Ops | ⛔ | orders/bookings |
| Withdrawal queue (already live, see 8.1) | Financial | ✅ | `admin_withdrawals` |
| Revenue / profit (see 10.x) | Financial | ✅ | snapshotted fee columns + actual Razorpay fees |
| Financial-health (invariant sweep, see 11.1) | Financial | ⛔ | ledger |
| Per-creator detail dashboards | Core | 🟡 | `creator_balance_summary` + `creator_transactions` |

All are new except withdrawals. Each should reuse an admin RPC (never direct table
scans from the browser) and respect the same fork on `is_admin()`.

---

## 13. Prebuilt storefront themes

### 13.1 Theme datastore — `Core` · ✅ IMPLEMENTED (Phase 7)
- **Purpose:** Named, re-usable storefront look: a `StorefrontConfig`-shaped blob
  (theme tokens + optional component template). Admin creates/edits/duplicates
  publishes/unpublishes/archives; creators apply without rebuilding.
- **Entities:** `storefront_themes(id, name, description, thumbnail_url, theme_config jsonb,
  status ∈ (draft,published,archived), created_by, created_at, updated_at)` — see
  `migration 20260923000000_admin_themes`; RPCs `admin_themes`, `admin_save_theme`,
  `admin_duplicate_theme`, `admin_publish_theme`, `admin_set_theme_status` (PIN + audit).
- **Financial impact:** None. **Security:** Medium (admin-only write; creators read published
  only via `list_published_themes`).
- **Preserved:** the existing component model (`StorefrontConfig.components` + `theme` in
  `creator_storefront.config` — one architecture rule from migration 0008/0009).

### 13.2 Admin theme workspace — `Core` · ✅ IMPLEMENTED (Phase 7)
- **Purpose:** Create/edit a theme with **the real Storefront Builder** — reuse
  `ThemeWorkspacePage`/`ThemeWorkspaceView` around `EditorCanvas`/`InspectorPanel`/
  `StructurePanel`/`EditorToolbar`, rendering a **creator-preview** shell
  (`EXAMPLE_STOREFRONT`) so the author sees exactly what a creator applying the theme
  gets. No fake/embedded static editor.
- **Entities:** `storefront_themes`.
- **Build:** Shares the builder panels; client `Validate` mirrors `_admin_validate_theme_config`
  (`validateThemeConfig.ts`), which is also enforced server-side on every save.

### 13.3 Theme library & creator apply — `Core` · ✅ IMPLEMENTED (Phase 7)
- **Purpose:** `ThemeLibraryPage` (card grid + search/status + open/copy/duplicate/
  publish/archive) at `/admin?view=themes`; creator "Prebuilt themes" `ThemesModal` in the
  builder lists published themes and applies copy-on-apply: only whitelisted `theme` tokens
  + derived `accentColor` overwrite the creator's `config` (content/components/socials/
  backgroundUrl untouched), sets `creator_storefront.applied_theme_id`, and stays owner-only.
- **Entities:** `storefront_themes` read + `creator_storefront` write.
- **Build:** `themesApi`/`themesTypes`/`themesMeta`/`themesUrlState` + `useAdminThemes` hooks
  (PIN-gated); `invalidateThemeApply` refreshes the creator's own storefront + public cache.

### 13.4 Theme lifecycle & protection — `Ops` · ✅ IMPLEMENTED (Phase 7)
- **Purpose:** Duplicate a theme (new draft copy), archive (unlisted), audit every
  create/save/duplicate/publish/status change; soft-archive instead of hard delete; a
  published theme exposes its `used_by` count on every row.
- **Entities:** `storefront_themes.cs_status` via `themeAuditActionMeta` labels; usage from
  `used_by` derived column.
- **Build:** `admin_audit` writes `admin.theme.*` actions; archiving never mutates creator
  copies (copy-on-apply).

---

## 14. Security & confidential data handling

### 14.1 Payout / bank-data protection — `Security` · 🟡 PARTIAL
- **Purpose:** Bank details (`profiles.payout_details`, withdrawal snapshots) are
  sensitive; only owner + admin can read (RLS). Never shown on public views;
  `profile_storefront` exposes only safe columns.
- **Build:** ✅ at data layer. ⛔ An admin UI must (a) label these fields
  sensitive, (b) mask account numbers by default, (c) rely on the audit log.

### 14.2 Private file access (product-files) — `Security` · 🟡 PARTIAL
- **Purpose:** Product files are private; buyers get 5-minute signed URLs from
  `get-delivery`, which verifies ownership (payment id or party token) and admin
  as fallback.
- **Build:** Buyer delivery done. **Verified admin gap:** the `product-files`
  storage bucket has **owner-only** policies (insert/read/update/delete in
  migration 0001) and **no admin `storage.objects` policy**. Admin cannot list or
  preview another creator's product files through the storage API. Fix: add an
  `admin_all` policy on `storage.objects` for `product-files` (via
  `is_admin()`) so previews/management can use signed URLs — never raw paths.
  Public buckets (`avatars`, `product-thumbnails`, `storefront-images`) are
  already public-read.

### 14.3 Destructive-confirmation gates — `Security` · 🟡 PARTIAL
- **Purpose:** Approve/reject/complete, refunds, suspension, fee edits and theme
  archive need explicit typed confirmations.
- **Build:** `ConfirmDialog` component exists; withdrawals UI has busy-state
  guards. Missing: a shared confirmation pattern for the new admin actions.

### 14.4 Public/private boundary — `Security` · ✅ EXISTS
- **Purpose:** RLS + security-definer views keep unpublished/draft content and all
  financial rows off the public surface (`is_creator_public`, published-only views).
- **Build:** Done; new admin screens must go through admin RLS/RPC forks, never
  relax public policies.

---

## 15. Risk register (things the Admin build must not break)

These map the user's stated risks (wrong balances/profit/commissions, duplicate
payments/payouts, reconciliation failures) to concrete safeguards:

| # | Risk | Safeguard (existing) | Gap to close |
|---|---|---|---|
| R1 | Double-credit a sale | unique `sale` per reference; payment id uniqueness; `payment_events`; advisory locks | none — keep all new write paths going through `confirm_payment_capture` |
| R2 | Negative creator net / broken fee math | `platform_fee_split` single source; snapshot per transaction | ✅ **CLOSED (Phase 13)**: settings validation rejects `commission+transaction_fee ≥ 100%`; fee-snapshot immutability proven in regression (P13/P14 financial checklist) |
| R3 | Withdraw withdrawn twice | reservation debits immediately; unique key; RPC-only inserts; reject reverses once | keep; never allow `complete_withdrawal` without a prior `approved` state |
| R4 | Undocumented fee/status changes | `version` bump + `updated_by/at` | ✅ **CLOSED**: `admin_audit_log` writer (Phase 0) + `admin.settings.update` audit + `updated_by` (Phase 13) |
| R5 | Refund duplicating / not reversing the right amount | `refund_payment` idempotent, reverses only the exact `sale` net amount, frees slot | ✅ **CLOSED (Phase 9)**: PIN + audit-admin `admin_refund_payment` wraps `refund_payment` (idempotent replay proven; acceptance C6) |
| R6 | Balance vs ledger divergence | append-only + CHECKs + per-creator `invariant_ok` | ✅ **CLOSED (Phase 12)**: reconciliation engine scans `slot_unavailable`/orphan/fee-snapshot/aged drift and re-checks invariants after resolve |
| R7 | Orphan/in-flight money (no webhook, no verify) | 30-min `expire_stale_checkout` sweeper (pg_cron) | ✅ **CLOSED (Phase 12)**: orphan-payment findings + aged alerts; `requires_admin_action` surfaced on Overview/Reconciliation |
| R8 | Stale fee constants in client | `computeFees` is display-only; server is authority | keep client mirror display-only; source `MIN_WITHDRAWAL` from settings when the UI lands (9.3) |
| R9 | Withdrawal request minted without bank snapshot (direct-RPC bypass) | reservations validate amount/minimum/balance server-side | ✅ **CLOSED (Phase 0)**: `authenticated` execute revoked; edge function (service_role) is sole path; RPC authz widened to accept the service-role caller |
| R10 | Historical item titles lost on product/session delete | detail pages render `(deleted item)` with intact fee snapshot + money (Phase 8); ledger stays balanced | ✅ mitigated (Phase 17 re-audit) — durable `item_title` snapshot column + archive-over-delete policy remain a **named follow-up** (see 17.4) |

---

## 16. Summary — what must be built (delivery ordering suggestion)

**Sprint A — Admin foundation (enables everything):**
1. Admin audit log table + writer RPC (4.4).
2. Admin authenticated read RPCs: creators, orders, bookings, payments, platform
   revenue, invariant sweep (7.x, 10.1, 11.1).
3. Admin overview dashboard (12).

**Sprint B — Money operations & trust:**
4. Admin settings page: fees + minimum withdrawal + currency display (9.4), with
   validation, `updated_by`, audit entry, and client constant sync.
5. Admin refund RPC (7.6) + creator suspension RPC (5.3) + role management (5.8)
   — each audited and confirm-gated.
6. Re-auth / admin PIN gate on all Direct-money actions (4.3).

**Sprint C — Creator & platform surfaces:**
7. Creators directory + detail (5.1–5.7) reusing existing admin RPCs.
8. Catalogue directory + moderation (6.1–6.5).
9. Transaction list/detail pages (7.1–7.5).

**Sprint D — Reconciliation & analytics:**
10. Webhook/capture surveillance (11.4) + payment health dashboard (12).
11. Revenue/profit reports + export (10.x).
12. Per-creator ledger drill-down already covered by (5.5) + (11.3).

**Sprint E — Storefront themes:**
13. `storefront_themes` schema + admin RPCs (13.1).
14. Theme workspace reusing the real Storefront Builder (13.2), creator library +
    apply (13.3), lifecycle/archive + usage protection (13.4).

**Deliberately NOT in scope:** payout automation (8.7), multi-currency (9.6),
CMS/enterprise content management, effective-dated fee scheduling (9.5 —
Optional), a live per-cost ledger beyond the Razorpay gateway-fee capture (10.2 —
profit uses recorded actuals with a rate-based estimate for the rest).

---

## 17. Data ownership, admin storage, search & operational health

### 17.1 Search / filter / sort / pagination / export — `Ops` · 🟡 PARTIAL
- **Purpose:** Every admin list needs search, status filter, sort, pagination and
  CSV/date-range export.
- **Reality (verified):** `fetchAllCreators/search`, `fetchAllProducts/search`,
  `fetchAllSessions/search`, `fetchAllOrders/search` (owner/buyer email) exist but
  are **unfiltered, unpaginated**. Withdrawal management is the only page with real
  status tabs + pagination (`admin_withdrawals`). `fetchAllBookings(search?)`,
  `fetchAllPayments` have no search at all.
- **Build:** Add admin **list RPCs** (paginated + filtered, mirroring
  `admin_withdrawals`' `total_count` pattern) and reuse the existing `Pagination`
  component; add date-range filters (payment/ledger) and CSV export derived from
  snapshotted columns. Do not scan tables from the browser.

### 17.2 Admin operational-health screen — `Ops` · ⛔ MISSING
- **Purpose:** One screen with: in-flight payments needing attention (aged
  `created`/`pending`/`authorized`), un-credited captures
  (`slot_unavailable`/failed-booking cases), orphan orders, webhook claim health
  (`payment_events`), pg_cron sweeper runs, and the withdrawal queue roll-up.
- **Entities:** `payments`, `payment_events`, `orders`, `bookings`, `withdrawals`.
- **Build:** New read RPC + screen (feeds §11.4 and §12 payment-health dashboard).

### 17.3 Platform-wide financial reconciliation report — `Financial` · 🟡 PARTIAL
- **Purpose:** Run the invariant sweep across **all** creators (not just one at a
  time): per-creator `SUM(ledger)==displayed balance`, sign/balance CHECK integrity
  (already DB-enforced), dangling references (`product_id`/`session_id` set-null
  rows whose item no longer exists), and duplicate-credit re-scan.
- **Entities:** `ledger_entries`, `orders`, `bookings`, `products`, `sessions`.
- **Build:** New admin RPC `admin_reconciliation` returning
  `{ checked, failed, failures[] }` + UI (extends 11.1/11.2/11.3).

### 17.4 Delete-vs-archive policy — `Ops` · ⛔ MISSING (policy must be documented)
- **Purpose:** A clear rule for every entity so admin actions never destroy audit
  history. Verified database behaviors:

| Entity | Today (verification source) | Admin policy |
|---|---|---|
| `products` | Creator CAN delete (`products_creator_delete_own`); UI guard `countPaidOrdersForProduct` blocks only in the React flow; `orders.product_id`/`product_access.product_id` are `on delete set null` → **title becomes NULL in history** (joins only, no snapshot) | **Archive, never delete.** Add `item_title` snapshot column to orders/bookings (R10) |
| `sessions` / `slots` | Same pattern (`sessions_creator_delete_own`, `countActiveBookingsForSession` UI guard, `on delete set null`) | Archive (status `archived`) instead of delete; slots cancel not delete |
| `profiles` (creator) | Admin CAN delete (`profiles_admin_delete`), but **RESTRICT** kicks in once any `ledger_entries`/`withdrawals` row exists (migration 0014); products/sessions/testimonials/faq/storefront cascade, orders/bookings/payments block via NO ACTION FK | Prefer **suspend** + keep financial rows; hard-delete only for zero-history accounts |
| `orders` / `bookings` / `payments` / `ledger_entries` | No delete policy (insert-only/append-only by design) | Never delete — reverse/refund |
| `withdrawals` | RPC-only writes; no delete path | Never delete — reject/approve lifecycle |
| `testimonials` / `faq_items` | Owner can delete (display data only) | Archive/unpublish acceptable |
| `creator_storefront` / themes | Owner upsert | Archive themes (13.4); unpublish storefronts |

---

## 18. Feature coverage matrix (System → Admin capability → layers)

Database / Backend / UI describe what exists **today** (not what is planned).
Legend: DL = data layer, EF = edge function, RPC = DB function, UI = page/component,
`—` = nothing exists.

| System | Admin capability | Database | Backend | UI | Security | Financial impact | Status |
|---|---|---|---|---|---|---|---|
| Authentication | Admin session gating | `is_admin()` RLS / `RequireAdmin` | — | `/login`, `RequireAdmin`, admin nav | Medium | None | ✅ |
| Creators | Directory + search | `profiles_admin_all` + `fetchAllCreators` | — | **missing** | Medium (PII) | None | 🟡 |
| Creator accounts | Detail / status / role | `profiles` reads, admin UPDATE RLS | **no admin RPC** | placeholder route | High | None | 🟡 |
| Storefronts | Browse config / publish state | `creator_storefront_admin_all` | `save-storefront` (owner) | **missing** | Medium | None | 🟡 |
| Themes | Datastore / workspace / library / lifecycle | **no `storefront_themes` table** | **no RPCs** | **missing** | Medium | None | ⛔ |
| Products | Directory / moderation / tags | `products_admin_all` + `fetchAllProducts` | — | **missing** | Low | Direct (moderation) | 🟡 |
| Sessions | Directory / moderation | `sessions_admin_all` + `fetchAllSessions` | — | **missing** | Low | Direct | 🟡 |
| Slots | Availability inspection | `session_slots_admin_all` | — | **missing** | Low | None | 🟡 |
| Buyers | Purchase cohort view | `orders`/`bookings`/`product_access` admin reads | — | **missing** | High (PII) | Derived | 🟡 |
| Orders | List / detail / trace | `orders_admin_all` + `fetchAllOrders`; `creator_orders` (admin) | — | placeholder routes | Medium | Derived | 🟡 |
| Bookings | List / detail / complete | `bookings_admin_all` + `fetchAllBookings`; `creator_bookings`, `complete_booking` (admin) | — | placeholder routes | Medium | Derived | 🟡 |
| Payments | List / status detail | `payments_admin_all` + `fetchAllPayments` | `verify-payment`; `payment_events` | **missing** | Medium | Derived | 🟡 |
| Razorpay | Order/payment id trace | unique `razorpay_order_id`/`razorpay_payment_id` | webhook + verify + checkout EFs; **keys never exposed** | **missing** | High | Derived | 🟡 |
| Transactions | Ledger per-creator | `creator_transactions` (admin) | — | **missing** | High | Derived | 🟡 |
| Commission | View/changes + history | `platform_settings.commission_rate` + snapshot columns | `platform_fee_split` (single source) | **missing** | High | Direct | 🟡 |
| Transaction fees | View/change + history | `platform_settings.transaction_fee_rate` + snapshot | same engine | **missing** | High | Direct | 🟡 |
| Creator earnings | Per-creator summary | `creator_balance_summary` (admin) | — | **missing** | High | Derived | 🟡 |
| Creator balances | Live balance + invariant | `SUM(ledger)` + `invariant_ok` | — | **missing** | High | Derived | 🟡 |
| Ledger | Append-only view/audit | `ledger_entries_admin_all` + CHECKs | RPC-only writes | **missing** | High | Direct (writes gated) | 🟡 |
| Withdrawals | Review queue (live) | `admin_withdrawals` + `withdrawals_admin_all` | `review_withdrawal`, `complete_withdrawal` | **LIVE page** | High | Direct | ✅ |
| Payouts | Manual completion tracking | `reference_id` (UTR), bank snapshot | manual lifecycle; `payout.*` acked | live inside queue | High | Direct | ✅ |
| Clipping | Campaigns / review queue / rewards / close / report | 5 tables (`clip_campaigns`, `clip_campaign_participants`, `clips`, `clip_reviews`, `clip_rewards`) + `admin_clip_campaign_report` + 5 recon kinds | 30 SECURITY DEFINER RPCs, PIN on money/lifecycle, audit in-transaction | list + create + detail (budget/participants/queue/report) + submission review + audit/recon/settings labels | High | Direct (locked until stop/close; withdrawal via existing rail) | ✅ |
| Revenue | Platform revenue summary | `admin_revenue_summary` (captured-side snapshots, same def as platform stats) | SECURITY DEFINER + authz | **live page** | High | Derived | ✅ |
| Profit | Net after actual/estimated gateway fees | `payments.razorpay_fee_amount` + `admin_profit` + settings fallback rate | `record_payment_gateway_fee` (webhook/verify/backfill) | **live page** | High | Derived (estimate-labeled) | ✅ |
| Reconciliation | Invariant sweep / dedupe / trace | CHECKs + unique indexes + `invariant_ok` | **no platform RPC** | **missing** | High | Derived | ⛔ |
| Platform settings | Fee/min-withdrawal/currency edits | `platform_settings_admin_write`; `version`/`updated_by` | `updatePlatformSettings` (typed commission/fee only) | **missing** | High | Direct | 🟡 |
| Security | Re-auth gate, audit log, alert feed | **no `admin_audit_log`**, **no PIN RPC** | — | **missing** | High | Direct (guards money) | ⛔ |
| Auditability | Withdrawal/fee review metadata | `reviewed_by`/`reviewed_at`/`reference_id` | SECURITY DEFINER RPCs | partial (queue) | High | None | 🟡 |
| Operational health | Aged payments, orphrans, webhook health | `payments`, `payment_events` | pg_cron sweeper | **missing** | Medium | Derived | ⛔ |

---

## 19. Full-application coverage audit & completeness

Every subsystem of the application, its Admin visibility/control today, and the
coverage verdict. "Controlled" means an admin can act on it; "visible" means an
admin can read it.

| Application system | Admin visibility today | Admin control today | Coverage |
|---|---|---|---|
| Authentication & accounts | ✅ sign-in, role guard | ⛔ no role UI / re-auth gate | 🟡 Partial |
| Creators & creator accounts | ✅ DB reads (RLS + fetch helpers) | ⛔ only via SQL | 🟡 Partial |
| Storefronts (config, publish) | ✅ DB read | ⛔ none in UI | 🟡 Partial |
| Prebuilt themes | ⛔ no datastore | ⛔ | ⛔ Missing |
| Products / sessions / slots | ✅ DB read + fetch helpers | ⛔ moderation UI missing | 🟡 Partial |
| Buyers | ✅ via orders/bookings PII (admin RLS) | ⛔ no view | 🟡 Partial |
| Orders / bookings / payments | ✅ DB read + fetch helpers | ⛔ detail pages are placeholders | 🟡 Partial |
| Razorpay | ✅ ids + webhook ledger | ⛔ no refund path | 🟡 Partial |
| Transactions / ledger / balances / earnings | ✅ RPCs authorize admin | ⛔ UI missing | 🟡 Partial |
| Commission / fees / minimum withdrawal / currency | ✅ settings row + snapshot model | ⛔ settings UI missing | 🟡 Partial |
| Withdrawals / payouts | ✅ | ✅ full queue (live) | ✅ Covered |
| Revenue / profit | ✅ report RPCs + fee capture | ✅ PIN'd exports | ✅ Covered |
| Reconciliation | ⛔ platform sweep missing | ⛔ | ⛔ Missing |
| Platform settings | ✅ read (anon=true) | ⛔ write via SQL only | 🟡 Partial |
| Security & audit | ⛔ no audit log, no PIN | ⛔ | ⛔ Missing |
| Operational health | 🟡 realtime notice only | ⛔ no alert store | ⛔ Missing |

**Coverage verdict: Admin does NOT yet cover the entire application.** The data
layer (RLS + RPCs) and backend (edge functions + pg_cron) already expose **every**
financial and catalogue entity to admins; the only live Admin page is
**Withdrawals**. 22 of 28 matrix systems lack an admin UI, six lack any admin
capability at the backend (themes, revenue, profit, reconciliation, audit/security,
operational health). Full initial coverage is reachable by executing Sprint A–E
(see §16) with zero new database concepts for all 🟡 rows — new schema/backing work
is confined to the ⛔ rows (themes table, revenue/reconciliation RPCs, refund RPC,
audit log, re-auth gate, alert store, order `item_title` snapshot).

---

## 20. Final audit summary & totals

- **Total Admin feature categories (systems in matrix):** 28.
- **Total features identified:** 67 enumerated entries across §4–§17 (5 foundation +
  8 creators + 6 catalogue + 7 transactions + 8 withdrawals + 6 fees/settings +
  3 revenue + 4 reconciliation + 8 dashboards + 4 themes + 4 security + 4 data/ops).
- **Features added this revision:** §7.7 (buyer visibility), §8.8 (withdrawal
  request-path hardening), §17.1–§17.4 (search/export, health screen,
  reconciliation report, delete-vs-archive policy), §18 Feature Coverage Matrix,
  §19 completeness audit, plus verified-fact notes in §2, §4.4, §9.4, §14.2 and
  risks R9–R10.
- **Features removed/merged:** none removed; **6.6 merch tags merged into 6.3**
  moderation; **8.7 payout automation** re-recorded as out of scope (was dropped
  in migration 0012).
- **Infrastructure now shipped (Phase 0 + Phase 1):** `admin_audit_log` table + `admin_audit()`
  writer + RLS (4.4); `product-files` admin read storage policy (14.2); R9 revocation;
  admin re-auth/PIN gate end-to-end — RPCs + sealed secret store + token issuer/validator +
  history/rate-limit + provider/modal/panel/gate (4.3, migration `20260921000001_admin_auth.sql`);
  6 platform-wide "recent first" indexes. Still listed as missing infra for later phases:
  admin refund path (7.6); platform list/reconciliation RPCs with `total_count` (17.1,
  17.3); `storefront_themes` table + RPCs (13.1);
  revenue RPC (10.1); persistent `requires_admin_action` marker (11.4); order/booking
  `item_title` snapshot (R10).
- **Critical financial risks:** net-zero/negative fee config (R2); duplicate
  withdrawal/refund (R3/R5); **R9 (direct-RPC withdrawal bypass minting unpayable
  requests without bank snapshot) is CLOSED (Phase 0)**; ledger/balance divergence
  (R6); orphaned in-flight money (R7); revenue counting must exclude refunded rows (10.1).
  **Phase 17 status:** R2 (settings validation, P13), R5 (admin refund, P9), R6/R7
  (reconciliation + orphan surveillance, P12) all **resolved** — see §15 register.
- **Critical security gaps:** no audit trail on admin writes post-launch (4.4; the
  Phase 0 substrate exists, wiring into every admin write RPC is later-phase);
  no alert feed (4.5); `updated_by` not stamped
  on settings writes (9.4); admin storage access to private files (14.2) resolved at
  the substrate level in Phase 0; buyer PII discoverable only through admin RLS (safe
  today, must not relax). (Admin re-auth/PIN gate 4.3 is now **closed** — Phase 1.)
  **Phase 17 status:** audit wiring on every admin write, alert feed, `updated_by`,
  and the PIN gate are all **resolved** (see §15 register).
- **Theme system requirements:** a `storefront_themes` datastore shaped exactly like
  `StorefrontConfig`; the admin workspace **must reuse the real Storefront Builder**
  (`StorefrontBuilderView` + `EditorCanvas`/`InspectorPanel`/`StructurePanel`) — no
  fake editor; creator apply via the normal `save-storefront` path; lifecycle =
  duplicate/version, soft-archive, publish-gating, and usage protection (never hard
  delete an actively used theme).
- **Does Admin cover the entire application?** **No.** Only **Withdrawals** is live;
  every other surface needs UI (and a handful need new RPCs/themes table). The
  database + backend already provide read access to the whole platform, so full
  coverage is an execution sequence — Sprint A–E in §16 — not a redesign.

**Phase 17 close-out (2026-09)** — every infra line above now shipped and live: admin
refund path (7.6), platform list/reconciliation RPCs with `total_count` (17.1/17.3),
`storefront_themes` table + RPCs (13.1), revenue + profit RPCs (10.1/10.3), aged-payment
/approved-withdrawal alerts feed (4.5), audit wiring on every admin write (4.4),
`updated_by` on settings writes (9.4), and the admin PIN gate (4.3). Live posture
re-verified: grant/RLS sweep clean (incl. `storefront_themes` SELECT-only for
`authenticated`, migration `20260930000000_admin_grant_polish.sql`), 14 regression
suites **727 asserts / 0 fails**, acceptance suite 58 asserts, security + finance
audits green, 8-screen Playwright smoke green. The single named follow-up remains
R10's durable `item_title` snapshot + archive-over-delete policy (17.4). Evidence:
`docs/adminphase.md` §20 and `docs/release.md`.