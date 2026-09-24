import { describe, expect, it } from 'vitest'
import { adminRpcError } from './errors'

describe('adminRpcError', () => {
  it('maps reconciliation repair failures', () => {
    expect(adminRpcError('entity_not_found').message).toBe(
      'The order or booking for this finding no longer exists.',
    )
    expect(adminRpcError('adjustment_failed').message).toBe(
      'The ledged adjustment behind this fix couldn’t be written.',
    )
  })

  it('maps theme apply failures', () => {
    expect(adminRpcError('storefront_not_found').message).toBe(
      'We couldn’t find your storefront to apply this theme.',
    )
  })

  it('maps security-key and token decode failures', () => {
    expect(adminRpcError('token_secret_missing').message).toBe(
      'The Admin PIN security key isn’t configured. Please contact support.',
    )
    expect(adminRpcError('invalid_base64url').message).toBe(
      'Your PIN session is invalid — enter your PIN to continue.',
    )
  })

  it('maps the reconciliation kind filter to a filter error, not a date range', () => {
    expect(adminRpcError('Invalid kind filter.').message).toContain('valid filter')
  })

  it('keeps existing settings, permission and PIN mappings intact', () => {
    expect(adminRpcError('version_conflict').message).toContain('Another admin changed')
    expect(adminRpcError({ code: '42501', message: 'permission denied' }).message).toContain(
      'don’t have access',
    )
    expect(adminRpcError('rate_limited').message).toBe(
      'Too many requests. Please wait a moment and try again.',
    )
  })
})