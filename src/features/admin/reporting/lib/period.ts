import { isValidDateString } from '../../../../lib/listUrlState'
import { addDays, todayDate } from '../../overview/lib/period'

/** Reporting range (Revenue/Profit) — independent of the Overview's 90-day
 *  cap so reports can span up to the RPC's 365-day limit. */
export interface ReportRange {
  from: string
  to: string
}

export interface ReportPreset {
  key: '7d' | '30d' | '90d' | '365d'
  label: string
  days: number
}

export const REPORT_PRESETS: readonly ReportPreset[] = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: '365d', label: '12 months', days: 365 },
]

export const REPORT_DEFAULT_PRESET: ReportPreset['key'] = '30d'

export const REPORT_MAX_WINDOW_DAYS = 365

const DEFAULT_PRESET = REPORT_PRESETS.find((preset) => preset.key === REPORT_DEFAULT_PRESET) ?? REPORT_PRESETS[1]

export function reportPresetRange(preset: ReportPreset['key'], now = new Date()): ReportRange {
  const to = todayDate(now)
  const days = REPORT_PRESETS.find((p) => p.key === preset)?.days ?? DEFAULT_PRESET.days
  return { from: addDays(to, -(days - 1)), to }
}

export function reportPresetKeyForRange(range: ReportRange, now = new Date()): ReportPreset['key'] | null {
  for (const preset of REPORT_PRESETS) {
    const candidate = reportPresetRange(preset.key, now)
    if (candidate.from === range.from && candidate.to === range.to) return preset.key
  }
  return null
}

export interface ResolvedReportRange {
  range: ReportRange
  error: string | null
}

export function resolveReportRange(
  fromRaw: string | null,
  toRaw: string | null,
  now = new Date(),
): ResolvedReportRange {
  const parsedFrom = fromRaw !== null && isValidDateString(fromRaw) ? fromRaw : null
  const parsedTo = toRaw !== null && isValidDateString(toRaw) ? toRaw : null

  if (parsedFrom === null || parsedTo === null) {
    return { range: reportPresetRange(REPORT_DEFAULT_PRESET, now), error: null }
  }
  if (parsedFrom > parsedTo) {
    return { range: { from: parsedFrom, to: parsedTo }, error: 'The "From" date must not be later than "To".' }
  }
  const [year, month, day] = parsedFrom.split('-').map(Number)
  const fromMs = Date.UTC(year, month - 1, day)
  const [y2, m2, d2] = parsedTo.split('-').map(Number)
  const toMs = Date.UTC(y2, m2 - 1, d2)
  const days = Math.round((toMs - fromMs) / 86_400_000) + 1
  if (days > REPORT_MAX_WINDOW_DAYS) {
    return {
      range: { from: parsedFrom, to: parsedTo },
      error: `The report period can cover at most ${REPORT_MAX_WINDOW_DAYS} days.`,
    }
  }
  return { range: { from: parsedFrom, to: parsedTo }, error: null }
}

export function toRpcRange(range: ReportRange): { from: string; to: string } {
  return { from: `${range.from}T00:00:00.000Z`, to: `${range.to}T23:59:59.999Z` }
}

export const REPORT_BUCKETS: readonly { value: 'day' | 'week' | 'month'; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
]

const BUCKET_RE = /^(day|week|month)$/

export function parseBucket(raw: string | null): 'day' | 'week' | 'month' {
  return raw !== null && BUCKET_RE.test(raw) ? (raw as 'day' | 'week' | 'month') : 'day'
}