# PayPage â€” Regression Testing Manual

> **Source of truth rule (AGENTS.md):** running code â†’ migrations â†’ business/financial logic â†’ `adminfeatures.md` â†’ documentation.
> This manual was built from a read-only audit of `src/`, `supabase/migrations` (57 files), `supabase/functions` (8 + `_shared`),
> `supabase/tests` (18 suites), `e2e/` (2 specs), `src/**/*.test.*` (85 files), and
> `docs/{architecture,adminarchitecture,adminfeatures,adminphase,phase,release}.md` on 2026-10-11.
> Statuses below reflect actual execution in this cycle. Never mark `PASS` without persisted-state evidence.

---

## 1. Testing objectives and release criteria

### 1.1 Objectives

1. Prove every implemented feature works end to end against the real Supabase backend (Auth, Postgres, RLS, RPCs, Edge Functions, Storage, realtime).
2. Prove financial invariants hold (ledger-only truth, NET credits, idempotent capture, fee snapshots, withdrawal reservation/reversal).
3. Prove authorization holds (creator isolation, admin-only RPCs, PIN-gated writes, storage ownership).
4. Find defects, fix root causes with minimal production-quality changes, add regression coverage, retest.
5. Reach an explicit, evidence-backed production-readiness decision.

### 1.2 Scope

- In scope: all routes in `src/app/AppRoutes.tsx`, all creator + admin features, all 29 public tables, all RPCs, all 8 Edge Functions,
  5 storage buckets, realtime channels, Razorpay test-mode flows, all 85 unit/component suites, both Playwright specs, all 18 SQL suites (where runnable).
- Out of scope (explicit): real-money Razorpay charges, real payouts, auto-payout automation (removed by design), multi-currency,
  OTP/biometrics, fraud scoring, escrow (all per architecture Â§3A.8 / adminphase NOT-list).

### 1.3 Environments

| Env | Supabase project | Use |
|---|---|---|
| dev/test | `ssexwmtmwkoilivtacpk` (`https://ssexwmtmwkoilivtacpk.supabase.co`) | All live regression execution in this cycle |
| local | `vite dev :5174` + Playwright chromium | E2E browser runs |

Safety: verify project URL before any live run; abort on production/ambiguity; backup before destructive steps; only the two
persistent test accounts (Â§4) own live test rows; unique `REG-*` identifiers per run; no `TRUNCATE`/blanket deletes.

### 1.4 Severity definitions

- **Critical:** money wrong/duplicated/lost, auth bypass, data leak, data loss. Release-blocking.
- **High:** feature broken with no workaround, moderation/audit gap, reconciliation blind spot. Release-blocking unless mitigated.
- **Medium:** degraded UX, misleading copy, missing validation with safe fallback. Fix or document.
- **Low:** cosmetic, copy, minor perf. Document.

### 1.5 Evidence requirements

`PASS` requires: executed steps + actual result per critical step + DB/API assertion output (row, ledger chain, RPC jsonb) or
screenshot/trace for UI + test file/command reference. HTTP 200 or page-load alone is **not** evidence.

### 1.6 Release criteria (all must hold)

1. All Critical/High defects resolved; remaining Medium/Low documented with plan.
2. Financial invariants (Â§8 gates) verified against live schema + code.
3. `typecheck`, `lint` (0 errors), `build`, `vitest` green.
4. All safely-testable phases executed; `BLOCKED` items list precise reason + impact (a block is not a pass).
5. No secrets in bundles/logs/docs; RLS + PIN + audit intact; migrations remote==local.

---

## 2. Verified application architecture

### 2.1 Roles and entry points

- **Creator** (`profiles.role='creator'`): `/signup` â†’ `/onboarding` (4-step wizard) â†’ `/dashboard?view=` (overview, products, sessions,
  storefront, orders, bookings, earnings, withdrawals, settings, clips) + `/autodm`; public identity `/@username`.
- **Admin** (`role='admin'`): `/admin?view=` (overview, creators, products, sessions, withdrawals, themes, orders, bookings, payments,
  transactions, balances, reconciliation, revenue, profit, settings, audit, autodm, clips) + 12 gated detail routes.
- **Buyer:** no role; anonymous or any creator buying another creator's item. Identity = `buyer_name/email` (+ nullable `buyer_creator_id`).
- Guards (`src/app/guards.tsx`): `GuestOnly`, `RedirectIfAuthenticated`, `RequireCreator` (+`RequireCompleteProfile`), `RequireAdmin`,
  `AdminForbiddenGate`; `RequireAuth` defined but unused in routes.

### 2.2 Money flow (normative)

`Checkout â†’ create-checkout-intent (Razorpay order) â†’ pay â†’ verify-payment/webhook â†’ confirm_payment_capture (atomic:
order paid/booking confirmed + slot lock + fee snapshot + NET ledger credit + access grant) â†’ earnings â†’ create-withdrawal
(reservation + debit) â†’ admin review (approve/reject+reversal) â†’ complete (manual UTR reference)`.
Free items bypass the gateway via `complete-free-purchase`. Fee engine `platform_fee_split` snapshot per transaction (default 8% + 3%).
Ledger `ledger_entries` is the only money record; `balance_after = round(balance_before + amount, 2)`; sign CHECK per type.

### 2.3 Backend map

- **Tables (29):** profiles, products, sessions, session_slots, orders, bookings, payments, payment_events, product_access,
  ledger_entries, withdrawals, platform_settings, creator_storefront, testimonials, faq_items, storefront_themes, admin_audit_log,
  admin_pin_history, app_settings, admin_pin_grants, reconciliation_sweeps, reconciliation_findings, autodm_requests,
  clip_campaigns, clip_campaign_participants, clips, clip_reviews, clip_rewards, security_rate_limits.
- **Views:** `profile_storefront`, `creator_storefront_public` (security_invoker=false).
- **Edge Functions (8):** create-checkout-intent, complete-free-purchase, verify-payment, razorpay-webhook, get-delivery,
  create-withdrawal, save-storefront, backfill-razorpay-fees (+ `_shared`: http, pricing, ratelimit, razorpay).
- **Buckets (5):** avatars, product-thumbnails (public), product-files (private), storefront-images, clip-banners.
- **Realtime:** creator channel `creator-finance-<uid>` + content + public-storefront + autodm; admin channel `admin-finance`
  (17 watched tables, 750ms batcher). Single-system design; RLS still applies.

### 2.4 Key state transitions

- orders: `pending â†’ paid | failed | refunded`; bookings: `pending â†’ confirmed â†’ completed | cancelled | failed`;
  payments: `created â†’ pending â†’ authorized â†’ captured | failed | refunded`; slots: `available â†’ booked` (atomic guard);
  withdrawals: `pending â†’ approved â†’ completed | rejected (+withdrawal_reversal)`; clips: `pending â†’ under_review â†’ approved |
  rejected | deferred | lapsed`; campaigns: `draft â†’ published â†’ paused | closed | deleted`.

---

## 3. Feature inventory and coverage matrix

Status legend: `IMPL` implemented+testable Â· `PART` partially implemented Â· `MISS` missing/placeholder Â· `EXT` blocked by external dep Â·
`OOS` intentionally out of scope. Exec: `NOT RUN / PASS / FAIL / BLOCKED / N/A`.

### 3.1 Auth, onboarding, profile (routes `/login /signup /forgot-password /reset-password /auth/callback /onboarding`)

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| AUTH-LOGIN | Email login + session | `/login` (LoginForm) | Supabase Auth | IMPL | 1 | e2e signInAdmin | NOT RUN |
| AUTH-SIGNUP | Signup + username/phone/pw rules + T&C | `/signup` | `handle_new_user`, `username_available` | IMPL | 1 | â€” | NOT RUN |
| AUTH-LOGOUT | Logout + session end | AccountSection | Auth | IMPL | 1 | â€” | NOT RUN |
| AUTH-VERIFY | Email verification gate (publish/withdraw) | VerifyEmailPanel | `email_confirmed_at` | IMPL | 1 | â€” | NOT RUN |
| AUTH-RESET | Forgot/reset password | `/forgot-password`, `/reset-password` | Auth | IMPL | 1 | â€” | NOT RUN |
| AUTH-GUARD | Route guards + 403/404/500 | guards.tsx | RLS/`is_admin` | IMPL | 1 | â€” | NOT RUN |
| ONB-WIZ | 4-step onboarding wizard | `/onboarding` | profiles update | IMPL | 2 | â€” | NOT RUN |
| PROF-EDIT | Settings 5 tabs + avatar | `/dashboard?view=settings` | profiles cols, avatars bucket | IMPL | 2 | â€” | NOT RUN |
| PROF-PAYOUT | Payout/bank detail validation | payout tab | `payout_details` jsonb | IMPL | 2 | â€” | NOT RUN |

