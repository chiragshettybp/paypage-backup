/**
 * Coalescing invalidator for the admin realtime listener (Phase 16).
 *
 * A webhook storm / bulk import can fire many postgres_changes events on one
 * table inside a short burst. Queuing one task per event and flushing on a
 * trailing window collapses the burst into ONE invocation per distinct task
 * (TanStack already merges identical/overlapping invalidateScopes server-side,
 * so calling `invalidateQueries` once per affected surface is what refetches
 * exactly once per burst — acceptance #1 "single refetch per burst").
 *
 * Pure + clock-injected so the vitest suite can prove the coalescing with
 * fake timers.
 */
export interface RealtimeInvalidateBatcher {
  /** Enqueue a task; the flush timer is (re)armed only if one isn't already
   *  running, giving a trailing window measured from the FIRST event. */
  queue(task: () => void): void
  /** Flush immediately (outstanding timer cancelled, pending tasks run once). */
  flush(): void
  /** Discard the timer and any still-queued tasks (cleanup on unmount). */
  cancel(): void
  readonly pendingCount: number
}

export interface RealtimeInvalidateClock {
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

export function createRealtimeInvalidateBatcher(
  windowMs: number,
  clock: RealtimeInvalidateClock,
): RealtimeInvalidateBatcher {
  const tasks = new Set<() => void>()
  let handle: unknown | undefined

  const flushTasks = () => {
    handle = undefined
    if (tasks.size === 0) return
    const snapshot = [...tasks]
    tasks.clear()
    for (const task of snapshot) task()
  }

  return {
    queue(task: () => void) {
      tasks.add(task)
      if (handle === undefined) {
        handle = clock.setTimeout(flushTasks, windowMs)
      }
    },
    flush() {
      if (handle !== undefined) {
        clock.clearTimeout(handle)
        handle = undefined
      }
      flushTasks()
    },
    cancel() {
      if (handle !== undefined) {
        clock.clearTimeout(handle)
        handle = undefined
      }
      tasks.clear()
    },
    get pendingCount() {
      return tasks.size
    },
  }
}