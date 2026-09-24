import { describe, expect, it } from 'vitest'
import {
  REPORT_BUCKETS,
  REPORT_DEFAULT_PRESET,
  REPORT_MAX_WINDOW_DAYS,
  parseBucket,
  reportPresetKeyForRange,
  reportPresetRange,
  resolveReportRange,
  toRpcRange,
} from './period'

const NOW = new Date(2026, 8, 21, 12, 0, 0)

describe('report presets', () => {
  it('computes the last 7, 30, 90 and 365 days from today', () => {
    expect(reportPresetRange('7d', NOW)).toEqual({ from: '2026-09-15', to: '2026-09-21' })
    expect(reportPresetRange('30d', NOW)).toEqual({ from: '2026-08-23', to: '2026-09-21' })
    expect(reportPresetRange('90d', NOW)).toEqual({ from: '2026-06-24', to: '2026-09-21' })
    expect(reportPresetRange('365d', NOW)).toEqual({ from: '2025-09-22', to: '2026-09-21' })
  })

  it('uses the 30-day preset as the default', () => {
    expect(REPORT_DEFAULT_PRESET).toBe('30d')
  })

  it('identifies the matching preset for a range', () => {
    const range = reportPresetRange('7d', NOW)
    expect(reportPresetKeyForRange(range, NOW)).toBe('7d')
    expect(reportPresetKeyForRange({ from: '2026-08-01', to: '2026-08-30' }, NOW)).toBeNull()
  })

  it('caps the window at the RPC limit', () => {
    expect(REPORT_MAX_WINDOW_DAYS).toBe(365)
  })
})

describe('resolveReportRange', () => {
  it('falls back to the default 30 days when the URL is empty', () => {
    expect(resolveReportRange(null, null, NOW)).toEqual({ range: reportPresetRange('30d', NOW), error: null })
  })

  it('falls back when a date is missing or malformed', () => {
    expect(resolveReportRange('2026-09-01', null, NOW).error).toBeNull()
    expect(resolveReportRange(null, '2026-09-01', NOW).error).toBeNull()
    expect(resolveReportRange('2026-99-99', '2026-09-21', NOW)).toEqual({
      range: reportPresetRange('30d', NOW),
      error: null,
    })
  })

  it('accepts a valid ranged window', () => {
    expect(resolveReportRange('2026-09-01', '2026-09-30', NOW)).toEqual({
      range: { from: '2026-09-01', to: '2026-09-30' },
      error: null,
    })
  })

  it('rejects a reversed range', () => {
    const result = resolveReportRange('2026-09-30', '2026-09-01', NOW)
    expect(result.error).toMatch(/must not be later/)
  })

  it('rejects a window wider than the maximum', () => {
    const result = resolveReportRange('2025-09-21', '2026-09-21', NOW)
    expect(result.error).toMatch(/365 days/)
  })
})

describe('toRpcRange', () => {
  it('turns day boundaries into full timestamps', () => {
    expect(toRpcRange({ from: '2026-09-01', to: '2026-09-30' })).toEqual({
      from: '2026-09-01T00:00:00.000Z',
      to: '2026-09-30T23:59:59.999Z',
    })
  })
})

describe('parseBucket', () => {
  it('accepts the supported bucket values', () => {
    expect(parseBucket('day')).toBe('day')
    expect(parseBucket('week')).toBe('week')
    expect(parseBucket('month')).toBe('month')
    expect(REPORT_BUCKETS.map((b) => b.value)).toEqual(['day', 'week', 'month'])
  })

  it('falls back to daily for unknown or empty values', () => {
    expect(parseBucket(null)).toBe('day')
    expect(parseBucket('year')).toBe('day')
    expect(parseBucket('')).toBe('day')
  })
})