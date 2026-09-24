import { describe, expect, it } from 'vitest'
import { gatewayFeeInr } from '../../../../../supabase/functions/_shared/razorpay'

describe('gatewayFeeInr', () => {
  it('converts paise fee + tax into INR', () => {
    expect(gatewayFeeInr(12000, 1920)).toBeCloseTo(139.2)
  })

  it('handles a fee without tax and a tax without a fee', () => {
    expect(gatewayFeeInr(500, null)).toBeCloseTo(5)
    expect(gatewayFeeInr(null, 180)).toBeCloseTo(1.8)
  })

  it('treats missing or non-finite values as zero', () => {
    expect(gatewayFeeInr(null, null)).toBe(0)
    expect(gatewayFeeInr(undefined, undefined)).toBe(0)
    expect(gatewayFeeInr(Number.NaN, Number.POSITIVE_INFINITY)).toBe(0)
  })
})