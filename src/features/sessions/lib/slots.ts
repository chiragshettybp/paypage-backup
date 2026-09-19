import { formatDate, formatTime } from '../../../lib/format'
import type { SessionSlot, SlotStatus } from '../../../lib/types'
import type { StatusTone } from '../../../components/ui/StatusPill'

export const SLOT_STATUS_META: Record<SlotStatus, { label: string; tone: StatusTone }> = {
  available: { label: 'Available', tone: 'green' },
  reserved: { label: 'Reserved', tone: 'amber' },
  booked: { label: 'Booked', tone: 'blue' },
  cancelled: { label: 'Cancelled', tone: 'slate' },
}

export interface SlotTime {
  start_time: string
  end_time: string
}

export interface GenerateSlotsInput {
  date: string
  startTime: string
  endTime: string
  durationMinutes: number
  gapMinutes?: number
}

export type GenerateSlotsResult =
  | { ok: true; slots: SlotTime[] }
  | { ok: false; error: string }

function localDateTimeToDate(date: string, time: string): Date | null {
  if (!date || !time) return null
  const value = new Date(`${date}T${time}:00`)
  if (Number.isNaN(value.getTime())) return null
  return value
}

export function generateSlots(input: GenerateSlotsInput): GenerateSlotsResult {
  const { date, startTime, endTime, durationMinutes } = input
  const gapMinutes = input.gapMinutes ?? 0

  if (!date) return { ok: false, error: 'Pick a date.' }
  if (!startTime || !endTime) return { ok: false, error: 'Pick a start and end time.' }
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0)
    return { ok: false, error: 'Set a valid session duration first.' }
  if (gapMinutes < 0) return { ok: false, error: 'Gap can’t be negative.' }

  const windowStart = localDateTimeToDate(date, startTime)
  const windowEnd = localDateTimeToDate(date, endTime)
  if (!windowStart || !windowEnd) return { ok: false, error: 'Those times look invalid.' }
  if (windowEnd <= windowStart) return { ok: false, error: 'End time must be after start time.' }

  const stepMs = (durationMinutes + gapMinutes) * 60_000
  const durationMs = durationMinutes * 60_000
  const now = Date.now()

  const slots: SlotTime[] = []
  for (let cursor = windowStart.getTime(); cursor + durationMs <= windowEnd.getTime(); cursor += stepMs) {
    slots.push({
      start_time: new Date(cursor).toISOString(),
      end_time: new Date(cursor + durationMs).toISOString(),
    })
  }

  if (slots.length === 0)
    return { ok: false, error: 'That window is shorter than one session. Widen it or reduce the duration.' }

  const past = slots.find((slot) => new Date(slot.start_time).getTime() <= now)
  if (past) return { ok: false, error: 'Slots must be in the future. Pick a later time.' }

  return { ok: true, slots }
}

export function findConflictingIndices(candidates: SlotTime[], existing: SessionSlot[]): number[] {
  const active = existing.filter((slot) => slot.status !== 'cancelled')
  const conflicts: number[] = []
  candidates.forEach((candidate, index) => {
    const cs = new Date(candidate.start_time).getTime()
    const ce = new Date(candidate.end_time).getTime()
    const overlaps = active.some((slot) => {
      const es = new Date(slot.start_time).getTime()
      const ee = new Date(slot.end_time).getTime()
      return cs < ee && ce > es
    })
    if (overlaps) conflicts.push(index)
  })
  return conflicts
}

export function groupSlotsByDate(slots: SessionSlot[]): { date: string; slots: SessionSlot[] }[] {
  const groups = new Map<string, SessionSlot[]>()
  const sorted = [...slots].sort(
    (a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
  )
  for (const slot of sorted) {
    const key = new Date(slot.start_time).toISOString().slice(0, 10)
    const bucket = groups.get(key) ?? []
    bucket.push(slot)
    groups.set(key, bucket)
  }
  return Array.from(groups.entries()).map(([date, group]) => ({ date, slots: group }))
}

export function isSlotEditable(status: SlotStatus): boolean {
  return status === 'available' || status === 'cancelled'
}

export function slotRangeLabel(slot: Pick<SessionSlot, 'start_time' | 'end_time' | 'status'>): string {
  return `${formatTime(slot.start_time)} – ${formatTime(slot.end_time)}`
}

export function slotDateLabel(dateKey: string): string {
  return formatDate(`${dateKey}T00:00:00`)
}

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayInputValue(): string {
  return toDateInputValue(new Date())
}
