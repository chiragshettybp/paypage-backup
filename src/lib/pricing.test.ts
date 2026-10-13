import { describe, expect, it } from 'vitest'
import { fromPaise, toPaise } from './fee'
import {
  allowsZeroPayment,
  formatPaidAmount,
  formatPricingLabel,
  formatPricingMode,
  getCheckoutAmount,
  getCompareAtPrice,
  getDiscountPercent,
  getDisplayPrice,
  getMinimumPrice,
  getSellingPrice,
  getSuggestedPrice,
  isFreePricing,
  isSelectedAmountValid,
  parseMoney,
  payWhatYouLikePresets,
  toAmount,
  toMoneyInput,
  toPricingConfig,
  validatePricingConfig,
  type PricingConfig,
} from './pricing'

const fixed = (fixedPrice: number, compareAtPrice: number | null = null): PricingConfig => ({
  type: 'fixed',
  fixedPrice,
  minimumPrice: 0,
  suggestedPrice: null,
  compareAtPrice,
})

const decided = (minimumPrice: number, suggestedPrice: number | null = null): PricingConfig => ({
  type: 'customer_decides',
  fixedPrice: 0,
  minimumPrice,
  suggestedPrice,
  compareAtPrice: null,
})

describe('parseMoney', () => {
  it('accepts whole and 2-decimal amounts', () => {
    expect(parseMoney('0')).toBe(0)
    expect(parseMoney('199')).toBe(199)
    expect(parseMoney(' 249 ')).toBe(249)
    expect(parseMoney('99.5')).toBe(99.5)
    expect(parseMoney('0.01')).toBe(0.01)
  })

  it('rejects malformed, negative and over-precise values', () => {
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('-1')).toBeNull()
    expect(parseMoney('99.999')).toBeNull()
    expect(parseMoney('abc')).toBeNull()
    expect(parseMoney('1e3')).toBeNull()
    expect(parseMoney('.5')).toBeNull()
  })
})

describe('toAmount / toMoneyInput', () => {
  it('quantises numeric strings from Postgres to paise-exact values', () => {
    expect(toAmount('199.00')).toBe(199)
    expect(toAmount('199.10')).toBe(199.1)
    expect(toAmount(null)).toBe(0)
    expect(toAmount(undefined)).toBe(0)
  })

  it('round-trips editable values without float drift', () => {
    expect(toMoneyInput(0)).toBe('0')
    expect(toMoneyInput(199)).toBe('199')
    expect(toMoneyInput(99.5)).toBe('99.50')
    expect(toMoneyInput(null)).toBe('')
  })

  it('avoids binary float artefacts when summing money', () => {
    expect(fromPaise(toPaise(0.1) + toPaise(0.2))).toBe(0.3)
    expect(fromPaise(toPaise(19.99) + toPaise(0.01))).toBe(20)
  })
})

describe('toPricingConfig', () => {
  it('falls back to fixed for legacy rows with no pricing_type', () => {
    expect(toPricingConfig({ price: 299 })).toEqual(fixed(299))
    expect(toPricingConfig({ price: '299.00' }).type).toBe('fixed')
  })

  it('ignores minimum/suggested on fixed rows', () => {
    const config = toPricingConfig({ pricing_type: 'fixed', price: 199, minimum_price: 50, suggested_price: 90 })
    expect(config).toEqual(fixed(199))
  })

  it('reads minimum and optional suggested on customer_decides rows', () => {
    expect(toPricingConfig({ pricing_type: 'customer_decides', price: 199, minimum_price: '199.00' })).toEqual(
      decided(199),
    )
    expect(
      toPricingConfig({ pricing_type: 'customer_decides', price: 199, minimum_price: 199, suggested_price: 249 }),
    ).toEqual(decided(199, 249))
  })
})

describe('validatePricingConfig — fixed', () => {
  it('accepts ₹0, ₹1 and ₹199', () => {
    expect(validatePricingConfig(fixed(0))).toEqual({})
    expect(validatePricingConfig(fixed(1))).toEqual({})
    expect(validatePricingConfig(fixed(199))).toEqual({})
  })

  it('rejects negative prices', () => {
    expect(validatePricingConfig(fixed(-1)).fixed_price).toBe('Price cannot be negative.')
  })

  it('enforces the configured ceiling', () => {
    const errors = validatePricingConfig(fixed(10_000_001), { maxAmount: 10_000_000 })
    expect(errors.fixed_price).toContain('1,00,00,000')
  })
})

