import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  __resetRealtimeNoticeForTests,
  emitRealtimeNotice,
  subscribeRealtimeNotice,
  type RealtimeNoticeEvent,
} from './realtime'

describe('realtime notice coalescing', () => {
  let received: RealtimeNoticeEvent[]
  let unsubscribe: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    __resetRealtimeNoticeForTests()
    received = []
    unsubscribe = subscribeRealtimeNotice((event) => received.push(event))
  })

  afterEach(() => {
    unsubscribe()
    vi.useRealTimers()
  })

  it('emits a single message', () => {
    emitRealtimeNotice('A payment just updated.')
    expect(received).toHaveLength(1)
    expect(received[0].message).toBe('A payment just updated.')
  })

  it('drops the same wording repeated inside the dedupe window', () => {
    emitRealtimeNotice('A payment just updated.')
    vi.advanceTimersByTime(500)
    emitRealtimeNotice('A payment just updated.')
    expect(received).toHaveLength(1)
  })

  it('collapses different wording from the same burst into the first notice', () => {
    emitRealtimeNotice('A payment just updated.')
    vi.advanceTimersByTime(50)
    emitRealtimeNotice('Your balance just updated.')
    vi.advanceTimersByTime(50)
    emitRealtimeNotice('An order just updated.')
    expect(received).toHaveLength(1)
    expect(received[0].message).toBe('A payment just updated.')
  })

  it('emits again once the burst window has passed', () => {
    emitRealtimeNotice('A payment just updated.')
    vi.advanceTimersByTime(2000)
    emitRealtimeNotice('Your balance just updated.')
    expect(received.map((e) => e.message)).toEqual([
      'A payment just updated.',
      'Your balance just updated.',
    ])
  })

  it('assigns monotonic ids and timestamps', () => {
    emitRealtimeNotice('first')
    vi.advanceTimersByTime(2000)
    emitRealtimeNotice('second')
    expect(received[1].id).toBe(received[0].id + 1)
    expect(received[1].createdAt).toBeGreaterThanOrEqual(received[0].createdAt)
  })

  it('stops delivering after unsubscribe', () => {
    unsubscribe()
    emitRealtimeNotice('after unsubscribe')
    expect(received).toHaveLength(0)
  })
})
