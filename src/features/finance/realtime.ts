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

const DEDUPE_WINDOW_MS = 1500

export function emitRealtimeNotice(message: string): void {
  const now = Date.now()
  if (message === lastMessage && now - lastAt < DEDUPE_WINDOW_MS) return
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
