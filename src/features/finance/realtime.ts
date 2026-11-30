// Tiny event bus decoupling the realtime subscription from the UI notice.
// A burst of row changes (e.g. payment capture touching orders + ledger +
// payments) collapses into a single calm notification.

export interface RealtimeNoticeEvent {
  id: number
  message: string
  createdAt: number
}

type Listener = (event: RealtimeNoticeEvent) => void

const listeners = new Set<Listener>()
let counter = 0
let lastMessage = ''
let lastAt = 0

/** Same wording repeated inside this window is treated as the same update. */
const DEDUPE_WINDOW_MS = 1500
/**
 * Different wording inside this window is part of the same underlying burst
 * (one capture writes orders + payments + ledger_entries, each with its own
 * sentence). Collapsing to the first — keep the caption, drop the echo — turns
 * a 3-toast cascade into one honest notice.
 */
const BURST_WINDOW_MS = 1200

export function emitRealtimeNotice(message: string): void {
  const now = Date.now()
  if (message === lastMessage && now - lastAt < DEDUPE_WINDOW_MS) return
  if (now - lastAt < BURST_WINDOW_MS) {
    lastAt = now
    return
  }
  lastMessage = message
  lastAt = now
  counter += 1
  const event: RealtimeNoticeEvent = { id: counter, message, createdAt: now }
  for (const listener of listeners) listener(event)
}

export function subscribeRealtimeNotice(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Test-only: clear dedupe state so suites do not leak into each other. */
export function __resetRealtimeNoticeForTests(): void {
  listeners.clear()
  counter = 0
  lastMessage = ''
  lastAt = 0
}