describe('validatePricingConfig — customer_decides', () => {
  it('accepts a ₹0 minimum', () => {
    expect(validatePricingConfig(decided(0))).toEqual({})
  })

  it('accepts suggested >= minimum, including equal', () => {
    expect(validatePricingConfig(decided(199, 249))).toEqual({})
    expect(validatePricingConfig(decided(199, 199))).toEqual({})
  })

  it('accepts a missing suggested price', () => {
    expect(validatePricingConfig(decided(199, null))).toEqual({})
  })

  it('rejects a suggested price below the minimum', () => {
    expect(validatePricingConfig(decided(199, 99)).suggested_price).toBe(
      'Suggested price must be at least the minimum price.',
    )
  })

  it('rejects negative amounts', () => {
    expect(validatePricingConfig(decided(-1)).minimum_price).toBe('Minimum price cannot be negative.')
    expect(validatePricingConfig(decided(0, -5)).suggested_price).toBe('Suggested price cannot be negative.')
  })
})

describe('getMinimumPrice / getSuggestedPrice / allowsZeroPayment', () => {
  it('reads the floor for both modes', () => {
    expect(getMinimumPrice(fixed(199))).toBe(199)
    expect(getMinimumPrice(decided(199, 249))).toBe(199)
  })

  it('returns the fixed price as the suggestion only when it is paid', () => {
    expect(getSuggestedPrice(fixed(199))).toBe(199)
    expect(getSuggestedPrice(fixed(0))).toBeNull()
    expect(getSuggestedPrice(decided(199, 249))).toBe(249)
    expect(getSuggestedPrice(decided(199, null))).toBeNull()
  })

  it('allows ₹0 only when the floor is ₹0', () => {
    expect(allowsZeroPayment(fixed(0))).toBe(true)
    expect(allowsZeroPayment(fixed(199))).toBe(false)
    expect(allowsZeroPayment(decided(0))).toBe(true)
    expect(allowsZeroPayment(decided(199))).toBe(false)
  })
})

describe('isFreePricing', () => {
  it('is true only for a fixed ₹0 item', () => {
    expect(isFreePricing(fixed(0))).toBe(true)
    expect(isFreePricing(fixed(1))).toBe(false)
    expect(isFreePricing(decided(0))).toBe(false)
  })
})

describe('getCheckoutAmount', () => {
  it('uses the configured price for fixed items and ignores client input', () => {
    expect(getCheckoutAmount(fixed(199), null)).toBe(199)
    expect(getCheckoutAmount(fixed(199), 1)).toBe(199)
    expect(getCheckoutAmount(fixed(199), 99999)).toBe(199)
  })

  it('uses the customer selection for customer_decides', () => {
    expect(getCheckoutAmount(decided(199), 249)).toBe(249)
    expect(getCheckoutAmount(decided(199), 199)).toBe(199)
  })

  it('rejects a selection below the minimum', () => {
    expect(getCheckoutAmount(decided(199), 198)).toBeNull()
    expect(getCheckoutAmount(decided(199), 0)).toBeNull()
    expect(isSelectedAmountValid(decided(199), 198)).toBe(false)
    expect(isSelectedAmountValid(decided(199), 199)).toBe(true)
  })

  it('rejects a missing selection', () => {
    expect(getCheckoutAmount(decided(199), null)).toBeNull()
    expect(getCheckoutAmount(decided(199), '')).toBeNull()
  })

  it('accepts ₹0 only when the minimum is ₹0', () => {
    expect(getCheckoutAmount(decided(0), 0)).toBe(0)
    expect(getCheckoutAmount(decided(0), 150)).toBe(150)
  })
})

describe('display formatting', () => {
  it('renders the one display price per mode', () => {
    expect(getDisplayPrice(fixed(199))).toBe('₹199')
    expect(getDisplayPrice(fixed(0))).toBe('Free')
    expect(getDisplayPrice(decided(199, 249))).toBe('From ₹199')
    expect(getDisplayPrice(decided(0))).toBe('Pay what you like')
  })

  it('renders the long label used on detail pages and in admin', () => {
    expect(formatPricingMode(fixed(0))).toBe('Fixed price')
    expect(formatPricingMode(decided(0))).toBe('Customer decides')
    expect(formatPricingLabel(fixed(0))).toBe('Free')
    expect(formatPricingLabel(fixed(199))).toBe('Fixed · ₹199')
    expect(formatPricingLabel(decided(199, 249))).toBe('Customer decides · From ₹199 · Suggested ₹249')
    expect(formatPricingLabel(decided(199, null))).toBe('Customer decides · From ₹199')
    expect(formatPricingLabel(decided(0, null))).toBe('Customer decides · Pay what you like')
  })

  it('labels a completed amount as Free at ₹0', () => {
    expect(formatPaidAmount(249)).toBe('Paid ₹249')
    expect(formatPaidAmount(0)).toBe('Free')
    expect(formatPaidAmount('0.00')).toBe('Free')
    expect(formatPaidAmount(null)).toBe('Free')
  })
})

