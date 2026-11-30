import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearWithdrawalIdempotencyKey, withdrawalIdempotencyKey } from './idempotency'

describe('withdrawal attempt keys', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })
  afterEach(() => {
    sessionStorage.clear()
  })

  it('reuses one key for a retried attempt of the same amount', () => {
    const first = withdrawalIdempotencyKey('user-1', 500)
    const retry = withdrawalIdempotencyKey('user-1', 500)
    expect(retry).toBe(first)
  })

  it('uses different keys for different amounts', () => {
    expect(withdrawalIdempotencyKey('user-1', 500)).not.toBe(
      withdrawalIdempotencyKey('user-1', 600),
    )
  })

  it('isolates keys per creator', () => {
    expect(withdrawalIdempotencyKey('user-1', 500)).not.toBe(
      withdrawalIdempotencyKey('user-2', 500),
    )
  })

  it('mints a fresh key once the confirmed attempt is cleared', () => {
    const first = withdrawalIdempotencyKey('user-1', 500)
    clearWithdrawalIdempotencyKey('user-1', 500)
    expect(withdrawalIdempotencyKey('user-1', 500)).not.toBe(first)
  })

  it('namespaces the key with the creator id and a wd_ prefix', () => {
    expect(withdrawalIdempotencyKey('user-1', 500)).toMatch(/^wd_user-1_/)
  })

  it('still returns a usable key when sessionStorage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const key = withdrawalIdempotencyKey('user-1', 500)
    expect(key).toMatch(/^wd_user-1_/)
  })
})