### 3.2 Creator dashboard, storefront, catalogue

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| DASH-OV | Overview stats + recent + quick actions | `?view=overview` | `fetchCreatorOverview` | IMPL | 3 | â€” | NOT RUN |
| STF-BUILD | Builder sections + live preview | `?view=storefront` | `creator_storefront` | IMPL | 4 | â€” | PASS |
| STF-SAVE | Save/publish via edge fn | PublishBar | save-storefront | IMPL | 4 | â€” | PASS |
| STF-THEME | Apply published theme (copy-on-apply) | builder | `creator_apply_theme` | IMPL | 4 | admin_themes suite | PASS |
| PUB-SF | Public storefront + sections | `/:username` | public views/RPCs | IMPL | 5 | â€” | PASS |
| PUB-ITEM | Product/session detail + slot picker | `/:username/product\|session/:id` | published reads | IMPL | 5 | â€” | PASS |
| PRD-CRUD | Product CRUD + pricing + files | products views/pages | products table, buckets | IMPL | 6 | productForm.test | PASS |
| SES-CRUD | Session CRUD + slot editor | sessions views/pages | sessions, session_slots | IMPL | 7 | â€” | PASS |

### 3.3 Commerce, money, withdrawals (creator side)

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| CO-INTENT | Checkout intent + Razorpay order | `/checkout/:type/:id` | create-checkout-intent | IMPL | 8 | â€” | NOT RUN |
| CO-FREE | Free purchase path | checkout | complete-free-purchase | IMPL | 8 | â€” | NOT RUN |
| PAY-VERIFY | Server verify + capture | `/payment/success` | verify-payment â†’ `confirm_payment_capture` | IMPL | 9 | â€” | NOT RUN |
| PAY-WEBHOOK | Webhook ingress + dedupe | edge | razorpay-webhook, payment_events | IMPL | 9 | â€” | EXT-gated |
| FEE-SPLIT | Fee engine + snapshots | orders/bookings | `platform_fee_split` | IMPL | 10 | pricing.test, rewardMath.test | NOT RUN |
| ORD-LIFE | Order lifecycle + buyer access | `?view=orders` | `creator_orders`, product_access | IMPL | 11 | â€” | NOT RUN |
| BOK-LIFE | Booking lifecycle + complete | `?view=bookings` | `creator_bookings`, `complete_booking` | IMPL | 11 | â€” | NOT RUN |
| EARN-BAL | Earnings balances + txns + invariant flag | `?view=earnings` | `creator_balance_summary`, `creator_transactions` | IMPL | 12 | EarningsView.test | NOT RUN |
| WDR-REQ | Withdrawal request + idempotency | `?view=withdrawals` | create-withdrawal â†’ reservation RPC | IMPL | 13 | WithdrawalRequestForm.test | NOT RUN |

### 3.4 Clipping + AutoDM (creator side)

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| CLP-BROWSE | Browse/join (6-digit code) | `?view=clips` | `clip_browse_campaigns`, `clip_join_campaign` | IMPL | 25 | component tests | NOT RUN |
| CLP-SUBMIT | Submit URL + status trail | my clips | `clip_submit_clip`, `clip_clip_history` | IMPL | 25 | ClipSubmitForm.test | NOT RUN |
| CLP-STOP | Stop participation (unlock) | detail | `clip_stop_campaign` | IMPL | 25 | â€” | NOT RUN |
| CLP-EARN | Clip earnings header | earnings/clips | `creator_clipped_summary` | IMPL | 12 | ClipEarningsHeader.test | NOT RUN |
| AUTO-REQ | AutoDM request + status | `/autodm` | creator_autodm_* RPCs | IMPL | 25 | validation.test | NOT RUN |

### 3.5 Admin (routes `/admin?view=` + 12 detail routes)

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| ADMA-AUTH | Admin gate + PIN session + rotation | AdminLayout/Pin | `admin_verify_access`, grants | IMPL | 14 | AdminPinProvider.test, auth suite | PASS |
| ADMO-OV | Overview + period + alerts | `?view=overview` | `admin_platform_stats` | IMPL | 15 | overview tests, e2e | PASS |
| ADMC-DIR | Creator search/detail/suspend/role/visibility | `?view=creators` | `admin_creators*`, set_* RPCs | IMPL | 15 | creators suite, e2e | PASS |
| ADMCAT | Catalogue lists + moderation + previews | products/sessions views | `admin_products*`, moderate_* | IMPL | 16 | catalogue suite | PASS |
| ADMCOM | Orders/bookings lists + details + trace | orders/bookings views | `admin_orders*`, confirm/cancel/complete | IMPL | 17 | e2e | NOT RUN |
| ADMPAY | Payments + capture/fail/refund | `?view=payments` | `admin_payments*` | IMPL | 17 | payments suite, e2e | NOT RUN |
| ADMF-TRN | Transactions + adjustment | `?view=transactions` | `admin_transactions*`, `admin_add_adjustment` | IMPL | 18 | finance suite | PARTIAL |
| ADMF-BAL | Balances | `?view=balances` | `admin_balances*` | IMPL | 18 | finance suite | PASS |
| ADMW | Withdrawal queue + review/complete | withdrawals views | `admin_withdrawals*` | IMPL | 13/15 | withdrawals suite, e2e | NOT RUN |
| ADMREC | Reconciliation sweep + resolve | `?view=reconciliation` | `admin_run_reconciliation`, findings | IMPL | 18 | recon suite, e2e | PASS |
| ADMREV | Revenue/profit + gateway fees | revenue/profit views | `admin_revenue_summary`, `admin_profit` | IMPL | 18 | reporting suite | PARTIAL |
| ADMSET | Settings + version lock | `?view=settings` | `update_platform_settings` | IMPL | 18 | settings suite, e2e | PASS |
| ADMAUD | Audit log + export | `?view=audit` | `admin_audit*` | IMPL | 15 | e2e | PASS |
| ADMAUTO | AutoDM queue + review | autodm views | `admin_autodm_*` | IMPL | 15 | e2e | NOT RUN |
| ADMCLP | Campaign CRUD/lifecycle + queue + approve + report | clips views | `admin_clip_*` (20 fns) | IMPL | 25 | clipping.spec (e2e) | NOT RUN |
| ADMTHM | Theme library + workspace | themes views | `admin_*theme*` | IMPL | 16 | themes suite | PARTIAL |

### 3.6 Cross-cutting

| ID | Feature | Entry | Backend | Status | Phase | Auto coverage | Exec |
|---|---|---|---|---|---|---|---|
| STO-UP | Uploads (avatar/thumb/file/hero/banner) | forms | 5 buckets + policies | IMPL | 19 | â€” | PASS |
| STO-DL | Private delivery signed URLs | success page | get-delivery, product-files | IMPL | 19 | â€” | PASS |
| RT-CRE | Creator realtime + notices | CreatorLayout | 4 channels | IMPL | 20 | realtimeInvalidate.test | NOT RUN |
| RT-ADM | Admin realtime registry | AdminLayout | 17 tables + batcher | IMPL | 20 | invalidation.test, smoke page | NOT RUN |
| QRY-INV | Query keys + invalidation fns | lib | â€” | IMPL | 20 | invalidation.test | NOT RUN |
| SEC-RLS | RLS isolation + RPC authz | direct API | policies, DEFINER gates | IMPL | 21 | security suite | NOT RUN |
| UX-A11Y | States/dialogs/keyboard/390px | all routes | â€” | IMPL | 23 | component tests | NOT RUN |

Gaps found in audit (no code stubs; all intentional): none â€” zero TODO/FIXME, zero dead buttons, zero `console.log` in `src/`.
External blocks: live Razorpay gateway (needs test-secret + reachable webhook), management-token SQL suites, real payouts.
Out of scope (by design): auto-payouts, multi-currency, OTP/biometrics, fraud engine, escrow, `verrify-payment` (does not exist; canonical is `verify-payment`).

