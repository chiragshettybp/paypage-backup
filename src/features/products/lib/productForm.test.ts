import { describe, expect, it } from 'vitest'
import { PRODUCT_LIMITS } from '../../../lib/constants'
import {
  EMPTY_PRODUCT_FORM,
  productToFormValues,
  toProductPayload,
  validateProductForm,
  type ProductFormValues,
} from './productForm'
import {
  EMPTY_SESSION_FORM,
  sessionToFormValues,
  toSessionPayload,
  validateSessionForm,
} from '../../sessions/lib/sessionForm'

const RESOLVED = { thumbnail_url: null, file_path: 'files/a.pdf' }

function form(overrides: Partial<ProductFormValues>): ProductFormValues {
  return { ...EMPTY_PRODUCT_FORM, title: 'Notion pack', ...overrides }
}

describe('product pricing form', () => {
  it('treats a zero fixed price as valid (free products are allowed)', () => {
    expect(validateProductForm(form({ fixed_price: '0' })).fixed_price).toBeUndefined()
  })

  it('still rejects an empty fixed price', () => {
    expect(validateProductForm(form({ fixed_price: '' })).fixed_price).toBe('A price is required.')
  })

  it('rejects a negative price', () => {
    expect(validateProductForm(form({ fixed_price: '-5' })).fixed_price).toBeDefined()
  })

  it('rejects more than 2 decimal places', () => {
    expect(validateProductForm(form({ fixed_price: '10.999' })).fixed_price).toBe(
      'Enter a valid amount (up to 2 decimals).',
    )
  })

  it('rejects unparseable text instead of silently coercing it to zero', () => {
    // The config mapper turns junk into 0; without the explicit text check a
    // free product would happily accept "abc" as "Free".
    expect(validateProductForm(form({ fixed_price: 'abc' })).fixed_price).toBe(
      'Enter a valid amount (up to 2 decimals).',
    )
  })

  it('rejects a price above the cap', () => {
    const tooMuch = String(PRODUCT_LIMITS.maxPrice + 1)
    expect(validateProductForm(form({ fixed_price: tooMuch })).fixed_price).toBeDefined()
  })

  it('accepts a customer_decides product with a zero minimum', () => {
    const errors = validateProductForm(
      form({ pricing_type: 'customer_decides', minimum_price: '0' }),
    )
    expect(errors.minimum_price).toBeUndefined()
  })

  it('requires a minimum price in customer_decides mode', () => {
    expect(
      validateProductForm(form({ pricing_type: 'customer_decides', minimum_price: '' })).minimum_price,
    ).toBe('A minimum price is required.')
  })

  it('rejects a suggestion below the minimum', () => {
    expect(
      validateProductForm(
        form({ pricing_type: 'customer_decides', minimum_price: '199', suggested_price: '99' }),
      ).suggested_price,
    ).toBeDefined()
  })

  it('rejects malformed suggestion text', () => {
    expect(
      validateProductForm(
        form({ pricing_type: 'customer_decides', minimum_price: '0', suggested_price: 'free' }),
      ).suggested_price,
    ).toBe('Enter a valid amount (up to 2 decimals).')
  })

  it('defaults to the fixed mode', () => {
    expect(EMPTY_PRODUCT_FORM.pricing_type).toBe('fixed')
    expect(EMPTY_SESSION_FORM.pricing_type).toBe('fixed')
  })
})

describe('product pricing payload', () => {
  it('writes a fixed product price as-is', () => {
    const payload = toProductPayload(form({ fixed_price: '499' }), RESOLVED)
    expect(payload).toMatchObject({
      price: 499,
      pricing_type: 'fixed',
      minimum_price: null,
      suggested_price: null,
    })
  })

  it('writes zero price for a free fixed product', () => {
    expect(toProductPayload(form({ fixed_price: '0' }), RESOLVED).price).toBe(0)
  })

  it('forces price to 0 for customer_decides so the DB CHECK is satisfied', () => {
    const payload = toProductPayload(
      // A stale hidden fixed_price must not leak into a customer_decides row.
      form({ pricing_type: 'customer_decides', fixed_price: '999', minimum_price: '49' }),
      RESOLVED,
    )
    expect(payload.price).toBe(0)
    expect(payload.pricing_type).toBe('customer_decides')
    expect(payload.minimum_price).toBe(49)
  })

  it('nulls the minimum and suggestion when switching back to fixed', () => {
    const payload = toProductPayload(
      form({ pricing_type: 'fixed', fixed_price: '299', minimum_price: '99', suggested_price: '199' }),
      RESOLVED,
    )
    expect(payload).toMatchObject({ minimum_price: null, suggested_price: null, price: 299 })
  })

  it('preserves an explicit zero suggestion in customer_decides mode', () => {
    const payload = toProductPayload(
      form({ pricing_type: 'customer_decides', minimum_price: '0', suggested_price: '0' }),
      RESOLVED,
    )
    expect(payload.suggested_price).toBe(0)
  })
})

