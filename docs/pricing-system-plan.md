# PayPage — Pricing System (Products + Sessions): Design & Implementation Plan

Status: in progress. Every phase below is executed sequentially; checkboxes are
ticked as the work lands.

## 0. Findings from the existing codebase (drives the design)

| Concern | Current state | Consequence |
| --- | --- | --- |
| `products.price` / `sessions.price` | `numeric(12,2) not null check (price >= 0)`, read by ~8 select strings, admin catalogue RPCs, storefront, checkout | **Keep** as the canonical *fixed* price column. It is deeply integrated; replacing it would churn every RPC signature for no gain. |
| Existing rows | All rows were created from a single `price` | Safe to backfill as `pricing_type='fixed'`. |
| `create-checkout-intent` | `if (!(item.price > 0)) → 'not available'` | **₹0 cannot be purchased at all today.** The free path does not exist. |
| `CheckoutPage` | `canPay = isRazorpayConfigured && item.price > 0` | Same gap on the client. |
| `StorefrontSessionCard` | Already renders a `Free` pill when `price === 0` | Display for free sessions exists; the *purchase* path does not. |
| `platform_fee_split(numeric)` | Server-authoritative split, already correct for `0` (all zeros, current rates + version) | **Reuse as-is.** No fee-engine changes needed. |
| `confirm_payment_capture` | Single atomic path: order paid / slot lock / access row / NET ledger | Free completion mirrors this exactly, minus the Razorpay ids and minus the zero-value ledger credit. |
| Creator writes | Direct table writes guarded by RLS (`init.sql` policies) | Keep. Pricing invariants are enforced by DB CHECK constraints (server-side), not by the form. |
| Admin writes | Guarded RPCs (`admin_moderate_product/session`), PIN + audit | Pricing is **read-only** for admin — no new admin write path. |
| Invalidation | `invalidateCatalogue*` already fans out to `['products']`, `['sessions']`, `['storefront']`, `['storefront-header']`, `['public-*']`, `['admin-product*']`, `['admin-session*']`, `['admin-overview']` | **Extend nothing** — reuse the existing registry. |
| Realtime | `products`, `sessions` already in `ADMIN_REALTIME_WATCHED_TABLES` + `supabase_realtime` | Already covered. |

### Schema decision

Keep `price` as the fixed-price column. Add to **both** `products` and `sessions`:

- `pricing_type text not null default 'fixed' check (pricing_type in ('fixed','customer_decides'))`
- `minimum_price numeric(12,2)` (nullable)
- `suggested_price numeric(12,2)` (nullable)

Invariants (CHECK constraints, so they hold for *every* writer including raw SQL):

```
price >= 0                              (already exists)
minimum_price   IS NULL OR >= 0
suggested_price IS NULL OR >= 0
pricing_type = 'fixed'            -> minimum_price IS NULL AND suggested_price IS NULL
pricing_type = 'customer_decides' -> minimum_price IS NOT NULL
                                 -> suggested_price IS NULL OR suggested_price >= minimum_price
```

Transaction snapshot on **both** `orders` and `bookings` (mirrors the existing
explicit fee-snapshot style — no jsonb, so admin lists can filter/sort):

- `pricing_type text not null default 'fixed'`
- `priced_fixed_amount numeric(12,2)` — configured fixed price at purchase
- `priced_minimum_amount numeric(12,2)` — configured minimum at purchase
- `priced_suggested_amount numeric(12,2)` — configured suggestion at purchase (nullable)
- `customer_selected_amount numeric(12,2)` — customer's own choice
- `is_free boolean not null default false`

Snapshot invariants:

```
gross_amount >= 0                                            (already exists)
fixed           -> priced_minimum_amount IS NULL
                  AND priced_suggested_amount IS NULL
                  AND customer_selected_amount IS NULL
customer_decides -> priced_fixed_amount IS NULL
                  AND priced_minimum_amount IS NOT NULL
                  AND customer_selected_amount IS NOT NULL
                  AND customer_selected_amount >= priced_minimum_amount
                  AND gross_amount = customer_selected_amount
is_free = (gross_amount = 0)
```

Backfill for existing rows (no customer-facing price changes, no recalculation
of historical amounts):

```
pricing_type           := 'fixed'
priced_fixed_amount    := gross_amount
priced_minimum_amount  := null
priced_suggested_amount:= null
customer_selected_amount := null
is_free                := (gross_amount = 0)
```

### Pricing modes

**fixed** — customer pays exactly `price`. `0` means FREE.
**customer_decides** — `minimum_price` required, `suggested_price` optional and
`>= minimum_price`. Customer pays `>= minimum_price`. `minimum_price = 0`
means free-to-pay-what-you-want; a customer may then choose `0` (FREE).

---

## Phase 1 — Shared TypeScript pricing domain

