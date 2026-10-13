import { formatInr, formatInrWhole } from './format'
import { fromPaise, toPaise } from './fee'

/**
 * The ONE shared pricing domain for both Digital Products and 1:1 Sessions.
 *
 * Every module (creator forms, storefront, checkout, admin, reports) reads and
 * writes pricing through this file. There is deliberately no product-specific
 * and no session-specific pricing logic anywhere else in the app.
 *
 * Money rule: all arithmetic runs in integer paise. A `number` rupee value that
 * reached us from Postgres `numeric` is quantised to paise before any math, so
 * no financial decision is ever made on float precision.
 *
 * Server authority: the database re-validates every rule here
 * (`resolve_pricing_charge`, plus CHECK constraints). This module is for
 * display + UX, and for the `getCheckoutAmount` hint the checkout UI shows
 * before the server has spoken. It is never trusted for money.
 */

export const PRICING_TYPES = ['fixed', 'customer_decides'] as const

export type PricingType = (typeof PRICING_TYPES)[number]

export const PRICING_TYPE_LABEL: Record<PricingType, string> = {
  fixed: 'Fixed price',
  customer_decides: 'Buyers decide price',
}

export const PRICING_TYPE_HINT: Record<PricingType, string> = {
  fixed: 'Charge one fixed amount',
  customer_decides: 'Let buyers pay any price',
}

/** Raw pricing fields as they arrive from the database. */
export interface PricingFields {
  pricing_type?: PricingType | string | null
  /** Canonical fixed price (products.price / sessions.price). */
  price?: number | string | null
  minimum_price?: number | string | null
  suggested_price?: number | string | null
  /**
   * Optional "compare-at" / original price (products.compare_at_price). When set
   * and strictly higher than the selling price, the public page shows it struck
   * through next to the real price. It NEVER affects the amount charged.
   */
  compare_at_price?: number | string | null
}

/**
 * Normalised pricing config. `fixedPrice` is only meaningful for `fixed`, and
 * `minimumPrice`/`suggestedPrice` only for `customer_decides` — the same
 * invariant the database CHECK constraints enforce. `compareAtPrice` is the
 * presentation-only original price and is never used for charging.
 */
export interface PricingConfig {
  type: PricingType
  fixedPrice: number
  minimumPrice: number
  suggestedPrice: number | null
  compareAtPrice: number | null
}

/** Empty (unsaved) config used by both creator forms. */
export const EMPTY_PRICING_CONFIG: PricingConfig = {
  type: 'fixed',
  fixedPrice: 0,
  minimumPrice: 0,
  suggestedPrice: null,
  compareAtPrice: null,
}

export type PricingErrorField =
  | 'pricing_type'
  | 'fixed_price'
  | 'minimum_price'
  | 'suggested_price'
  | 'compare_at_price'

export type PricingErrors = Partial<Record<PricingErrorField, string>>

/** ₹ amounts are accepted to 2 decimals and must never be negative. */
export const MONEY_INPUT_RE = /^\d+(\.\d{1,2})?$/

/**
 * Parses a rupee string typed by a creator/customer.
 * Returns null when the text is not a valid non-negative money amount, so
 * callers can tell "empty" from "malformed" without guessing.
 */
export function parseMoney(raw: string): number | null {
  const trimmed = raw.trim()
  if (!MONEY_INPUT_RE.test(trimmed)) return null
  const value = Number(trimmed)
  if (!Number.isFinite(value) || value < 0) return null
  return fromPaise(toPaise(value))
}

/** Formats an editable money value (no grouping, no decimals when whole). */
export function toMoneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return Number.isInteger(n) ? String(n) : fromPaise(toPaise(n)).toFixed(2)
}

/** Coerces a DB numeric (string or number) into a paise-exact rupee number. */
export function toAmount(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return fromPaise(toPaise(n))
}

export function isPricingType(value: unknown): value is PricingType {
  return value === 'fixed' || value === 'customer_decides'
}

/**
 * Normalises raw DB fields into a `PricingConfig`. Unparseable/absent
 * `pricing_type` falls back to `fixed` so a legacy row can never crash a page.
 */
export function toPricingConfig(fields: PricingFields): PricingConfig {
  const type: PricingType = isPricingType(fields.pricing_type) ? fields.pricing_type : 'fixed'
  const rawCompare = fields.compare_at_price
  const compareAtPrice =
    // A compare-at price only ever belongs to a fixed-price item.
    type !== 'fixed' || rawCompare === null || rawCompare === undefined || rawCompare === ''
      ? null
      : toAmount(rawCompare)
  if (type === 'fixed') {
    return {
      type,
      fixedPrice: toAmount(fields.price),
      minimumPrice: 0,
      suggestedPrice: null,
      compareAtPrice,
    }
  }
  const suggested = fields.suggested_price
  return {
    type,
    // A customer_decides item is never charged the fixed price, so it is
    // normalised away here exactly as the DB CHECK constraint enforces.
    fixedPrice: 0,
    minimumPrice: toAmount(fields.minimum_price),
    suggestedPrice: suggested === null || suggested === undefined || suggested === ''
      ? null
      : toAmount(suggested),
    compareAtPrice,
  }
}

