import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRealtimeInvalidateBatcher } from './realtimeInvalidate'

/**
 * Phase 16 acceptance #1: a burst of postgres_changes events coalesces so
 * every distinct watched table refetches exactly once per burst — no
 * redundant invalidation storms.
 */

afterEach(() => {
  vi.useRealTimers()
})

function fakeClock() {
  const setTimeoutSpy = vi.fn((fn: () => void, ms: number) => {
    return window.setTimeout(fn, ms)
  })
  const clearTimeoutSpy = vi.fn((handle: unknown) => {
    window.clearTimeout(handle as number)
  })
  return { clock: { setTimeout: setTimeoutSpy, clearTimeout: clearTimeoutSpy }, setTimeoutSpy }
}

describe('realtime invalidate batcher', () => {
  it('coalesces a burst on one table into a single flush', async () => {
    vi.useFakeTimers()
    const { clock, setTimeoutSpy } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    const invalidate = vi.fn()

    for (let i = 0; i < 5; i++) batcher.queue(invalidate)

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledTimes(0)

    await vi.advanceTimersByTimeAsync(750)
    expect(invalidate).toHaveBeenCalledTimes(1)
    batcher.cancel()
  })

  it('flushes each distinct task exactly once per burst', async () => {
    vi.useFakeTimers()
    const { clock } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    const orders = vi.fn()
    const payments = vi.fn()

    batcher.queue(orders)
    batcher.queue(payments)
    batcher.queue(orders)
    batcher.queue(orders)

    await vi.advanceTimersByTimeAsync(750)
    expect(orders).toHaveBeenCalledTimes(1)
    expect(payments).toHaveBeenCalledTimes(1)
  })

  it('extends the trailing window to later events in the same burst', async () => {
    vi.useFakeTimers()
    const { clock, setTimeoutSpy } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    const first = vi.fn()
    const second = vi.fn()

    batcher.queue(first)
    await vi.advanceTimersByTimeAsync(200)
    batcher.queue(second)

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(550)
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('flush() runs pending tasks immediately and clears the timer', async () => {
    vi.useFakeTimers()
    const { clock } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    const invalidate = vi.fn()

    batcher.queue(invalidate)
    batcher.flush()

    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(batcher.pendingCount).toBe(0)

    await vi.advanceTimersByTimeAsync(750)
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('cancel() discards queued tasks and prevents later flushes', async () => {
    vi.useFakeTimers()
    const { clock } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    const invalidate = vi.fn()

    batcher.queue(invalidate)
    batcher.cancel()

    await vi.advanceTimersByTimeAsync(750)
    expect(invalidate).not.toHaveBeenCalled()
    expect(batcher.pendingCount).toBe(0)
  })

  it('tracks the pending count', () => {
    const { clock } = fakeClock()
    const batcher = createRealtimeInvalidateBatcher(750, clock)
    expect(batcher.pendingCount).toBe(0)
    batcher.queue(() => undefined)
    expect(batcher.pendingCount).toBe(1)
    batcher.queue(() => undefined)
    expect(batcher.pendingCount).toBe(2)
  })
})