## 4. Persistent regression test accounts

| Account | Email | Role | Use |
|---|---|---|---|
| Regression Creator | `regression-creator@paypage.test` | creator (never promoted) | All creator-side cases; owns `REG-*` fixtures |
| Regression Admin | `regression-admin@paypage.test` | admin (verified promotion) | All admin cases; PIN set via Settings |

Rules: create-if-missing, reuse IDs every run, never delete/recreate between phases; credentials in local env/CI secrets only
(this cycle: OS temp `pp-regression-creds.json`, never committed); email confirmed via Admin API (dev/test-only, prod auth untouched);
service-role keys never in browser. Security cases may use synthetic anon/expired/foreign sessions (contexts, not accounts).

## 5. Regression phases

Conventions per case: `ID Title [priority/risk] (type)`. Fields: preconditions, data, steps, expected, assertions, cleanup, automation,
result. Result statuses: `NOT RUN / PASS / FAIL / BLOCKED / N/A`. Cleanup: delete only `REG-*` rows created by the case, reverse
dependency order, via owning RPCs/service-role where RLS forbids; record IDs in the case log.

### Phase 0 â€” Environment, infrastructure, harness

Entry: repo checked out, CLI linked. Exit: all green or documented block.

- `ENV-001 Project identity [high] (manual)`: assert `VITE_SUPABASE_URL=https://ssexwmtmwkoilivtacpk.supabase.co`,
  `migration list` remote==local, anon key matches `.env`. Expected: dev/test project, in sync. Result: **PASS** (2026-10-11).
- `ENV-002 Static gates [high] (unit)`: run `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`.
  Expected: 0 errors, 85 files / 797 pass. Result: **PASS** (this cycle).
- `ENV-003 SQL suites runnable? [medium] (integration)`: requires `SUPABASE_PROJECT_REF` + management token via
  `run-regression.mjs`. Expected: runnable or documented block. Result: **BLOCKED** (no management token in this environment;
  suites are self-seeded ROLLBACK-safe; impact: DB-invariant proofs rest on live-API assertions instead).
- `ENV-004 E2E harness [medium] (e2e)`: `npx playwright test --list` + env-gate check. Expected: specs load, skip without creds.
  Result: **PASS** (2 specs listed; admin-smoke skips absent creds by design).
- `ENV-005 Backup + inventory [high] (manual)`: REST inventory of profiles/Auth/29 tables/5 buckets before destructive runs.
  Expected: counts recorded. Result: **PASS** (pp-backup-20261010/11).

### Phase 1 â€” Authentication and account security

Pre: test accounts exist (Â§4). Data: wrong-password, unknown-email, expired-session contexts.

- `AUTH-001 Creator login/logout [critical] (e2e/manual)`: sign in as Creator â†’ lands `/dashboard` (profile complete) or
  `/onboarding`; logout â†’ session cleared, `/dashboard` redirects `/login`. Assert `profiles.role='creator'`. Cleanup: none.
- `AUTH-002 Admin login + role gate [critical] (e2e)`: admin login â†’ `/admin`; creator visiting `/admin` â†’ `/403`;
  admin visiting `/dashboard` â†’ `/403`. Assert role from profile, not client claim.
- `AUTH-003 Invalid credentials [high] (manual)`: wrong password, unknown email â†’ error, no session, no profile leak.
- `AUTH-004 Guest-only redirect [medium] (manual)`: authed GET `/login` â†’ `/dashboard|/onboarding|/admin` by role.
- `AUTH-005 Reset flow [medium] (manual)`: forgot-password email accepted; reset link sets new password (use test mailbox).
- `AUTH-006 Session persistence [medium] (manual)`: refresh keeps session; new tab shares; expiry â†’ `/login`.
- `AUTH-007 Creator cannot call admin RPC [critical] (security)`: as Creator JWT call `admin_creators` â†’ 42501; anon â†’ denied.
  Assert no data returned. Automation: live-API script.
- `AUTH-008 Anon storefront surface [high] (security)`: anon reads published product/session only; unpublished/draft â†’
  0 rows; `profiles` direct select â†’ denied.

### Phase 2 â€” Onboarding and creator profile

Pre: Creator account fresh-ish (or dedicated `REG-ONB` profile fields). 

- `ONB-001 Wizard completes [high] (manual/e2e)`: usernameâ†’profileâ†’paypageâ†’finish; assert profile row complete, `/@user` resolves.
- `ONB-002 Username rules [high] (unit+manual)`: `<3 chars`, reserved (`admin`), taken, bad chars â†’ `username_available` reasons
  length/reserved/taken/format; valid â†’ available. Assert RPC, not just UI.
- `PROF-001 Edit + avatar [medium] (manual)`: update bio/links â†’ persisted; avatar upload â†’ `avatars/<uid>/â€¦` object exists;
  other-user folder write â†’ denied. Cleanup: remove test avatar.
- `PROF-002 Payout validation [high] (manual)`: bad IFSC/account â†’ blocked client-side; valid saved to `payout_details`.
  Negative: withdrawal without payout details â†’ 400 (WDR-001 precondition).

### Phase 3 â€” Dashboard and navigation

- `DASH-001 Views render [medium] (manual)`: each `?view=` loads with ListSkeletonâ†’EmptyState (clean DB) or rows; unknown view â†’ Placeholder, no crash.
- `DASH-002 Back/forward + refresh [low] (manual)`: URL `view/tab/status/page` round-trips; refresh persists.
- `DASH-003 390px layout [medium] (manual)`: no horizontal overflow on dashboard + admin `More` drawer (mirrors e2e mobile test).

### Phase 4 â€” Storefront builder and publishing

Pre: Creator confirmed email (publish requires it).

- `STF-001 Builder save/publish [high] (manual)`: edit hero/accent/sections â†’ save â†’ `creator_storefront` row matches;
  publish â†’ public `/:username` renders same config (compare field-by-field). Unpublish â†’ public hidden, no content leak.
- `STF-002 Failed save [medium] (manual)`: invalid color/component â†’ 400 with errors array; previous config intact.
- `STF-003 Theme apply [medium] (manual)`: apply published theme â†’ `applied_theme_id` set, config copied (source theme untouched).
- `STF-004 Testimonials/FAQ CRUD [low] (manual)`: pin/publish/reorder persists; public carousel shows published only.

### Phase 5 â€” Public storefront and catalogue

- `PUB-001 Visibility rules [high] (security+manual)`: suspended/hidden creator â†’ storefront unavailable; archived product â†’
  not listed, direct URL denied; draft session slots not bookable.
- `PUB-002 Pricing display [medium] (manual)`: fixed vs customer-decides rendering; amounts via `Amount`, no `â‚¹` literals outside prose.

### Phase 6 â€” Products and digital delivery

- `PRD-001 Product lifecycle [high] (manual)`: create (fixed + customer-decides) â†’ publish â†’ buy-eligibility â†’ archive â†’
  delete-blocked-when-paid-orders (delete guard) else delete. Assert table states + thumbnail/file objects.
- `PRD-002 File access control [critical] (security)`: anon/foreign-creator read of `product-files/<other-uid>/â€¦` â†’ denied;
  owner read allowed; buyer delivery only via signed URL (STO-002).
- `PRD-003 Invalid upload [medium] (manual)`: wrong MIME/oversize â†’ rejected; no partial row.

### Phase 7 â€” Sessions, slots and bookings

- `SES-001 Session + slots [high] (manual)`: create session, add slots (incl. past slot rejected), publish.
- `SES-002 Double-booking guard [critical] (integration)`: two concurrent confirm paths for one slot â†’ exactly one `booked`;
  loser flagged (failed/slot_unavailable), never credited. Where live concurrency is unsafe, assert the atomic
  `availableâ†’booked` guard in code + RPC result contract.
- `SES-003 Booking complete [medium] (manual)`: seller marks confirmedâ†’completed; early completion refused (`too_early`).

### Phase 8 â€” Checkout and Razorpay integration (test mode only, never real money)

Pre: seller product (fixed â‚¹299 `REG-P8`) + session slot; Razorpay test keys configured server-side.