- [x] 1.1 `src/lib/pricing.ts` — the single shared pricing domain:
  `PricingType`, `PricingConfig`, `validatePricingConfig()`,
  `getFixedPrice()`, `getMinimumPrice()`, `getSuggestedPrice()`,
  `isFreePricing()`, `getDisplayPrice()`, `getCheckoutAmount()`,
  `formatPricingLabel()`, `payWhatYouLikePresets()`, money helpers.
- [x] 1.2 Integer-paise money helpers so no financial value ever goes through
  float arithmetic (`toPaise`/`fromPaise` reused from `src/lib/fee.ts`).
- [x] 1.3 `src/lib/pricing.test.ts` — every validation example from §25 of the brief.

## Phase 2 — Database migration (pricing columns + snapshot columns)

- [x] 2.1 `supabase/migrations/20260930000004_pricing_model.sql`:
  add the 3 columns to `products` and `sessions`, backfill, add CHECK constraints.
- [x] 2.2 Add the 6 snapshot columns to `orders` and `bookings`, backfill from
  `gross_amount`, add CHECK constraints + `is_free`.
- [x] 2.3 `public.resolve_pricing_charge(...)` — **centralized server-side pricing
  validation**: returns the authoritative charge amount, rejects on invalid input
  (`invalid_pricing_type`, `amount_below_minimum`, `negative_amount`,
  `amount_required`, `amount_exceeds_maximum`, ...).
- [x] 2.4 `public.confirm_free_purchase(p_payment_id uuid)` — the free
  completion path (mirrors `confirm_payment_capture`, minus Razorpay, minus the
  zero-value ledger credit).
- [x] 2.5 `apply_pricing_snapshot()` BEFORE INSERT (derives the snapshot from the
  catalogue and rejects a mismatched gross) + `protect_pricing_snapshot()`
  BEFORE UPDATE (the snapshot and `gross_amount` are immutable). Grants/revokes
  and comments on every new object.
- [x] 2.6 `supabase/migrations/20260930000005_reconciliation_free_exempt.sql` —
  re-create `admin_run_reconciliation` with a one-line exemption so a free
  purchase never raises a false `capture_coverage` finding.
- [x] 2.7 Applied to the hosted PayPage project via `supabase db push`. Verified
  live: every existing product/session is `pricing_type='fixed'` with
  `minimum_price`/`suggested_price` NULL and **unchanged** prices.

## Phase 3 — Server-side payment paths

- [x] 3.1 `supabase/functions/_shared/pricing.ts` — one resolver shared by the
  edge functions so products and sessions cannot diverge. Numeric values cross the
  wire as strings; `resolvePricingCharge` delegates to the SQL resolver and
  **fails closed** rather than guessing.
- [x] 3.2 `create-checkout-intent` — reads pricing fields, resolves the amount
  server-side, ignores any client amount for `fixed`, validates `>= minimum` for
  `customer_decides`, routes ₹0 to the free path (`free_checkout_required`), and
  reports `pricing_changed` when a stale intent's amount no longer matches.
- [x] 3.3 New `supabase/functions/complete-free-purchase/index.ts` — the
  server-side free flow. Never creates a Razorpay order and never requires a
  Razorpay key. Idempotent per key; rolls a half-created attempt forward; rejects
  any non-free item so it cannot be used to bypass payment.
- [x] 3.4 `verify-payment` — exposes `is_free` so the client can render a "Free"
  receipt; a free payment is already `captured` so polling short-circuits.
- [x] 3.5 `razorpay-webhook` — verified unaffected: it resolves payments by
  `razorpay_order_id`, which is NULL on every free payment, so a gateway event
  can never match one.
- [x] 3.6 Reconciliation — exemption shipped in migration `...0005`.
- [x] 3.7 Deployed both functions. Live smoke test proves the server chain:
  a ₹199 fixed product is rejected by the free endpoint, and a client-sent
  `amount: 1` is ignored for a fixed item (still resolves to ₹199).

## Phase 4 — Frontend pricing domain integration

- [x] 4.1 Add pricing fields to `Product`, `Session`, `StorefrontProduct`,
  `StorefrontSession`, `Order`, `Booking`, `CheckoutItemSummary`,
  `CheckoutIntent`, `AdminProduct`, `AdminSession`, `AdminProductDetail`,
  `AdminSessionDetail`, `AdminOrder`, `AdminBooking`.
- [x] 4.2 Update every `.select(...)` string that must carry the pricing fields.
  Centralised as `STOREFRONT_PRODUCT_COLUMNS`, `STOREFRONT_SESSION_COLUMNS`,
  `CHECKOUT_PRODUCT_COLUMNS` and `CHECKOUT_SESSION_COLUMNS` in `api.ts` so the
  storefront and checkout reads cannot drift apart.