/** Config from the editable string form fields. */
export function pricingConfigFromStrings(values: {
  pricing_type: string
  fixed_price: string
  minimum_price: string
  suggested_price: string
  compare_at_price?: string
}): PricingConfig {
  const type: PricingType = isPricingType(values.pricing_type) ? values.pricing_type : 'fixed'
  const compareRaw = values.compare_at_price?.trim() ?? ''
  return {
    type,
    fixedPrice: type === 'fixed' ? (parseMoney(values.fixed_price) ?? 0) : 0,
    minimumPrice: type === 'customer_decides' ? (parseMoney(values.minimum_price) ?? 0) : 0,
    suggestedPrice:
      type === 'customer_decides' && values.suggested_price.trim()
        ? (parseMoney(values.suggested_price) ?? 0)
        : null,
    compareAtPrice: type === 'fixed' && compareRaw ? (parseMoney(compareRaw) ?? 0) : null,
  }
}

/**
 * The single client-side mirror of the database's pricing rules. Field errors
 * only — the server re-runs every one of them.
 */
export function validatePricingConfig(
  config: PricingConfig,
  options: { maxAmount?: number } = {},
): PricingErrors {
  const errors: PricingErrors = {}

  if (!isPricingType(config.type)) {
    errors.pricing_type = 'Choose a pricing option.'
    return errors
  }

  const max = options.maxAmount
  const checkMax = (value: number) => max !== undefined && value > max

  // The compare-at (original) price is a fixed-price-only concept. It is
  // ignored entirely for customer_decides, where there is no single selling
  // price to compare against.
  if (config.type === 'fixed' && config.compareAtPrice !== null) {
    if (config.compareAtPrice < 0) {
      errors.compare_at_price = 'Original price cannot be negative.'
    } else if (config.compareAtPrice <= config.fixedPrice) {
      errors.compare_at_price = 'Original price must be higher than the selling price.'
    } else if (checkMax(config.compareAtPrice)) {
      errors.compare_at_price = `Original price can't exceed ₹${max!.toLocaleString('en-IN')}.`
    }
  }

  if (config.type === 'fixed') {
    if (config.fixedPrice < 0) errors.fixed_price = 'Price cannot be negative.'
    else if (checkMax(config.fixedPrice))
      errors.fixed_price = `Price can't exceed ₹${max!.toLocaleString('en-IN')}.`
    return errors
  }

  if (config.minimumPrice < 0) errors.minimum_price = 'Minimum price cannot be negative.'
  else if (checkMax(config.minimumPrice))
    errors.minimum_price = `Minimum price can't exceed ₹${max!.toLocaleString('en-IN')}.`

  const { suggestedPrice } = config
  if (suggestedPrice !== null) {
    if (suggestedPrice < 0) errors.suggested_price = 'Suggested price cannot be negative.'
    else if (suggestedPrice < config.minimumPrice)
      errors.suggested_price = 'Suggested price must be at least the minimum price.'
    else if (checkMax(suggestedPrice))
      errors.suggested_price = `Suggested price can't exceed ₹${max!.toLocaleString('en-IN')}.`
  }

  return errors
}

/** A fixed ₹0 product/session. */
export function isFreePricing(config: PricingConfig): boolean {
  return config.type === 'fixed' && config.fixedPrice === 0
}

/** The lowest amount a customer may pay. */
export function getMinimumPrice(config: PricingConfig): number {
  return config.type === 'fixed' ? config.fixedPrice : config.minimumPrice
}

/** The creator's recommendation, when they set one. */
export function getSuggestedPrice(config: PricingConfig): number | null {
  if (config.type === 'fixed') return config.fixedPrice === 0 ? null : config.fixedPrice
  return config.suggestedPrice
}

/**
 * The amount the buyer actually pays. Only meaningful for `fixed` (a
 * customer_decides item has no single price). Distinct from the display string.
 */
export function getSellingPrice(config: PricingConfig): number {
  return config.type === 'fixed' ? config.fixedPrice : config.minimumPrice
}

/**
 * The valid compare-at (original) price, or null. Only a fixed-price item can
 * carry one, and it must be strictly higher than the selling price — otherwise
 * it is not a discount and must never be shown.
 */
export function getCompareAtPrice(config: PricingConfig): number | null {
  if (config.type !== 'fixed') return null
  const compareAt = config.compareAtPrice
  if (compareAt === null) return null
  if (!(compareAt > config.fixedPrice)) return null
  return compareAt
}

/**
 * Whole-percent discount implied by a compare-at price, or null when there is
 * no genuine discount. Divides by the original price (never the selling price,
 * which could be ₹0) so there is no division-by-zero, and rounds with integer
 * arithmetic.
 */
export function getDiscountPercent(sellingPrice: number, compareAtPrice: number | null): number | null {
  if (compareAtPrice === null || compareAtPrice <= 0) return null
  if (!(compareAtPrice > sellingPrice)) return null
  const percent = Math.round(((compareAtPrice - sellingPrice) / compareAtPrice) * 100)
  return percent > 0 ? percent : null
}

