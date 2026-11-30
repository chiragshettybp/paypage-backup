import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkoutIdempotencyKey,
  clearCheckoutIdempotencyKey,
  clearPendingVerification,
  readPendingVerification,
  savePendingVerification,
} from './idempotency'

describe('checkout idempotency keys', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })
  afterEach(() => {
    sessionStorage.clear()
  })

  it('returns the same key for the same scope on repeated calls', () => {
    const first = checkoutIdempotencyKey('product:abc')
    const second = checkoutIdempotencyKey('product:abc')
    expect(second).toBe(first)
  })

  it('returns different keys for different scopes', () => {
    expect(checkoutIdempotencyKey('product:abc')).not.toBe(checkoutIdempotencyKey('product:def'))
  })

  it('mints a new key after the scope is cleared', () => {
    const first = checkoutIdempotencyKey('session:xyz')
    clearCheckoutIdempotencyKey('session:xyz')
    const second = checkoutIdempotencyKey('session:xyz')
    expect(second).not.toBe(first)
  })

  it('still returns a usable key when sessionStorage is unavailable', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const key = checkoutIdempotencyKey('product:abc')
    expect(typeof key).toBe('string')
    expect(key.length).toBeGreaterThan(0)
    getItem.mockRestore()
    setItem.mockRestore()
  })
})

describe('pending verification payloads', () => {
  const payload = {
    razorpay_order_id: 'order_1',
    razorpay_payment_id: 'pay_1',
    razorpay_signature: 'sig_1',
  }

  beforeEach(() => {
    sessionStorage.clear()
  })

  it('round-trips a saved payload', () => {
    savePendingVerification('payment-1', payload)
    expect(readPendingVerification('payment-1')).toEqual(payload)
  })

  it('returns null when nothing was saved', () => {
    expect(readPendingVerification('missing')).toBeNull()
  })

  it('returns null instead of throwing on corrupt JSON', () => {
    sessionStorage.setItem('paypage.verify:payment-2', '{not json')
    expect(readPendingVerification('payment-2')).toBeNull()
  })

  it('clears a saved payload', () => {
    savePendingVerification('payment-3', payload)
    clearPendingVerification('payment-3')
    expect(readPendingVerification('payment-3')).toBeNull()
  })
})
