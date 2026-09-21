import { useMemo, useState } from 'react'
import { Button, toast } from '@heroui/react'
import { CalendarPlus, Lock, RotateCcw, Trash2, X } from 'lucide-react'
import { StatusPill } from '../../../components/ui/StatusPill'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { formatTime } from '../../../lib/format'
import type { Session, SessionSlot } from '../../../lib/types'
import { useCancelSlot, useCreateSlots, useDeleteSlot, useSlotStatus } from '../hooks/useSessionMutations'
import {
  SLOT_STATUS_META,
  findConflictingIndices,
  generateSlots,
  groupSlotsByDate,
  slotDateLabel,
  slotRangeLabel,
  todayInputValue,
} from '../lib/slots'

interface SlotEditorProps {
  session: Session
  slots: SessionSlot[]
  isLoading: boolean
  isError: boolean
  isRetrying?: boolean
  onRetry: () => void
}

const inputClass =
  'h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

export function SlotEditor({ session, slots, isLoading, isError, isRetrying = false, onRetry }: SlotEditorProps) {
  const [date, setDate] = useState(todayInputValue())
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('12:00')

  const createMutation = useCreateSlots()
  const cancelMutation = useCancelSlot()
  const restoreMutation = useSlotStatus()
  const deleteMutation = useDeleteSlot()

  const generation = useMemo(
    () =>
      generateSlots({
        date,
        startTime,
        endTime,
        durationMinutes: session.duration_minutes,
      }),
    [date, startTime, endTime, session.duration_minutes],
  )

  const conflicts = useMemo(() => {
    if (!generation.ok) return []
    return findConflictingIndices(generation.slots, slots)
  }, [generation, slots])

  const groups = useMemo(() => groupSlotsByDate(slots), [slots])

  function handleGenerate() {
    if (!generation.ok) return
    if (conflicts.length > 0) {
      toast.danger(
        `${conflicts.length} generated ${conflicts.length === 1 ? 'slot overlaps' : 'slots overlap'} your existing times.`,
      )
      return
    }
    createMutation.mutate(
      { sessionId: session.id, slots: generation.slots },
      {
        onSuccess: () => toast.success(`${generation.slots.length} slots added.`),
        onError: (error: unknown) =>
          toast.danger(error instanceof Error ? error.message : 'Could not add the slots.'),
      },
    )
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-xl border border-border bg-surface shadow-sm p-4 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-foreground">Add availability</h2>
          <p className="text-xs text-muted">
            Pick a window and we’ll generate back-to-back {session.duration_minutes}-minute slots in your local time.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="slot-date" className="text-sm font-medium text-foreground">
              Date
            </label>
            <input
              id="slot-date"
              type="date"
              className={inputClass}
              value={date}
              min={todayInputValue()}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="slot-start" className="text-sm font-medium text-foreground">
              From
            </label>
            <input
              id="slot-start"
              type="time"
              className={inputClass}
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="slot-end" className="text-sm font-medium text-foreground">
              To
            </label>
            <input
              id="slot-end"
              type="time"
              className={inputClass}
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            onPress={handleGenerate}
            isPending={createMutation.isPending}
            isDisabled={!generation.ok || conflicts.length > 0}
          >
            <CalendarPlus className="size-4" aria-hidden="true" />
            {generation.ok ? `Add ${generation.slots.length} slots` : 'Add slots'}
          </Button>
          {!generation.ok ? (
            <p role="alert" className="text-xs text-danger">
              {generation.error}
            </p>
          ) : conflicts.length > 0 ? (
            <p role="alert" className="text-xs text-danger">
              Overlaps {conflicts.length} existing {conflicts.length === 1 ? 'slot' : 'slots'}.
            </p>
          ) : (
            <p className="text-xs text-muted">
              {generation.slots.length} slots · {formatTime(generation.slots[0].start_time)} –{' '}
              {formatTime(generation.slots[generation.slots.length - 1].end_time)}
            </p>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Scheduled slots</h2>

        {isLoading ? (
          <ListSkeleton rows={3} />
        ) : isError ? (
          <ErrorState
            title="We couldn’t load your slots"
            description="Something went wrong while fetching availability. Please try again."
            isRetrying={isRetrying}
            onRetry={onRetry}
          />
        ) : slots.length === 0 ? (
          <EmptyState
            icon={CalendarPlus}
            title="No slots yet"
            description="Add an availability window above to create bookable times."
          />
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.date} className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
                <p className="border-b border-separator px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  {slotDateLabel(group.date)}
                </p>
                <ul className="divide-y divide-separator">
                  {group.slots.map((slot) => {
                    const meta = SLOT_STATUS_META[slot.status]
                    const isBookedLike = slot.status === 'booked' || slot.status === 'reserved'
                    return (
                      <li key={slot.id} className="flex items-center gap-3 px-4 py-3">
                        <span className="min-w-32 text-sm font-medium text-foreground tabular-nums">
                          {slotRangeLabel(slot)}
                        </span>
                        <StatusPill tone={meta.tone} label={meta.label} />
                        <div className="flex-1" />
                        {isBookedLike ? (
                          <span className="inline-flex items-center gap-1 text-xs text-muted">
                            <Lock className="size-3.5" aria-hidden="true" />
                            Managed by bookings
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            {slot.status === 'available' ? (
                              <Button
                                size="md"
                                variant="tertiary"
                                className="min-h-11"
                                isDisabled={cancelMutation.isPending}
                                onPress={() =>
                                  cancelMutation.mutate(
                                    { slotId: slot.id, sessionId: session.id },
                                    {
                                      onSuccess: () => toast.success('Slot cancelled.'),
                                      onError: (error: unknown) =>
                                        toast.danger(error instanceof Error ? error.message : 'Could not cancel the slot.'),
                                    },
                                  )
                                }
                              >
                                <X className="size-4" aria-hidden="true" />
                                Cancel
                              </Button>
                            ) : (
                              <Button
                                size="md"
                                variant="tertiary"
                                className="min-h-11"
                                isDisabled={restoreMutation.isPending}
                                onPress={() =>
                                  restoreMutation.mutate(
                                    { slotId: slot.id, sessionId: session.id, status: 'available' },
                                    {
                                      onSuccess: () => toast.success('Slot restored.'),
                                      onError: (error: unknown) =>
                                        toast.danger(error instanceof Error ? error.message : 'Could not restore the slot.'),
                                    },
                                  )
                                }
                              >
                                <RotateCcw className="size-4" aria-hidden="true" />
                                Restore
                              </Button>
                            )}
                            <Button
                              size="md"
                              variant="tertiary"
                              isIconOnly
                              className="min-h-11 min-w-11"
                              aria-label="Delete slot"
                              isDisabled={deleteMutation.isPending}
                              onPress={() =>
                                deleteMutation.mutate(
                                  { slotId: slot.id, sessionId: session.id },
                                  {
                                    onSuccess: () => toast.success('Slot deleted.'),
                                    onError: (error: unknown) =>
                                      toast.danger(error instanceof Error ? error.message : 'Could not delete the slot.'),
                                  },
                                )
                              }
                            >
                              <Trash2 className="size-4 text-danger" aria-hidden="true" />
                            </Button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