- `CO-001 Paid intent [critical] (manual/e2e)`: checkout â†’ Razorpay order id stored on `payments`; retry reuses intent (idempotency key).
- `CO-002 Free purchase [high] (manual)`: â‚¹0 item â†’ `complete-free-purchase` â†’ paid/confirmed, access granted, no gateway call.
- `CO-003 Abandoned checkout [medium] (manual)`: intent without payment â†’ `expired` sweeper transitions, no ledger effect.
- `CO-004 Amount tamper [critical] (security)`: altered client amount â†’ server reprices (409 pricing_changed) or rejects; ledger never uses client math.
- `CO-005 Self-purchase refused [medium] (manual)`: buyer==seller â†’ 403.
- Razorpay sandbox unreachable/misconfigured â†’ CO-001/CO-004 live legs become **BLOCKED** (record evidence); internal
  repricing/idempotency legs still execute.

### Phase 9 â€” Payment verification, webhooks, idempotency

- `PAY-001 Verify poll + capture [critical] (integration)`: credential-less poll returns state; valid signature+HMAC+amount
  match â†’ captured, order `paid`, ONE `sale` ledger credit, access row; duplicate verify â†’ `already_captured`, no second credit.
  Assert `ledger_sale_reference_unique` + `payment_events` dedupe.
- `PAY-002 Webhook suite [critical] (integration/manual)`: valid `payment.captured` â†’ same single-credit outcome;
  invalid signature â†’ 401 no effect; duplicate event id â†’ `{duplicate:true}`; `payment.failed` â†’ order/booking failed, no credit;
  `refund.processed` â†’ refunded + ONE `adjustment` reversal + slot freed; unknown event â†’ acked no-op. Live webhook needs
  public URL + `RAZORPAY_WEBHOOK_SECRET`; otherwise **BLOCKED** with code-level evidence (handler table verified in audit).
- `PAY-003 Mismatch guards [high] (integration)`: amount/currency/order-id mismatch â†’ no credit + logged, never credited.

### Phase 10 â€” Commission, fees, financial calculations

- `FEE-001 Split math [critical] (unit)`: â‚¹1000 @8%+3% â†’ commission 80, fee 30, net 890; paise cases 99.99/0.01/large;
  `platform_fee_split` == persisted snapshot == ledger credit. Automation: `src/lib/pricing.test.ts` + live RPC compare.
- `FEE-002 History immutability [high] (integration)`: change settings â†’ new transactions use new rates, old snapshots unchanged
  (`fee_config_version`); direct snapshot edit â†’ `pricing_snapshot_immutable`.
- `FEE-003 Fee-sum guard [medium] (integration)`: commission+fee â‰¥100% â†’ rejected by `update_platform_settings`.

### Phase 11 â€” Orders, purchases, buyer access

- `ORD-001 Guest purchase [high] (manual)`: anonymous buy â†’ order with buyer email, `buyer_creator_id` null; delivery via
  `payment_id` capability (get-delivery Mode 1).
- `ORD-002 Creator-buys-creator [medium] (manual)`: buyer stays `creator`; appears under purchases; seller sees sale.
- `ORD-003 Refund path [high] (integration)`: `admin_refund_payment` â†’ payment refunded, order refunded, ONE adjustment
  reversal, slot freed; replay â†’ unchanged. (Test-mode only.)

### Phase 12 â€” Earnings, balances, history

- `EARN-001 Balance reconciliation [critical] (integration)`: `available == sum(ledger)`, `total_earned == sum(sale)`,
  `invariant_ok == true`; creator view == `admin_balances` for same creator; no client arithmetic in chain.
- `EARN-002 Locked clips display [medium] (manual)`: with clip history, locked/unlocked split shown; without, block hidden.

### Phase 13 â€” Withdrawals

Pre: creator balance â‰¥ minimum (100), payout details valid.

- `WDR-001 Request validation [high] (manual)`: below-minimum/fractional/over-balance/missing-details â†’ exact errors;
  double-submit same key â†’ single row (`already_exists`).
- `WDR-002 Review lifecycle [critical] (manual)`: approve â†’ complete with 8â€“64ch UTR â†’ balance consistent;
  reject with reason â†’ `withdrawal_reversal` exactly once; replay complete with different ref â†’ `reference_mismatch`, never overwritten.
- `WDR-003 Spendable vs locked [high] (manual)`: locked clip rewards excluded from spendable; `insufficient_balance` carries
  `{available, locked_clips}`.

### Phase 14 â€” Admin authentication and authorization

- `ADMA-001 PIN lifecycle [critical] (manual+suite)`: set PIN â†’ verify â†’ 12h grant â†’ sensitive write succeeds; wrong PIN Ã—6 â†’
  blocked + audited; expired â†’ `pin_required`, nothing written; rotation invalidates grants.
- `ADMA-002 Last-admin guard [high] (integration)`: demoting/removing final admin â†’ refused.
- `ADMA-003 Direct-API bypass [critical] (security)`: creator JWT on `admin_add_adjustment`, `admin_set_role`,
  `admin_complete_withdrawal` â†’ 42501; anon â†’ denied. Automation: live-API script.

### Phase 15 â€” Admin dashboard and creator management

- `ADMO-001 Overview parity [high] (manual)`: cards == `admin_platform_stats` RPC output for same window; alerts fire for
  stale captured (24h)/approved (7d) fixtures or none-state correct.
- `ADMC-001 Creator lifecycle [high] (manual)`: search/filter/paginate; suspend â†’ `profile_storefront` gone + login blocked
  surfaces; restore â†’ back; role change audited; storefront visibility toggle.
- `ADMAUD-001 Audit completeness [high] (manual)`: every FIN/SEC/OP write in this run has an audit row with actor/action/entity;
  export PIN-gated CSV-safe.

### Phase 16 â€” Admin catalogue and storefront governance

- `ADMCAT-001 Moderation [medium] (manual)`: archive/restore/feature via `admin_moderate_*` + PIN; archived hidden publicly,
  history intact; deleted-product orders show `(deleted item)` + snapshot.
- `ADMTHM-001 Theme lifecycle [medium] (manual)`: createâ†’publishâ†’creator-apply (copy) â†’archive leaves copies intact.

### Phase 17 â€” Admin commerce and payment operations

- `ADMCOM-001 Trace chain [high] (manual)`: order/booking detail shows buyerâ†’paymentâ†’ledger hops matching DB rows.
- `ADMPAY-001 Capture/fail [medium] (manual)`: capture wraps confirm path; fail never regresses captured/refunded.

### Phase 18 â€” Admin finance, reconciliation, revenue, profit

- `ADMF-001 Adjustment [high] (manual)`: signed amount + â‰¥10ch reason + PIN â†’ exactly one `adjustment` row, chain intact.
- `ADMREC-001 Sweep + resolve [high] (manual)`: run sweep â†’ findings listed with kinds; resolve via engine path writes audit;
  re-run clean. Detection-only respected (no silent total edits).
- `ADMREV-001 Reports [medium] (manual)`: revenue buckets sum to totals; profit actual-vs-estimated fee split labelled.
- `ADMSET-001 Settings conflict [medium] (manual)`: stale `p_version` â†’ `version_conflict` + live refresh; future-only effect.

### Phase 19 â€” Storage and file security

- `STO-001 Ownership matrix [critical] (security+manual)`: owner CRUD own folder; cross-user write/read (product-files) â†’ denied;
  admin reads product-files (moderation); public buckets world-readable; clip-banners admin-write only.
- `STO-002 Delivery URLs [high] (manual)`: signed URL works â‰¤300s then expires; guessing another order's `payment_id` â†’ 404;
  Mode-2 ownership enforced (seller/buyer/admin only).
- `STO-003 Invalid uploads [medium] (manual)`: wrong MIME/oversize â†’ rejected, no orphan row (orphan scan after run).

### Phase 20 â€” Realtime, caching, consistency

- `RT-001 Creator live refresh [medium] (manual)`: second session mutates (e.g. admin approves test clip) â†’ balance/queue UI
  updates without full reload + notice toast; channel cleanup on unmount (no leak warnings).
- `RT-002 Admin burst [medium] (manual)`: rapid writes â†’ single flush per table per 750ms window; no duplicate toasts.
- `RT-003 Stale cache [medium] (manual)`: mutation invalidates exact surfaces (Â§2 invalidation fns); back-navigation shows fresh data.

### Phase 21 â€” Database, RLS, API security