/** True when a customer may legitimately pay ₹0. */
export function allowsZeroPayment(config: PricingConfig): boolean {
  return getMinimumPrice(config) === 0
}

/**
 * What the customer owes.
 *
 * `fixed`               -> the configured fixed price (any client input ignored).
 * `customer_decides`    -> the customer's own choice, floored at the minimum.
 * Returns null when a `customer_decides` amount is missing or below the
 * minimum, which the caller must treat as "not payable yet".
 */
export function getCheckoutAmount(
  config: PricingConfig,
  selectedAmount: number | string | null | undefined,
): number | null {
  if (config.type === 'fixed') return config.fixedPrice
  if (selectedAmount === null || selectedAmount === undefined || selectedAmount === '') return null
  const amount = toAmount(selectedAmount)
  if (amount < config.minimumPrice) return null
  return amount
}

/** Whether a customer-selected amount is currently valid. */
export function isSelectedAmountValid(
  config: PricingConfig,
  selectedAmount: number | string | null | undefined,
): boolean {
  return getCheckoutAmount(config, selectedAmount) !== null
}

/** Human label for the pricing mode, used in admin/transaction displays. */
export function formatPricingMode(config: PricingConfig): string {
  return config.type === 'fixed' ? 'Fixed price' : 'Customer decides'
}

/**
 * The ONE pricing string used everywhere a price is shown.
 *
 *   fixed ₹199              -> "₹199"
 *   fixed ₹0                -> "Free"
 *   customer_decides min 199 -> "From ₹199"
 *   customer_decides min 0   -> "Pay what you like"
 */
export function getDisplayPrice(config: PricingConfig): string {
  if (config.type === 'fixed') {
    return config.fixedPrice === 0 ? 'Free' : formatInrWhole(config.fixedPrice)
  }
  return config.minimumPrice === 0 ? 'Pay what you like' : `From ₹${formatInrWhole(config.minimumPrice).replace('₹', '')}`
}

/** Longer form used on detail pages and in admin rows. */
export function formatPricingLabel(config: PricingConfig): string {
  if (config.type === 'fixed') {
    return config.fixedPrice === 0 ? 'Free' : `Fixed · ₹${formatInrWhole(config.fixedPrice).replace('₹', '')}`
  }
  if (config.minimumPrice === 0) return 'Customer decides · Pay what you like'
  const min = `From ₹${formatInrWhole(config.minimumPrice).replace('₹', '')}`
  if (config.suggestedPrice === null) return `Customer decides · ${min}`
  return `Customer decides · ${min} · Suggested ₹${formatInrWhole(config.suggestedPrice).replace('₹', '')}`
}

/** "Paid ₹249" / "Free" for an already-completed transaction amount. */
export function formatPaidAmount(amount: number | string | null | undefined): string {
  const n = toAmount(amount)
  return n === 0 ? 'Free' : `Paid ₹${formatInrWhole(n).replace('₹', '')}`
}

/**
 * Preset amounts offered by the "pay what you like" selector.
 *
 * Generated purely from the configured minimum/suggested price — no
 * creator-specific numbers are ever hardcoded. The suggestion is always
 * included and marked as recommended.
 */
export function payWhatYouLikePresets(
  config: PricingConfig,
  count = 4,
): { amount: number; recommended: boolean }[] {
  const min = getMinimumPrice(config)
  const suggested = getSuggestedPrice(config)

  const candidates: number[] = []
  const push = (value: number) => {
    const n = fromPaise(toPaise(value))
    if (n >= min && n > 0 && !candidates.includes(n)) candidates.push(n)
  }

  push(min)
  if (suggested !== null) push(suggested)

  // Round-number ladder above the minimum, then a few seeded steps.
  const ladder = [100, 250, 500, 1000, 2500, 5000]
  for (const step of ladder) {
    push(min)
    push(Math.ceil(min / step) * step)
    push(Math.ceil(min / step) * step + step)
  }
  if (min > 0) {
    const quarter = fromPaise(toPaise(min * 1.25))
    const half = fromPaise(toPaise(min * 1.5))
    push(quarter)
    push(half)
  }

  candidates.sort((a, b) => a - b)

  // Keep the minimum, keep the suggestion, then fill ascending so the list
  // always spans meaningfully above the floor.
  const chosen: number[] = []
  const take = (value: number) => {
    if (candidates.includes(value) && !chosen.includes(value) && chosen.length < count) chosen.push(value)
  }
  take(min)
  if (suggested !== null && suggested > 0) take(suggested)
  for (const value of candidates) take(value)

  return [...chosen]
    .sort((a, b) => a - b)
    .map((amount) => ({ amount, recommended: suggested !== null && amount === suggested }))
}

/** Formats an amount the way every money readout in the app does. */
export function formatAmount(value: number | null | undefined, decimals = 2): string {
  return formatInr(toAmount(value), decimals)
}
