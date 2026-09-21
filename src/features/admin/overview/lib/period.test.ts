import { describe, expect, it } from 'vitest'
import {
  OVERVIEW_DEFAULT_PRESET,
  OVERVIEW_MAX_WINDOW_DAYS,
  dayCount,
  presetKeyForRange,
  presetRange,
  resolveOverviewRange,
  toRpcRange,
} from './period'

const NOW = new Date(2026, 8, 21, 12, 0, 0)

describe('period presets', () => {
  it('computes the last 7, 30 and 90 days from today', () => {
    expect(presetRange('7d', NOW)).toEqual({ from: '2026-09-15', to: '2026-09-21' })
    expect(presetRange('30d', NOW)).toEqual({ from: '2026-08-23', to: '2026-09-21' })
    expect(presetRange('90d', NOW)).toEqual({ from: '2026-06-24', to: '2026-09-21' })
  })

  it('uses the 30-day preset as the default', () => {
    expect(OVERVIEW_DEFAULT_PRESET).toBe('30d')
    expect(dayCount(presetRange(OVERVIEW_DEFAULT_PRESET, NOW).from, presetRange(OVERVIEW_DEFAULT_PRESET, NOW).to)).toBe(30)
  })

  it('identifies the matching preset for a range', () => {
    const range = presetRange('7d', NOW)
    expect(presetKeyForRange(range, NOW)).toBe('7d')
    expect(presetKeyForRange({ from: '2026-08-01', to: '2026-08-30' }, NOW)).toBeNull()
  })

  it('caps the window at the configured limit', () => {
    expect(OVERVIEW_MAX_WINDOW_DAYS).toBe(90)
    expect(dayCount('2026-06-23', '2026-09-21')).toBe(91)
  })
})

describe('resolveOverviewRange', () => {
  it('falls back to the default 30 days when the URL is empty', () => {
    expect(resolveOverviewRange(null, null, NOW)).toEqual({ range: presetRange('30d', NOW), error: null })
  })

  it('falls back when a date is missing or malformed', () => {
    expect(resolveOverviewRange('2026-09-01', null, NOW).error).toBeNull()
    expect(resolveOverviewRange(null, '2026-09-01', NOW).error).toBeNull()
    expect(resolveOverviewRange('2026-99-99', '2026-09-21', NOW)).toEqual({
      range: presetRange('30d', NOW),
      error: null,
    })
  })

  it('accepts a valid ranged window', () => {
    expect(resolveOverviewRange('2026-09-01', '2026-09-30', NOW)).toEqual({
      range: { from: '2026-09-01', to: '2026-09-30' },
      error: null,
    })
  })

  it('rejects a reversed range', () => {
    const result = resolveOverviewRange('2026-09-30', '2026-09-01', NOW)
    expect(result.error).toMatch(/must not be later/)
  })

  it('rejects a window wider than the maximum', () => {
    const result = resolveOverviewRange('2026-06-23', '2026-09-21', NOW)
    expect(result.error).toMatch(/at most 90 days/)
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