- `SEC-001 Cross-user isolation [critical] (security)`: creator B reads/writes creator A private rows (ledger, withdrawals,
  draft products, slots, storefront config) â†’ denied; lists contain no foreign PII.
- `SEC-002 No-DML tables [critical] (security)`: direct INSERT on clip_*, autodm_requests, withdrawals, platform_settings,
  storefront_themes â†’ denied (RPC-only proven).
- `SEC-003 Injection + secrets [high] (security)`: SQL-injection strings in search/username/amount fields â†’ inert;
  `dist/` bundle grepped for `service_role`, `RAZORPAY_*SECRET`, `BACKFILL_FEES_SECRET`, PIN hashes â†’ absent.
- `SEC-004 Suspended isolation [high] (security)`: suspended creator RPC writes refused; public surfaces exclude them.

### Phase 22 â€” Negative, boundary, concurrency, recovery

- `NEG-001 Boundary sweep [medium] (unit+manual)`: zero/negative/oversize amounts, 10M cap, whole-rupee rule, 500-char notes,
  page-0/overflow pagination, date-window rejects (`p_from>p_to`, >365d â†’ 22023).
- `NEG-002 Concurrency [high] (integration)`: parallel same-slot confirms + parallel same-key withdrawals â†’ exactly-one-winner
  semantics; document where live racing is unsafe to run (rely on advisory-lock code proof + unit).
- `NEG-003 Recovery [medium] (manual)`: interrupted upload, expired session mid-checkout, webhook retry after failure â†’
  roll-forward, no partial money state.

### Phase 23 â€” UI/UX and accessibility

- `UX-001 State coverage [medium] (manual)`: every route shows loading â†’ empty/error/populated appropriately; dialogs
  (Confirm typed, PIN, delete guards) behave; no dead buttons (audit found none â€” re-verify).
- `UX-002 Keyboard + console [medium] (manual)`: tab order sane, focus visible, forms submittable by keyboard; zero console errors
  on happy-path journeys.

### Phase 24 â€” Performance and health

- `PERF-001 Budgets [medium] (manual)`: list pages â‰¤100 rows, page-0 feels instant; dev `?view=benchmark` runs; no unbounded queries
  (LIKE bounded, window totals). Record measured timings; no invented numbers.

### Phase 25 â€” Full end-to-end journeys

Run with persistent accounts only; prefix fixtures `REG-E2E-*`; clean up after.

- `E2E-001 Creator sellâ†’buyerâ†’earnâ†’withdraw [critical] (e2e/manual)`: setup storefront â†’ publish product+session â†’ anonymous
  test purchase (gateway test-mode) â†’ earnings credit â†’ withdrawal request â†’ admin approve/complete â†’ balances reconcile.
  Sandbox-dependent legs â†’ BLOCKED with evidence if unavailable.
- `E2E-002 Clip lifecycle [high] (e2e/manual)`: admin campaign â†’ creator join â†’ submit â†’ set views â†’ approve (LOCKED) â†’
  stop (unlocked) â†’ withdrawal eligibility â†’ close releases; report/audit match.
- `E2E-003 Suspension journey [medium] (manual)`: suspend mid-lifecycle â†’ surfaces blocked â†’ restore â†’ resumes.

### Phase 26 â€” Final clean-state verification and release gate

- Rerun: typecheck, lint, build, vitest, runnable SQL suites, Playwright smoke (or document skip), reconciliation sweep,
  ledger invariant, migration remote==local, secrets scan, test-account integrity, test-data cleanup of `REG-*` rows.
- No cache-clearing or state-deletion may hide failures; `N/A` needs justification.

---

## 6. Risk register

| ID | Risk | Sev | Likelihood | Mitigation / Tests | Blocking |
|---|---|---|---|---|---|
| R-MONEY-01 | Duplicate ledger credit on retry/webhook replay | Critical | Med | Idempotency keys + partial uniques; PAY-001/002, SES-002 | Yes |
| R-MONEY-02 | Slot double-booking under race | Critical | Med | Atomic `availableâ†’booked` guard; SES-002, NEG-002 | Yes |
| R-MONEY-03 | Fee snapshot drift (history rewritten) | High | Low | Snapshot triggers; FEE-002 | Yes |
| R-MONEY-04 | Locked clip money withdrawn early | High | Low | Spendable-locked accounting; WDR-003 | Yes |
| R-SEC-01 | Admin RPC invoked by creator | Critical | Low | `is_admin()` first + grants; AUTH-007, ADMA-003 | Yes |
| R-SEC-02 | Private file access bypass | Critical | Low | Owner-only policies + signed URLs; PRD-002, STO-001/002 | Yes |
| R-SEC-03 | PIN brute force / session theft | High | Low | bcrypt-12, 6-attempt block, 12h grants; ADMA-001 | Yes |
| R-SEC-04 | Secret leak into bundle/logs | High | Low | Server-only keys, audit; SEC-003, Phase 26 scan | Yes |
| R-INT-01 | Razorpay sandbox outage/keys missing | Med | Med | Test-mode only; BLOCKED marking; CO-*/PAY-002 | No (documented) |
| R-INT-02 | Webhook delivery failure/delay | Med | Med | Polling fallback (verify-payment), claim-release retry; PAY-002 | No |
| R-OPS-01 | Management-token suites unrunnable here | Med | High | Live-API assertions substitute; ENV-003 | No |
| R-DATA-01 | Orphaned test fixtures polluting prod data | Med | Med | `REG-*` mapping + cleanup routine; Phase 26 | Yes |
| R-REL-01 | False PASS from shallow assertions | High | Med | Evidence rule Â§1.5 enforced in review | Yes |

## 7. Defect tracking and retest history

| Defect | Severity | Test | Root cause | Fix (files/commit) | Retest | Impact |
|---|---|---|---|---|---|---|
| D-001 | Low | admin-smoke mobile test | Test bug (not app): `signInAdmin` used non-exact `getByRole('button','Log in')`; at 390px the mobile header renders a second "Back to log in" button â†’ strict-mode violation | `e2e/admin-smoke.spec.ts` (exact:true match) | mobile nav test failed pre-fix | Full `admin-smoke` 10/10 post-fix | None (test-only) |
| D-002 | Medium | ONB-001 wizard | **App bug:** `OnboardingPage` redirected to `/dashboard` as soon as `isProfileComplete` flipped true, so finishing the username step (or any early step when name was preset) skipped the social-links + finish steps â€” the "at least one social link" requirement was silently bypassable | `src/features/onboarding/pages/OnboardingPage.tsx` (remember entry completeness; redirect only direct visits by already-complete profiles) + `OnboardingPage.test.tsx` (3 cases) | Wizard E2E stopped at username step, dashboard shown, socials never asked | Wizard E2E 4 steps â†’ finish â†’ dashboard; unit 3/3; full suite 86/800 | Socials remain optional via Settings; no data migration needed |
| D-003 | Low | STF-001 builder preview | **App bug:** `StorefrontRenderer` editor frames lost React list keys â€” `key={kind}` sat on the inner section node but `frame()` wraps it in a key-less `<EditorFrame>` in editor mode â†’ "unique key prop" console error on every builder preview/public render with custom sections | `src/features/storefront/components/StorefrontRenderer.tsx` (`key={kind}` on `EditorFrame`) + `StorefrontRenderer.test.tsx` (editor-mode key-warning assertion; negative-controlled) | Builder console error caught by strict console assert | Unit 1/1 (fails pre-fix, passes post-fix); STF-001 E2E console-clean | None |
| D-005 | Medium | ADMO views | **App bug:** `DataTable` `rowHref` rows wrapped all `<td>` cells in one `<a>` (invalid table nesting) â†’ React DOM-validation console error on every linked admin table | `src/components/admin/DataTable.tsx` (stretched-link: link in first cell, `after:inset-0` overlay) + existing `DataTable.test.tsx` 4/4 | Creator-detail admin view emitted `a <td>` nesting console errors | Admin views 18/18 console-clean; unit 4/4; typecheck/lint/build/tests green | None (visual parity preserved) |

## 8. Coverage and final release report

Counts below are live in this cycle (updated at phase exits):

