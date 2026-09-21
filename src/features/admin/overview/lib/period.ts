import { isValidDateString } from '../../../../lib/listUrlState'

export interface OverviewRange {
  from: string
  to: string
}

export interface OverviewPreset {
  key: '7d' | '30d' | '90d'
  label: string
  days: number
}

export const OVERVIEW_PRESETS: readonly OverviewPreset[] = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
]

export const OVERVIEW_DEFAULT_PRESET: OverviewPreset['key'] = '30d'

export const OVERVIEW_MAX_WINDOW_DAYS = 90

const DEFAULT_PRESET = OVERVIEW_PRESETS.find((preset) => preset.key === OVERVIEW_DEFAULT_PRESET) ?? OVERVIEW_PRESETS[1]

function toDateString(date: Date): string {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function todayDate(now = new Date()): string {
  return toDateString(now)
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const result = new Date(Date.UTC(year, month - 1, day + days))
  const resultMonth = `${result.getUTCMonth() + 1}`.padStart(2, '0')
  const resultDay = `${result.getUTCDate()}`.padStart(2, '0')
  return `${result.getUTCFullYear()}-${resultMonth}-${resultDay}`
}

export function presetRange(preset: OverviewPreset['key'], now = new Date()): OverviewRange {
  const to = todayDate(now)
  const days = OVERVIEW_PRESETS.find((p) => p.key === preset)?.days ?? DEFAULT_PRESET.days
  return { from: addDays(to, -(days - 1)), to }
}

export function dayCount(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00.000Z`).getTime()
  const end = new Date(`${to}T00:00:00.000Z`).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0
  return Math.round((end - start) / 86_400_000) + 1
}

export function presetKeyForRange(range: OverviewRange, now = new Date()): OverviewPreset['key'] | null {
  for (const preset of OVERVIEW_PRESETS) {
    const candidate = presetRange(preset.key, now)
    if (candidate.from === range.from && candidate.to === range.to) return preset.key
  }
  return null
}

export interface ResolvedOverviewRange {
  range: OverviewRange
  error: string | null
}

export function resolveOverviewRange(
  fromRaw: string | null,
  toRaw: string | null,
  now = new Date(),
): ResolvedOverviewRange {
  const parsedFrom = fromRaw !== null && isValidDateString(fromRaw) ? fromRaw : null
  const parsedTo = toRaw !== null && isValidDateString(toRaw) ? toRaw : null

  if (parsedFrom === null || parsedTo === null) {
    return { range: presetRange(OVERVIEW_DEFAULT_PRESET, now), error: null }
  }
  if (parsedFrom > parsedTo) {
    return { range: { from: parsedFrom, to: parsedTo }, error: 'The "From" date must not be later than "To".' }
  }
  if (dayCount(parsedFrom, parsedTo) > OVERVIEW_MAX_WINDOW_DAYS) {
    return {
      range: { from: parsedFrom, to: parsedTo },
      error: `The overview period can cover at most ${OVERVIEW_MAX_WINDOW_DAYS} days.`,
    }
  }
  return { range: { from: parsedFrom, to: parsedTo }, error: null }
}

export function toRpcRange(range: OverviewRange): { from: string; to: string } {
  return { from: `${range.from}T00:00:00.000Z`, to: `${range.to}T23:59:59.999Z` }
}