describe('product pricing round-trip', () => {
  it('survives edit -> save -> re-edit unchanged', () => {
    const original = {
      title: 'Pack',
      description: 'Desc',
      price: 0,
      pricing_type: 'customer_decides' as const,
      minimum_price: 49.5,
      suggested_price: 99,
      thumbnail_url: null,
      file_path: 'files/a.pdf',
    }
    const values = productToFormValues(original)
    expect(values).toMatchObject({
      pricing_type: 'customer_decides',
      // Fractional amounts are pre-filled at 2dp; integers stay bare.
      minimum_price: '49.50',
      suggested_price: '99',
      // fixed_price is irrelevant in this mode and must not be pre-filled.
      fixed_price: '',
    })
    expect(toProductPayload(values, RESOLVED)).toMatchObject({
      price: 0,
      pricing_type: 'customer_decides',
      minimum_price: 49.5,
      suggested_price: 99,
    })
  })

  it('round-trips a free fixed product without turning it into a min-0 product', () => {
    const values = productToFormValues({ title: 'Free', description: null, price: 0, thumbnail_url: null, file_path: null })
    expect(values).toMatchObject({ pricing_type: 'fixed', fixed_price: '0' })
    expect(toProductPayload(values, RESOLVED)).toMatchObject({ price: 0, pricing_type: 'fixed' })
  })

  it('treats a legacy row with no pricing_type as fixed', () => {
    const values = productToFormValues({
      title: 'Legacy',
      description: null,
      price: 199,
      pricing_type: null,
      minimum_price: null,
      suggested_price: null,
      thumbnail_url: null,
      file_path: null,
    })
    expect(values).toMatchObject({ pricing_type: 'fixed', fixed_price: '199' })
  })
})

describe('session pricing mirrors product pricing', () => {
  const session = (overrides: Partial<typeof EMPTY_SESSION_FORM>) => ({
    ...EMPTY_SESSION_FORM,
    title: 'Call',
    ...overrides,
  })

  it('allows a free fixed session', () => {
    expect(validateSessionForm(session({ fixed_price: '0' })).fixed_price).toBeUndefined()
  })

  it('requires a minimum in customer_decides mode', () => {
    expect(
      validateSessionForm(session({ pricing_type: 'customer_decides', minimum_price: '' })).minimum_price,
    ).toBe('A minimum price is required.')
  })

  it('forces price to 0 for customer_decides sessions', () => {
    const payload = toSessionPayload(
      session({ pricing_type: 'customer_decides', fixed_price: '999', minimum_price: '99' }),
    )
    expect(payload).toMatchObject({ price: 0, pricing_type: 'customer_decides', minimum_price: 99 })
  })

  it('round-trips a customer_decides session', () => {
    const values = sessionToFormValues({
      title: 'Call',
      description: null,
      duration_minutes: 30,
      price: 0,
      pricing_type: 'customer_decides',
      minimum_price: 100,
      suggested_price: null,
    })
    expect(values).toMatchObject({ pricing_type: 'customer_decides', minimum_price: '100', suggested_price: '' })
    expect(toSessionPayload(values)).toMatchObject({ price: 0, minimum_price: 100, suggested_price: null })
  })

  it('keeps unrelated session validation intact', () => {
    expect(validateSessionForm(session({ duration_minutes: '' })).duration_minutes).toBe(
      'A duration is required.',
    )
  })
})
