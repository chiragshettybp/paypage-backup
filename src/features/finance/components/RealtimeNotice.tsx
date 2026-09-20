import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { subscribeRealtimeNotice, type RealtimeNoticeEvent } from '../realtime'

const AUTO_DISMISS_MS = 5000
const MAX_VISIBLE = 3

/**
 * Calm, non-blocking confirmation that live data just changed. Screen readers
 * announce it politely; sighted users can dismiss it; it never traps focus.
 */
export function RealtimeNotice() {
  const [notices, setNotices] = useState<RealtimeNoticeEvent[]>([])

  useEffect(() => {
    return subscribeRealtimeNotice((event) => {
      setNotices((current) => [...current.filter((n) => n.id !== event.id), event].slice(-MAX_VISIBLE))
    })
  }, [])

  useEffect(() => {
    if (notices.length === 0) return
    const timers = notices.map((notice) =>
      window.setTimeout(() => {
        setNotices((current) => current.filter((n) => n.id !== notice.id))
      }, AUTO_DISMISS_MS),
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [notices])

  function dismiss(id: number) {
    setNotices((current) => current.filter((notice) => notice.id !== id))
  }

  if (notices.length === 0) return null

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
      aria-live="polite"
      aria-atomic="false"
    >
      {notices.map((notice) => (
        <div
          key={notice.id}
          role="status"
          className="notice-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-border bg-surface p-3 shadow-lg"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/20 text-foreground">
            <BellRing className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Refreshed</p>
            <p className="text-xs text-muted">{notice.message}</p>
          </div>
          <button
            type="button"
            onClick={() => dismiss(notice.id)}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            aria-label="Dismiss notification"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
