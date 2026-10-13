-- =============================================================================
-- PayPage — Optional "compare-at" (original) price for Digital Products
-- =============================================================================
-- Adds products.compare_at_price, a null-able numeric(12,2) used ONLY for
-- display: a creator can show a struck-through "original" price beside the real
-- selling price. It is never used for charging, never appears on sessions, and
-- never affects orders, payments, fees or ledger entries.
--
-- Rules, enforced server-side (a CREATE/UPDATE through PostgREST hits these):
--   * Only a fixed-price product may carry a compare-at price.
--   * It must be strictly greater than products.price (a "discount" that is not
--     a discount is rejected).
--   * Non-negative and 2-decimal by the column type.
--
-- Backfill is implicit: every existing row becomes NULL and stays valid.
-- =============================================================================

begin;

alter table public.products
  add column compare_at_price numeric(12, 2);

alter table public.products
  add constraint products_compare_at_price_check
    check (
      compare_at_price is null
      or (
        pricing_type = 'fixed'
        and compare_at_price >= 0
        and compare_at_price > price
      )
    );

comment on column public.products.compare_at_price is
  'Optional original price shown struck through on the public page. Fixed-price products only; must exceed price. Never used for charging.';

commit;
