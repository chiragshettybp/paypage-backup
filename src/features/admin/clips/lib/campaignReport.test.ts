import { describe, expect, it } from 'vitest'
import { clampPercent, committedShare, funnelConversion, funnelRejectionShare } from './campaignReport'

describe('campaignReport percentage formatters', () => {
  it('computes the standard conversions to a tenth', () => {
    expect(committedShare(980, 1000)).toBeCloseTo(98, 5)
    expect(funnelConversion(3, 4)).toBeCloseTo(75, 5)
    expect(funnelRejectionShare(1, 4)).toBeCloseTo(25, 5)
  })

  it('clamps to 0…100 instead of rendering nonsense', () => {
    expect(clampPercent(1200, 1000)).toBe(100)
    expect(clampPercent(-50, 1000)).toBe(0)
    expect(clampPercent(50, 1000)).toBe(5)
  })

  it('treats a zero denominator as 0, never NaN or Infinity', () => {
    expect(clampPercent(5, 0)).toBe(0)
    expect(clampPercent(0, 0)).toBe(0)
    expect(committedShare(0, 0)).toBe(0)
    expect(funnelConversion(0, 0)).toBe(0)
    expect(funnelRejectionShare(0, 0)).toBe(0)
    expect(clampPercent(NaN, 100)).toBe(0)
    expect(clampPercent(50, NaN)).toBe(0)
  })
})
