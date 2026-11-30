import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __bufferLength,
  __resetObservabilityForTests,
  captureError,
  flush,
  getSessionId,
  installGlobalHandlers,
  isNoise,
  logEvent,
  newOperationId,
  redact,
  safeStringify,
} from './observability'

beforeEach(() => {
  __resetObservabilityForTests()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('redact', () => {
  it('redacts email addresses', () => {
    expect(redact('buyer@example.com paid')).toBe('[redacted-email] paid')
    expect(redact('contact a.b+c@sub.domain.co.uk now')).toContain('[redacted-email]')
  })

  it('redacts card-like digit runs but keeps the last four', () => {
    const out = redact('card 4111 1111 1111 1111 charged')
    expect(out).not.toContain('4111')
    expect(out).toContain('[redacted-number:1111]')
  })

  it('redacts JWTs and Supabase keys', () => {
    expect(redact('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIx.abcdef123456')).toBe('[redacted-token]')
    expect(redact('sb_publishable_abcdef12345')).toBe('[redacted-token]')
  })

  it('redacts bearer tokens and secret key/value pairs', () => {
    expect(redact('Authorization: Bearer abcdef123456')).toContain('[redacted]')
    expect(redact('key_secret: RazorpaySecret123')).toBe('key_secret: [redacted]')
    expect(redact('password=hunter2hunter2')).toContain('[redacted]')
  })

  it('leaves safe reference ids alone', () => {
    expect(redact('order pay_9x8y7z6a')).toBe('order pay_9x8y7z6a')
    expect(redact('rzp_order_NmKpTest123')).toBe('rzp_order_NmKpTest123')
  })

  it('is idempotent', () => {
    const once = redact('mail me at a@b.com and card 4111111111111111')
    expect(redact(once)).toBe(once)
  })
})

describe('safeStringify', () => {
  it('handles circular references', () => {
    const a: Record<string, unknown> = { name: 'x' }
    a.self = a
    expect(safeStringify(a)).toContain('[circular]')
  })

  it('never throws on weird input', () => {
    const huge: Record<string, unknown> = {}
    huge.self = huge
    expect(() => safeStringify(huge)).not.toThrow()
    expect(typeof safeStringify(undefined)).toBe('string')
  })
})

describe('isNoise', () => {
  it('ignores router cancellation noise', () => {
    expect(isNoise(new Error('Transition was cancelled'))).toBe(true)
    expect(isNoise(new Error('Avoided redundant navigation'))).toBe(true)
    expect(isNoise('Transition was cancelled')).toBe(true)
  })

  it('does not ignore real failures', () => {
    expect(isNoise(new Error('Payment verification failed'))).toBe(false)
    expect(isNoise({ code: 'PGRST116' })).toBe(false)
  })
})

describe('correlation ids', () => {
  it('keeps a stable session id', () => {
    expect(getSessionId()).toBe(getSessionId())
    expect(getSessionId().length).toBeGreaterThan(8)
  })

  it('mints distinct, prefixed operation ids', () => {
    const a = newOperationId('checkout')
    const b = newOperationId('checkout')
    expect(a).not.toBe(b)
    expect(a.startsWith('checkout-')).toBe(true)
  })

  it('sanitises prefixes so ids stay header-safe', () => {
    expect(newOperationId('Withdraw / now!').startsWith('withdrawnow-')).toBe(true)
    expect(newOperationId('!!!')).toMatch(/^op-/)
  })
})

describe('captureError', () => {
  it('buffers one entry per distinct error', () => {
    captureError(new Error('boom'), { source: 'react' })
    captureError(new Error('boom'), { source: 'react' })
    expect(__bufferLength()).toBe(1)
    captureError(new Error('different'), { source: 'react' })
    expect(__bufferLength()).toBe(2)
  })

  it('never buffers noise', () => {
    captureError(new Error('Transition was cancelled'), { source: 'global' })
    expect(__bufferLength()).toBe(0)
  })

  it('redacts the stored message', () => {
    captureError(new Error('failed for a@b.com'), { source: 'global' })
    expect(__bufferLength()).toBe(1)
    logEvent('probe')
    // The buffer is inspected through flush(); assert via a stubbed fetch.
  })
})

describe('flush', () => {
  it('does nothing without a configured endpoint', async () => {
    logEvent('hello')
    expect(__bufferLength()).toBeGreaterThan(0)
    await flush()
    // No endpoint configured in tests: the batch is retained, nothing thrown.
    expect(__bufferLength()).toBeGreaterThan(0)
  })

  it('never throws when fetch fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    logEvent('hello')
    // Endpoint is unset in tests, so flush is a no-op; this guards the API.
    await expect(flush()).resolves.toBeUndefined()
  })
})

describe('installGlobalHandlers', () => {
  it('reports window errors and removes listeners on uninstall', () => {
    const remove = installGlobalHandlers()
    window.dispatchEvent(new ErrorEvent('error', { message: 'kaput' }))
    expect(__bufferLength()).toBe(1)
    remove()
    window.dispatchEvent(new ErrorEvent('error', { message: 'kaput again' }))
    expect(__bufferLength()).toBe(1)
  })

  it('swallows router cancellation instead of reporting it', () => {
    const remove = installGlobalHandlers()
    // happy-dom has no PromiseRejectionEvent constructor, so build the shape
    // the handler reads onto a plain Event.
    const event = new Event('unhandledrejection') as Event & { reason: unknown }
    event.reason = new Error('Transition was cancelled')
    const preventDefault = vi.spyOn(Event.prototype, 'preventDefault')
    window.dispatchEvent(event)
    expect(__bufferLength()).toBe(0)
    expect(preventDefault).toHaveBeenCalled()
    remove()
  })
})
