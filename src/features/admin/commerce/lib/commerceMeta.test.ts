import { describe, expect, it } from 'vitest'
import {
  FEE_TOLERANCE,
  bookingStatusMeta,
  displayName,
  maskEmail,
  orderStatusMeta,
  paymentStatusMeta,
  slotFlagMeta,
  verifyFeeSnapshot,
} from './commerceMeta'

describe('commerce status meta', () => {
  it('maps every order status to a stable label and tone', () => {
    expect(orderStatusMeta('paid')).toEqual({ tone: 'green', label: 'Paid' })
    expect(orderStatusMeta('pending')).toEqual({ tone: 'amber', label: 'Pending' })
    expect(orderStatusMeta('failed')).toEqual({ tone: 'red', label: 'Failed' })
    expect(orderStatusMeta('refunded')).toEqual({ tone: 'slate', label: 'Refunded' })
    expect(orderStatusMeta('weird')).toEqual({ tone: 'slate', label: 'weird' })
    expect(orderStatusMeta(null)).toEqual({ tone: 'slate', label: 'Unknown' })
  })

  it('maps every payment status to a stable label and tone', () => {
    expect(paymentStatusMeta('captured')).toEqual({ tone: 'green', label: 'Captured' })
    expect(paymentStatusMeta('authorized')).toEqual({ tone: 'blue', label: 'Authorized' })
    expect(paymentStatusMeta('pending')).toEqual({ tone: 'amber', label: 'Pending' })
    expect(paymentStatusMeta('created')).toEqual({ tone: 'amber', label: 'Created' })
    expect(paymentStatusMeta('failed')).toEqual({ tone: 'red', label: 'Failed' })
    expect(paymentStatusMeta('refunded')).toEqual({ tone: 'slate', label: 'Refunded' })
  })

  it('maps every booking status to a stable label and tone', () => {
    expect(bookingStatusMeta('confirmed')).toEqual({ tone: 'green', label: 'Confirmed' })
    expect(bookingStatusMeta('completed')).toEqual({ tone: 'blue', label: 'Completed' })
    expect(bookingStatusMeta('pending')).toEqual({ tone: 'amber', label: 'Pending' })
    expect(bookingStatusMeta('cancelled')).toEqual({ tone: 'slate', label: 'Cancelled' })
    expect(bookingStatusMeta('failed')).toEqual({ tone: 'red', label: 'Failed' })
  })

  it('flags slot unavailability', () => {
    expect(slotFlagMeta(true)).toEqual({ tone: 'red', label: 'Slot unavailable' })
    expect(slotFlagMeta(false)).toEqual({ tone: 'slate', label: 'Slot OK' })
  })
})

describe('maskEmail', () => {
  it('masks the local part, keeping the domain intact', () => {
    expect(maskEmail('amit@example.com')).toBe('am…@example.com')
  })

  it('keeps short locals readable and handles missing emails', () => {
    expect(maskEmail('a@example.com')).toBe('a…@example.com')
    expect(maskEmail('ab@example.com')).toBe('ab…@example.com')
    expect(maskEmail(null)).toBe('—')
    expect(maskEmail(undefined)).toBe('—')
  })
})

describe('verifyFeeSnapshot', () => {
  const base = {
    gross_amount: 1000,
    commission_rate: 0.1,
    commission_amount: 100,
    transaction_fee_rate: 0.01,
    transaction_fee_amount: 10,
    creator_net_amount: 890,
    fee_config_version: 7,
  }

  it('accepts an internally consistent snapshot', () => {
    expect(verifyFeeSnapshot(base)).toEqual({ consistent: true, delta: 0 })
  })

  it('accepts waivers when commission is null (counted as zero)', () => {
    const { gross_amount, transaction_fee_amount, fee_config_version } = base
    expect(
      verifyFeeSnapshot({
        gross_amount,
        commission_rate: 0.1,
        commission_amount: null,
        transaction_fee_rate: 0.01,
        transaction_fee_amount,
        creator_net_amount: 990,
        fee_config_version,
      }),
    ).toEqual({ consistent: true, delta: 0 })
  })

  it('rejects drift beyond the fee tolerance without recomputing rates', () => {
    const result = verifyFeeSnapshot({ ...base, creator_net_amount: 880 })
    expect(result.consistent).toBe(false)
    expect(result.delta).toBeGreaterThan(FEE_TOLERANCE)
    expect(result.delta).toBe(10)
  })

  it('returns a consistent flag for exact-tolerance rounding', () => {
    const result = verifyFeeSnapshot({ ...base, creator_net_amount: 890.005 })
    expect(result.consistent).toBe(true)
    expect(result.delta).toBeLessThanOrEqual(FEE_TOLERANCE)
  })
})

describe('displayName', () => {
  it('prefers the real name, then the email local part', () => {
    expect(displayName('Priya', 'priya@example.com')).toBe('Priya')
    expect(displayName(null, 'priya@example.com')).toBe('priya')
    expect(displayName('', 'a@example.com')).toBe('a')
    expect(displayName(null, null)).toBe('Unknown buyer')
  })
})