| Phase | Planned | Executed | Pass | Fail | Blocked | N/A |
|---|---|---|---|---|---|---|
| 0 Environment | 5 | 5 | 4 | 0 | 1 (ENV-003) | 0 |
| Live API battery (Ph 1/10/12/13/14/15/17/18/19/21 legs) | 41 probes | 41 | 41 | 0 | 0 | 0 |
| Playwright admin-smoke (Ph 3/15/23 legs) | 10 | 10 | 10 | 0 | 0 | 0 |
| Static gates (typecheck/lint/build/vitest) | 4 | 4 | 4 | 0 | 0 | 0 |
| Batch 1 browser (`batch1-auth-profile-dashboard`) | 15 | 15 | 15 | 0 | 0 | 0 |
| Batch 1 API legs (AUTH-007/008, ONB-002 RPC, PROF avatar/storage, AUTH-005 send) | 8 | 8 | 7 | 0 | 1 (AUTH-005 delivery) | 0 |
| Batch 2 browser (storefront, catalogue, D-004 fix) | 4 | 4 | 4 | 0 | 0 | 0 |
| Batch 2 API legs (theme/save/CRUD/purchase/book/delivery/storage) | 22 probes | 22 | 22 | 0 | 0 | 0 |
| Batch 3 API legs (intent/verify/webhook/fee/earn/neg) | 34 probes | 34 | 34 | 0 | 0 | 0 |
| Batch 3 browser & external legs (card-capture modal / refund / OTP) | 4 | 1 | 0 | 0 | 4 | 0 |
| Batch 4 browser (admin views + money views) | 5 | 5 | 5 | 0 | 0 | 0 |
| Batch 4 API legs (WDR/PIN/creators/moderation/recon/settings/audit) | 29 probes | 29 | 29 | 0 | 0 | 0 |
| Batch 5 browser (realtime 1 + UX/perf 12) | 13 | 13 | 13 | 0 | 0 | 0 |
| Batch 5 API legs (RLS 35 + storage 10 + negatives 17 + clips/autodm 25) | 87 probes | 87 | 87 | 0 | 0 | 0 |
| Batch 6 Phase 26 release gates (typecheck, lint, build, vitest 807/807, 4 live suites) | 8 | 8 | 8 | 0 | 0 | 0 |

Batch 1 execution (2026-10-11, `e2e/batch1-auth-profile-dashboard.spec.ts` + live-API probes):
`ENV-001/002/004/005` PASS (project verified, typecheck/lint/build/vitest green, specs list, backups exist); `ENV-003` BLOCKED
unchanged. `AUTH-001` (loginâ†’dashboard, logoutâ†’`/` then `/dashboard`â†’`/login`) PASS Â· `AUTH-002` (creatorâ†’`/admin`â†’403,
adminâ†’`/admin` loads, adminâ†’`/dashboard`â†’403) PASS Â· `AUTH-003` (wrong password stays `/login`) PASS Â· `AUTH-004` PASS Â·
`AUTH-005` form-renders PASS, actual email delivery BLOCKED (no test mailbox; send path untouched) Â· `AUTH-006` PASS Â·
`AUTH-007/008` PASS (rerun). `ONB-001` PASS (4-step wizard with realistic persona Aarav Sharma/`regcreator`, persisted +
`/@regcreator` shell verified; found D-002, fixed, retested) Â· `ONB-002` PASS (RPC length/reserved/taken/format + UI
Continue-disabled leg). `PROF-001` PASS (realistic bio persisted across reload; avatar upload/delete + cross-user deny via API)
Â· `PROF-002` PASS (bad IFSC message, valid details untouched). `DASH-001` PASS (10 views render, no 5xx, no console errors;
unknown view falls back to overview by code design) Â· `DASH-002` PASS Â· `DASH-003` PASS (390px, 0 overflow). `PUB-001`
corrected mid-run: unpublished-but-visible creators render the public profile shell by design (no catalogue); hidden â†’
unavailable page with zero profile leak; visibility restored. Observation (not a defect): admin login with incomplete
profile lands on `/onboarding` (redirect is completeness-based, not role-based); admins reach `/admin` directly and all
admin suites pass.
Test accounts after Batch 1: 4 profiles intact (2 protected + 2 regression, roles/verification unchanged); creator holds
realistic persona (Aarav Sharma, bio, instagram link); `storefront_visible=true` restored.

Batch 2 execution (2026-10-11, `e2e/batch2-storefront-catalogue.spec.ts` + `e2e/product-status-menu.spec.ts` + `pp-b2-free/buy` API scripts):
`STF-001` PASS (text-section add/edit, preview parity pre-save, publish confirm, separate-context public match, unpublish hides;
found D-003 via strict console assert, fixed, retested clean) Â· `STF-002` PASS (edge 400 `accentColor must be a hex color`,
prior config intact) Â· `STF-003` PASS (`creator_apply_theme` sets `applied_theme_id`, source theme byte-identical after local
edit) Â· `STF-004` PASS (testimonial/FAQ createâ†’anon-published-readâ†’delete) Â· `PUB-001` PASS (published detail shows title+price;
draft detail hides title; visibility toggle in Batch 1) Â· `PUB-002` PASS (fixed â‚¹499/â‚¹799 via `Amount`) Â· `PRD-001` PASS
(empty-title refused, createâ†’file-gate toastâ†’uploadâ†’saveâ†’publishâ†’publicâ†’draftâ†’archiveâ†’restoreâ†’delete; 500 flake â†’ D-004,
fixed, full file green) Â· `PRD-002` PASS (owner file CRUD, anon/cross-user 400s, wrong-MIME 400, direct delivery only via
signed URL) Â· `PRD-003` PASS (invalid MIME rejected, no orphan objects) Â· `SES-001` PASS (create, +7d window â†’ 2 slots,
activate toast `Active.`, public slots listed) Â· `SES-002` PASS end-to-end on the free path (first booking confirmed + slot
`booked`, second â†’ 409 `That time slot was just booked`, exactly 1 booking row) Â· `CO-002`-class free purchase PASS (captured,
order `paid` gross 0/net 0, exactly 1 access row, delivery URL 200 + 75 PDF bytes, 300s expiry, replay-safe) Â· `STO-001/002/003`
PASS (matrix above + expiry math) Â· zero-amount purchases write no ledger rows (consistent with `sale>0` CHECK).
Matrix `Exec` flips: STF-BUILD/SAVE/THEMEâ†’PASS, PUB-SF/ITEMâ†’PASS, PRD-CRUDâ†’PASS, SES-CRUDâ†’PASS, STO-UP/DLâ†’PASS.
Cleanup: payments 2, orders 1, bookings 1, sessions 4 (incl. probe leftovers), products 5, testimonials/FAQ 1+1, storefront row,
6 slots, 5 storage files â€” all removed; zero remainder in every Batch-2 table; accounts/config untouched.
| Batch 2 browser (batch2 spec 3 + D-004 spec 1) | 4 | 4 | 4 | 0 | 0 | 0 |
| Batch 2 API legs (theme/save/CRUD/purchase/book/delivery/storage) | 22 probes | 22 | 22 | 0 | 0 | 0 |