- [x] 4.3 `src/components/ui/PricingLabel.tsx` — the ONE display renderer.
- [x] 4.4 `src/components/ui/PricingFields.tsx` — the ONE creator editor.
- [x] 4.5 `src/components/ui/PayWhatYouLikeField.tsx` — the ONE customer selector.
- [x] 4.6 Migration `...0006_admin_pricing_columns.sql` republishes the eight
  Admin catalogue/commerce RPCs with the pricing columns, so the declared TS
  types are not a promise the wire does not keep. It also fixes a real bug: the
  Admin product price filter bound `products.price`, which is forced to 0 for
  every `customer_decides` row, so "min ₹199" matched every pay-what-you-like
  product. It now bounds `public.effective_listing_price(...)` — the fixed price,
  or the `customer_decides` minimum.

## Phase 5 — Creator product + session UI

- [x] 5.1 `productForm.ts` — `pricing_type` + `fixed_price` / `minimum_price` /
  `suggested_price` strings in, typed pricing columns out. `price` keeps its
  meaning (the fixed amount) and is forced to 0 for `customer_decides` so the DB
  CHECK is satisfied by construction. Zero is a valid fixed price, so the old
  "Price must be greater than ₹0" rule is gone.
- [x] 5.2 `sessionForm.ts` — reuses the same pricing validation via
  `validatePricingFields`, not a copy. `parsePrice` is deleted; the session form
  no longer imports from the product feature.
- [x] 5.3/5.4 `/dashboard/products/new|edit` and `/dashboard/sessions/new|edit`
  all render the same `<PricingFields>` selector. No per-page pricing UI.
- [x] 5.5 `ProductRow` / `SessionRow` — `<PricingLabel>`; no `.price` or
  `<Amount>` render is left in either feature.

## Phase 6 — Storefront (public + builder preview)

- [ ] 6.1 `StorefrontDigitalProductCard`, `StorefrontSessionCard`.
- [ ] 6.2 Public `ProductDetailPage`, `SessionDetailPage`.
- [ ] 6.3 Storefront editor preview reuses the same renderer (no second one).

## Phase 7 — Checkout + "pay what you like"

- [ ] 7.1 `fetchCheckoutItem` carries the pricing config.
- [ ] 7.2 `CheckoutPage` — selector for `customer_decides`, free path for `₹0`,
  idempotency scope includes the selected amount.
- [ ] 7.3 `OrderSummaryCard` shows the pricing mode + final amount.
- [ ] 7.4 Success/failure pages for the free flow.

## Phase 8 — Admin

- [ ] 8.1 `admin_products` / `admin_product` / `admin_sessions` /
  `admin_session` — pricing fields in the payload; price filter matches fixed
  price, or minimum for `customer_decides`.
- [ ] 8.2 Admin `ProductsPage` / `SessionsPage` — pricing column + filters.
- [ ] 8.3 Admin `ProductDetailPage` / `SessionDetailPage`.
- [ ] 8.4 `admin_order` / `admin_booking` — snapshot pricing metadata.
- [ ] 8.5 Admin `OrdersPage` / `BookingsPage` + detail pages.

## Phase 9 — Creator dashboard money surfaces

- [ ] 9.1 Orders / Bookings lists and cards.
- [ ] 9.2 `SaleBreakdown`, Earnings, Overview, Recent activity.

## Phase 10 — Realtime / invalidation

- [ ] 10.1 Confirm the existing `invalidateCatalogue*` registry covers every
  pricing surface; extend only where genuinely missing.
- [ ] 10.2 Realtime publication unchanged (`products`, `sessions` already members).

## Phase 11 — Testing

- [ ] 11.1 `src/lib/pricing.test.ts` (Phase 1).
- [ ] 11.2 `supabase/tests/pricing_regression.sql` — migration correctness,
  negative rejection, invalid `pricing_type`, below-minimum rejection,
  ₹0 fixed purchase, ₹0 customer-decides purchase, free product grants access,
  free session books a slot, free session cannot double-book, fee snapshot.
- [ ] 11.3 E2E/smoke coverage for both pricing modes on products and sessions,
  plus the historical-immutability case.

## Phase 12 — Regression sweep

- [ ] 12.1 Repo-wide search for every `price` / `gross_amount` /
  `commission_amount` / `transaction_fee_amount` / `creator_net_amount`
  assumption; fix each affected path.
- [ ] 12.2 `tsc --noEmit`, lint, unit tests, DB tests, build all green.

## Non-goals (explicitly out of scope)

- No admin pricing-edit RPC (admin pricing stays read-only, as today).
- No change to the fee engine math, ledger, or withdrawal flow.
- No currency other than INR; no multi-currency.
- No new component library or design tokens — the existing PayPage system is reused.
