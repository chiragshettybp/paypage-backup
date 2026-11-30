// Shared pricing authority for the PayPage edge functions.
//
// Products and Sessions MUST NOT grow their own pricing logic: every server-side
// amount decision goes through `resolvePricingCharge`, which delegates to the
// `public.resolve_pricing_charge` SQL function. That keeps one rule set across
// the database constraints, the trigger, and every HTTP entry point.
//
// Money rule: numeric values cross the wire as strings so no rupee/paise value
// is ever re-parsed from a float.

/** Matches the creator-side ceiling so a client can never build an item the server rejects. */
import { logError } from './logging.ts'

export const MAX_ITEM_AMOUNT_INR = 10_000_000

/** Append to any `.select()` that needs the pricing configuration of a catalogue row. */
export const PRICING_COLUMNS = 'pricing_type, price, minimum_price, suggested_price'

export interface RawPricing {
  pricing_type: string | null
  price: number | string | null
  minimum_price: number | string | null
  suggested_price: number | string | null
}

export interface PricingResolution {
  ok: boolean
  error: string | null
  pricing_type: string
  /** Authoritative charge in rupees, already validated against the minimum. */
  amount: number
  /** Lowest payable amount in rupees (the fixed price, or the minimum). */
  minimum_amount: number
  is_free: boolean
  max_amount: number | null
}

const MONEY_RE = /^\d+(\.\d{1,2})?$/

/** Coerces a Postgres `numeric` (string or number) into a paise-exact rupee number. */
export function toRupees(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0
  const text = typeof value === 'string' ? value.trim() : String(value)
  if (!MONEY_RE.test(text)) return 0
  return Math.round(Number(text) * 100) / 100
}

/** Rupees -> paise, the unit Razorpay works in. */
export function toPaise(rupees: number): number {
  return Math.round(rupees * 100)
}

/**
 * Parses an amount supplied by the browser. Returns null when the client sent
 * something that is not a clean, non-negative money value — the caller must
 * then reject the request rather than silently coercing it.
 */
export function parseClientAmount(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null
    if (!MONEY_RE.test(String(value))) return null
    return Math.round(value * 100) / 100
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!MONEY_RE.test(trimmed)) return null
    return Math.round(Number(trimmed) * 100) / 100
  }
  return null
}

/**
 * The single server-side pricing decision.
 *
 * `selectedAmount` is the customer's own choice and is only consulted for
 * `customer_decides`; for `fixed` it is ignored entirely. Passing null for a
 * customer-decided item yields `amount_required`.
 *
 * Fails closed: if the SQL resolver cannot be reached the result is `ok:false`,
 * never a guess.
 */
export async function resolvePricingCharge(
  service: {
    rpc: (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ data: unknown; error: { message: string } | null }>
  },
  pricing: RawPricing,
  selectedAmount: number | null,
  maxAmount: number | null = MAX_ITEM_AMOUNT_INR,
  /** Correlation id of the calling request, so a pricing failure is greppable. */
  requestId?: string,
): Promise<PricingResolution> {
  const { data, error } = await service.rpc('resolve_pricing_charge', {
    p_pricing_type: pricing.pricing_type ?? 'fixed',
    p_price: pricing.price === null || pricing.price === undefined ? null : String(pricing.price),
    p_minimum_price:
      pricing.minimum_price === null || pricing.minimum_price === undefined
        ? null
        : String(pricing.minimum_price),
    p_suggested_price:
      pricing.suggested_price === null || pricing.suggested_price === undefined
        ? null
        : String(pricing.suggested_price),
    p_selected_amount: selectedAmount === null ? null : selectedAmount.toFixed(2),
    p_max_amount: maxAmount === null ? null : String(maxAmount),
  })

  if (error || !data || typeof data !== 'object') {
    logError(requestId ?? 'shared-pricing', 'pricing', 'resolve_pricing_charge_failed', {
      error: error?.message ?? 'no data',
    })
    return {
      ok: false,
      error: 'pricing_unavailable',
      pricing_type: 'fixed',
      amount: 0,
      minimum_amount: 0,
      is_free: false,
      max_amount: maxAmount,
    }
  }

  const row = data as Record<string, unknown>
  if (row.ok !== true) {
    return {
      ok: false,
      error: typeof row.error === 'string' ? row.error : 'invalid_pricing',
      pricing_type: typeof row.pricing_type === 'string' ? row.pricing_type : 'fixed',
      amount: 0,
      minimum_amount: toRupees(row.minimum_amount as string | null),
      is_free: false,
      max_amount: toRupees(row.max_amount as string | null),
    }
  }

  return {
    ok: true,
    error: null,
    pricing_type: typeof row.pricing_type === 'string' ? row.pricing_type : 'fixed',
    amount: toRupees(row.amount as string),
    minimum_amount: toRupees(row.minimum_amount as string),
    is_free: row.is_free === true,
    max_amount: null,
  }
}

function inr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

/**
 * Customer-facing wording for a resolver error. One place, so the checkout page
 * and any future entry point say exactly the same thing.
 */
export function pricingErrorMessage(error: string, minimumAmount: number): string {
  switch (error) {
    case 'amount_below_minimum':
      return `Please pay at least ${inr(minimumAmount)}.`
    case 'amount_required':
      return 'Please choose how much you would like to pay.'
    case 'negative_amount':
    case 'negative_price':
    case 'negative_minimum_price':
    case 'negative_suggested_price':
      return 'That amount is not valid.'
    case 'suggested_below_minimum':
    case 'minimum_price_required':
    case 'invalid_pricing_type':
      return 'This item’s pricing is not configured correctly. Please contact the creator.'
    case 'amount_exceeds_maximum':
      return 'That amount is too high.'
    case 'pricing_unavailable':
      return 'Could not check the price right now. Please retry.'
    default:
      return 'Could not check the price right now. Please retry.'
  }
}