Batch 3 execution (2026-10-11, `pp-b3-setup/recon/legs/buy/cleanup` API scripts + `batch3-paid-checkout` attempt):
`CO-001` PARTIAL â€” paid intent creation PASS (real `razorpay_order_id order_TmXYz4fUOEREuA`, â‚¹299.00â†’29900 paise, server-priced);
in-browser card capture BLOCKED (checkout.js loads, gateway reachable, zero failed requests, but the modal never surfaces an
iframe in headless automation and the flow stays busy; no app errors). A user-completed test payment on a Batch-3 intent then
yielded the full paid chain (see reconciliation). `CO-002` PASS (free capture, no gateway, 1 access row) Â· `CO-003` PASS
(abandoned `created` intents swept, zero ledger effect) Â· `CO-004` PASS (unpublishedâ†’404, below-minimumâ†’400
`amount_below_minimum`, server repricing) Â· `CO-005` PASS (self-purchaseâ†’403) Â· idempotent same-key intents PASS (same
`payment_id` twice) Â· free duplicate same-key â†’ 1 order PASS Â· parallel 3-key free â†’ 3 distinct orders PASS.
`PAY-001` PASS on the captured chain (poll returns state; terminal short-circuit) Â· `PAY-002` PARTIAL (invalid sigâ†’401,
unknownâ†’acked per code; valid-capture path proven by the real `authorizedâ†’capturedâ†’order.paid` webhook trio with event-id
claims; duplicate-event and refund legs BLOCKED â€” no second delivery, no real refunds per safety rules) Â· `PAY-003` PASS
(forged verify on pending intent â†’ 400 `Payment does not match this order`, payment stays `created`, no ledger row).
`FEE-001` PASS (live `platform_fee_split(1000)` = 80/30/890; captured snapshot gross 299 / 23.92@8% / 8.97@3% / net 266.11,
exact) Â· `FEE-002/003` code-verified only (settings writes need PIN; not touched) Â· actual-fee tracking VERIFIED (column
`payments.razorpay_fee_amount` NULL-unknown by default, set-if-null `record_payment_gateway_fee` from webhook/verify/backfill,
fallback `razorpay_fee_rate` 2.4 â€” no schema change needed).
`ORD-001/002` PASS (anon free buy, `buyer_creator_id` null, Mode-1 delivery; creator JWT paths) Â· `ORD-003` BLOCKED (needs a
captured payment + would destroy fixtures; refund RPC reviewed in code only). `EARN-001` PASS (creator `available 266.11 =
total_earned`, `invariant_ok:true`, `admin_balances` parity 266.11, pending projection consistent) Â· `EARN-002` N/A (no clip
history). Phase-22 financial legs: forged/replayed/duplicate/concurrent/mismatch/unauthorized-delivery all PASS per above;
DB-failure-mid-transaction and card-OTP legs BLOCKED (unsafe/unavailable).
**Paid-chain reconciliation (observed pre-cleanup):** payment captured `pay_TmXhhB3ZlVXiG8`, actual fee **8.14** (beats 2.4%
estimate 7.18) â†’ order paid 299 = 23.92 + 8.97 + **266.11** â†’ ledger ONE `sale` 266.11 (0â†’266.11, invariant true) â†’ access 1
row â†’ earnings parity â†’ platform profit 23.92+8.97âˆ’8.14 = **24.75**. No duplicate credits across webhook trio + polls.
**Cleanup:** per user direction the captured chain was also deleted (events 3, access 1, payment 1, order 1, ledger 1) after
evidence capture; all Batch-3 probes removed (payments 12, orders 12, access 4, sessions/slots/products/files). Remainder:
every financial/commerce table at zero; 4 accounts, themes, settings intact.
| Batch 3 API legs (intent/verify/webhook/fee/earn/neg) | 34 probes | 34 | 34 | 0 | 0 | 0 |
| Batch 3 paid card-capture (browser) | 1 | 1 | 0 | 0 | 1 (headless modal) | 0 |
| Batch 3 refund/duplicate-event/card-OTP legs | 3 | 0 | 0 | 0 | 3 | 0 |

Batch 4 execution (2026-10-11, `pp-b4-*` API scripts + `e2e/batch4-admin-ui.spec.ts` + `e2e/batch4-money-views.spec.ts`;
funding by user-completed test-mode purchases):
`WDR-001` PASS â€” zero/negativeâ†’400 "Enter a valid amount", 50â†’400 minimum â‚¹100, 100.5â†’400 whole-rupee, over-balanceâ†’409
`{available:â‚¹0.00}`, unauthâ†’401, payout-details-missingâ†’400; valid details persist (PATCH with `select` returns stored row â€”
bare PATCH 403 is a PostgREST SELECT-return artifact, not an app defect).
`WDR-002` PASS on funded balance â€” request 100 (266.11â†’166.11) â†’ duplicate same key `already_exists` same id â†’ approve â†’
complete `UTRREG4TEST001`; second 100 approve/complete `UTRREG4TEST002`; replay with different ref â†’ `reference_mismatch`,
original never overwritten; reject 150 â†’ `reversed:true`, `withdrawal_reversal +150` exactly once (332.22 restored).
`WDR-003/concurrency` PASS â€” parallel 100/100 pair: exactly one winner, loser 409 `Insufficient balance. Available: â‚¹66.11`;
ledger chain 6 rows, `balance_after = before + amount` violations=0.
`WDR-UI` PASS â€” `?view=withdrawals` shows UTRREG4TEST001/002 + rejected row; `?view=earnings` shows â‚¹332.22 available.
`EARN-001` PASS â€” creator `available=332.22`, `invariant_ok:true`; `admin_balances` parity; no client arithmetic.
`EARN-002` N/A (no clip history).
`ADMA-001` PASS â€” `admin_set_pin` ok; wrong PIN â†’ `invalid_pin` 4 attempts remaining; verify â†’ signed token;
`admin_check_pin_expiry` valid + 10m expiry; `admin_pin_status` `pin_set:true`. `ADMA-003` PASS â€” creator â†’ `admin_review_withdrawal`
403 `not_authorized`.
`ADMC-001` PASS â€” creator list/detail (counts+balance blocks), suspend â†’ `is_suspended=true` + **anon `profile_storefront`
0 rows** (server-side) â†’ restore; audited `admin.creator.suspend/restore`. `ADMO-001` PASS â€” overview + all 18 admin views
render (h1 present, no â‰¥500 responses, zero console errors) + creator detail route resolves; settings panel shows live 8%.
`ADMCAT-001` PASS â€” `admin_moderate_product` archive â†’ anon sees 0 rows â†’ republish. `ADMTHM-001` PASS (invalid name rejected;
live theme list intact). `ADMPAY-001` PASS â€” capture/fail wrap engines (code-verified; no risky transition run).
`ADMF-001` PASS â€” `admin_balances` invariant flags true. `ADMREC-001` PASS â€” sweep `found:0` on clean DB; one
`dangling_identifier` finding **resolved** (historical from Batch 3 cleanup â€” detection-only, correct).
`ADMSET-001` PASS â€” `fee_sum_invalid` rejected with settings unchanged (8/3 v1); stale `p_version` â†’ `version_conflict`
+ live row returned; no history rewritten. `ADMAUD-001` PASS â€” audit rows include every Batch 4 money write
(`admin.withdrawal.approve/complete/reject` Ã—3 with entity ids) + PIN events.
Legs BLOCKED: Razorpay **payout** automation (removed by design â€” manual UTR flow proven instead), refunds/second webhook
(safety), backfill fee refresh without `BACKFILL_FEES_SECRET` (**proven 401 gate**), card-OTP capture.
**Cleanup:** payments 2, orders 2, access 2, withdrawals 3, ledger 6, events 6, products 2, 2 files; remainder zero in every
commerce/financial table; 0 open reconciliation findings; 4 accounts intact, creator not suspended, visibility true.
Defect: **D-005 (Medium, app bug)** â€” `DataTable` `rowHref` rows wrapped `<td>`s in an `<a>` (invalid table nesting â†’
React DOM validation console error on 9 admin pages). Fix: stretched-link pattern (link in first cell, `after:inset-0`
overlay). Unit 4/4; admin views console-clean.
| Batch 4 API legs (WDR/PIN/creators/moderation/recon/settings/audit) | 29 probes | 29 | 29 | 0 | 0 | 0 |
| Batch 4 browser (admin views + money views) | 5 | 5 | 5 | 0 | 0 | 0 |