describe('payWhatYouLikePresets', () => {
  it('always includes the minimum and never anything below it', () => {
    const presets = payWhatYouLikePresets(decided(199, 249))
    expect(presets.length).toBeGreaterThan(0)
    expect(presets.map((p) => p.amount)).toContain(199)
    for (const preset of presets) expect(preset.amount).toBeGreaterThanOrEqual(199)
  })

  it('always includes and flags the suggested price', () => {
    const presets = payWhatYouLikePresets(decided(199, 249))
    const suggested = presets.find((p) => p.recommended)
    expect(suggested?.amount).toBe(249)
    expect(presets.filter((p) => p.recommended)).toHaveLength(1)
  })

  it('never offers ₹0 as a preset, even when ₹0 is allowed', () => {
    const presets = payWhatYouLikePresets(decided(0, 500))
    for (const preset of presets) expect(preset.amount).toBeGreaterThan(0)
  })

  it('offers nothing payable above a zero minimum beyond the suggestion', () => {
    const presets = payWhatYouLikePresets(decided(0, null))
    expect(presets.every((p) => p.amount > 0)).toBe(true)
  })

  it('produces de-duplicated ascending presets within the requested count', () => {
    const presets = payWhatYouLikePresets(decided(199, 249), 4)
    const amounts = presets.map((p) => p.amount)
    expect(new Set(amounts).size).toBe(amounts.length)
    expect([...amounts].sort((a, b) => a - b)).toEqual(amounts)
    expect(amounts.length).toBeLessThanOrEqual(4)
  })
})

describe('compare-at (original) price', () => {
  it('reads compare_at_price into the config and defaults to null', () => {
    expect(toPricingConfig({ pricing_type: 'fixed', price: 999, compare_at_price: '1999' })).toEqual(
      fixed(999, 1999),
    )
    expect(toPricingConfig({ pricing_type: 'fixed', price: 999 })).toEqual(fixed(999, null))
  })

  it('ignores compare_at_price for a non-fixed row', () => {
    const config = toPricingConfig({
      pricing_type: 'customer_decides',
      minimum_price: 199,
      compare_at_price: '1999',
    })
    expect(config.compareAtPrice).toBeNull()
    expect(getCompareAtPrice(config)).toBeNull()
  })

  it('accepts a compare-at price strictly above the selling price', () => {
    expect(validatePricingConfig(fixed(999, 1999)).compare_at_price).toBeUndefined()
  })

  it('rejects a compare-at price at or below the selling price', () => {
    expect(validatePricingConfig(fixed(999, 999)).compare_at_price).toBe(
      'Original price must be higher than the selling price.',
    )
    expect(validatePricingConfig(fixed(999, 500)).compare_at_price).toBeDefined()
  })

  it('rejects a negative compare-at price', () => {
    expect(validatePricingConfig(fixed(999, -1)).compare_at_price).toBe('Original price cannot be negative.')
  })

  it('enforces the configured ceiling on the compare-at price', () => {
    const errors = validatePricingConfig(fixed(199, 10_000_001), { maxAmount: 10_000_000 })
    expect(errors.compare_at_price).toContain('1,00,00,000')
  })

  it('only exposes a comparison price for a genuine discount', () => {
    expect(getCompareAtPrice(fixed(999, 1999))).toBe(1999)
    expect(getCompareAtPrice(fixed(1999, 999))).toBeNull()
    expect(getCompareAtPrice(fixed(999, 999))).toBeNull()
    expect(getCompareAtPrice(fixed(999, null))).toBeNull()
  })

  it('computes the discount from the original price without dividing by zero', () => {
    expect(getDiscountPercent(999, 1999)).toBe(50)
    expect(getDiscountPercent(500, 1000)).toBe(50)
    expect(getDiscountPercent(0, 1000)).toBe(100)
    expect(getDiscountPercent(999, null)).toBeNull()
    expect(getDiscountPercent(999, 999)).toBeNull()
    expect(getDiscountPercent(999, 0)).toBeNull()
  })

  it('reports the selling price per mode', () => {
    expect(getSellingPrice(fixed(999, 1999))).toBe(999)
    expect(getSellingPrice(decided(199))).toBe(199)
  })

  it('never changes the checkout amount', () => {
    expect(getCheckoutAmount(fixed(999, 1999), null)).toBe(999)
  })
})