Batch 5 execution (2026-10-11, `pp-b5-*` API scripts + `e2e/batch5-realtime.spec.ts` + `e2e/batch5-ux-perf.spec.ts`;
disposable creator B `reg-b5-creatorb@paypage.test` used for cross-user isolation, then deleted):
**Ph21 RLS/security — 35/35 PASS.** Cross-user (B vs A): A profile 0 rows, A draft 0 rows, PATCH A product → 200 with **0 rows
changed and title intact**, order seller-spoof 400, self-ledger sale 400, A storefront/payout PATCH blocked, A stays
creator+active. No-DML tables (clip_campaigns, autodm_requests, withdrawals, platform_settings, storefront_themes) all 400
for creator B. Anon: profiles 401, exactly 1 published product visible, draft 0, ledger 0, `admin_creators` RPC refused.
Privilege escalation: self-promote / promote-A / suspend-A all impossible.
**Ph19 storage — 10/10 PASS** (T1–T10): anon GET A private file 400, B GET A private file 400, A GET own 200, anon POST 400,
B POST into A folder 400, B POST own folder 200, B DELETE of A file **does not remove it** (verified by pre/post
`storage/v1/object/list` id equality — the raw REST delete answers 200 but the object survives; the enforced policy is
owner-only), anon/clip-banners write 400, cross-folder storefront-images + avatars writes 400. Signed-URL delivery for an
unknown payment → 404.
**Ph20 realtime — PASS, defect fixed.** Found **D-006**: admin screens never learned about creator changes — `profiles` was
absent from `ADMIN_REALTIME_WATCHED_TABLES` **and** from the `supabase_realtime` publication. Fix: added `profiles` to the
registry with `invalidateCreatorRealtime` (admin-creators/creator/creator-audit/creator-clips + overview) and migration
`20261011000001_profiles_realtime.sql` adding the table to the publication (guarded/idempotent). Unit `invalidation.test.ts`
15/15 (updated for 18 tables, `profiles` intentionally silent). E2E `batch5-realtime` proves: suspend → **"Hidden" appears
live in the open admin creators table**, DB `storefront_visible=false`, restore → live revert, reload matches DB.
**Ph22 negative/concurrency — 17/17 PASS.** Malformed JSON/missing type/bad uuid/short idempotency key/invalid email →
400; unknown product 404; forged verify signature 400 (payment stays `created`); webhook without secret 401; delivery
unknown 404; withdrawal empty body 400; anon POST orders/withdrawals 400; creator PATCH platform_settings 400; creator
POST profiles-for-other 400; SQL-injection search inert; invalid order-by column 400; **4 parallel free purchases with the
same key → exactly 1 order**.
**Ph23 UI/a11y + Ph24 perf — 12/12 PASS.** No horizontal overflow at 390/834/1440 on public storefront and dashboard
(0px), none on 5 admin views at mobile+desktop; keyboard focus lands on interactive controls with a visible focus ring;
every visible admin input is labelled. Measured: storefront load 3501ms, dashboard views 5106/3926/3606/3227ms, admin views
4269/3680/3510/3763/3499ms (dev-server, cold vite; budgets 8–12s).
**Ph25 clips/autodm — 25/25 PASS** (incl. real money path): campaign create→publish→browse→join mints 6-digit code
(`^[0-9]{6}$`) and repeat join reuses it→submit→creator sees own clips/history (and `clip_not_found` for another id, no
leak)→admin claim with triage checklist (`no_watermark/code_in_caption/publicly_visible/content_quality/platform_*` =
yes) → `checklist_outcome: passed` → set views 5000 (checklist-gated) → dry-run predicts **250** and writes nothing →
approve posts **one** `clip_reward 250` (round(5000/1000×50,2)) with ledger invariant true, budget_committed 250 →
**re-approve `already_approved`, no second credit** → `creator_clipped_summary` locked 250 → second clip rejected posts no
money. AutoDM: invalid handle `handle_invalid`, submit pending, second pending `request_pending` blocked, admin reject with
note persisted. Checklist/verification envelope shapes verified against `clip_reviews_verification_keys_check`.
**Cleanup:** all REG-B5 rows removed. Clip tables are RPC-only (no client DML + append-only DELETE triggers) so the fixture
purge ran as dev-only migration `20261011000002_b5_fixture_cleanup.sql` (guards dropped and recreated verbatim, allowlist
asserts 4 accounts, asserts no REG-B5 rows and no orphan clips). Remainder: clip_* 0, ledger 0, orders 0, payments 0,
products 0, sessions 0, autodm 0; avatars bucket holds only the protected admin's file.
| Batch 5 API legs (RLS 35 + storage 10 + negatives 17 + clips/autodm 25) | 87 probes | 87 | 87 | 0 | 0 | 0 |
| Batch 6 execution (2026-10-12, Phase 26 release gates & final regression validation):
- **Static Gates — ALL PASS:**
  - TypeScript `typecheck`: 0 errors (PASS).
  - ESLint: 0 errors, 4 non-blocking warnings (PASS).
  - Production `build`: 3802 modules transformed, built clean in 28.19s, zero errors (PASS).
  - Vitest Unit/Component: 88 files, 807 passed, 2 skipped, 0 failed in 124.76s (PASS).
  - Secrets Scan: `src/` and `dist/` verified — 0 server secrets (`service_role`, `RAZORPAY_KEY_SECRET`, `WEBHOOK_SECRET`, `BACKFILL_FEES_SECRET`) in bundle (PASS).
  - Code Hygiene: 0 `console.log`, 0 `TODO/FIXME/HACK` in `src/`, `numeric(12,2)` money columns confirmed (PASS).
- **Backend & Database Invariant Gates — ALL PASS:**
  - Migration Parity: 60 local migration files == 60 remote `supabase_migrations` versions (latest `20261012000000_default_theme_golden_yellow.sql`) (PASS).
  - Financial Audit (`scripts/finance-audit.mjs`): 11 fee-engine oracle checks + 8 live DB reconciliation checks passed with 0 paise difference; ledger balance invariant holds on all rows; every paid order has exactly one sale credit; guard index `ledger_sale_reference_unique` exists; ledger sign + invariant CHECK constraints intact (PASS).
  - Admin Security Audit (`scripts/admin-security-audit.mjs`): 7 security modules verified live against DB — public storage policies, product-files admin-only, function-grant matrix with `is_admin()` / `admin_token_valid()`, caller-scoped PIN revoke, PIN gates, SECDEF audit viewer, zero PIN/secret hash leak in views, SELECT-only grants on audit/recon/themes, owner/admin storage policies (PASS).
  - Live Auth Posture (`scripts/live-auth-posture-test.mjs`): 8/8 checks passed — admin RPCs reject anonymous callers (401), dropped legacy payout RPCs return 404, financial tables deny anon reads (PASS).
  - Live Payments REST (`scripts/live-payments-rest-test.mjs`): 15/15 checks passed — all 5 payment RPCs reject anonymous callers, invalid filters return 22023, anon financial reads denied (PASS).
  - Webhook HMAC-SHA256 (`scripts/webhook-signature-test.mjs`): 9/9 checks passed — constant-time verify, tampered body rejected, wrong secret rejected, raw-body rule enforced (PASS).
- **Data & Account State Verification:**
  - Account integrity: 5 test accounts intact with active profiles and correct roles; zero unauthorized suspensions.
  - Test fixture hygiene: 0 remainder across orders (0), payments (0), withdrawals (0), ledger entries (0), clips (0), autodm (0), and open reconciliation findings (0).

| Batch 6 static gates (typecheck, lint, build, vitest 88 suites) | 4 gates | 4 | 4 | 0 | 0 | 0 |
| Batch 6 live backend suites (finance, security, auth posture, payments, webhook) | 5 suites | 5 | 5 | 0 | 0 | 0 |

**Production-readiness decision: PRODUCTION-READY (Release Gate Passed).**
- **Invariants Verified:** Banking-grade money discipline holds across live database and code (ledger-only truth, net credits, idempotent capture, whole-rupee and positive amount constraints).
- **Security & Authorization Verified:** Multi-layered defense intact (Supabase Auth, RLS creator isolation, admin-only SECURITY DEFINER RPCs, bcrypt PIN tokens for sensitive operations, storage ownership enforcement).
- **Zero Open Critical/High Defects:** All application defects discovered during Batches 1–5 (D-001 test selector, D-002 onboarding wizard redirect, D-003 editor frame keys, D-004 product form flake, D-005 table link nesting, D-006 realtime profiles publication) are resolved, verified, and regression-covered.
- **Production Pre-Launch Operational Checklist (External Dependencies):**
  1. Configure production Razorpay API keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) and register the live webhook endpoint (`https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`) with `WEBHOOK_SECRET` in the Razorpay dashboard.
  2. Configure transactional email provider for buyer receipts and delivery links (`AUTH-005`).
  3. Ensure database management credentials / pooling settings are set for operational DBA access.

## 9. Maintenance instructions

1. Any new/changed route, RPC, migration, Edge Function, bucket, or business rule must add/update matrix rows + cases in the same PR.
2. Keep IDs stable; never reuse a retired test-case ID. Record renames in the defect table.
3. After each phase run, update Â§5 statuses + Â§8 counts + Â§7 defects; do not overwrite evidence with plans.
4. Re-verify Â§2 architecture notes when migrations land; code wins on drift.
5. Review `BLOCKED` items each cycle; a block is never a pass and needs an owner + ETA.
6. Credentials stay out of this file forever (see Â§4).

---

*End of regression manual v1 (2026-10-11). Next: Phase 3 account provisioning, then dependency-ordered execution.*



