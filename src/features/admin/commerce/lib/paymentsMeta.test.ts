import { describe, expect, it } from 'vitest'
import {
  paymentActions,
  paymentFlagMeta,
  paymentReferenceTypeMeta,
  refundPreview,
  type RefundPreview,
} from './paymentsMeta'
import type { AdminPaymentDetail } from '../../lib/types'

type PaymentStatus = Exclude<AdminPaymentDetail['payment']['status'], 'all'>

const basePayment: AdminPaymentDetail['payment'] = {
  id: 'p1',
  reference_type: 'order',
  reference_id: 'r1',
  seller_creator_id: 'c1',
  razorpay_order_id: 'ord_1',
  razorpay_payment_id: 'pay_1',
  amount: 1000,
  currency: 'INR',
  status: 'captured',
  verified_at: '2026-09-20T10:00:00.000Z',
  created_at: '2026-09-20T09:00:00.000Z',
  updated_at: '2026-09-20T10:00:00.000Z',
}

function ref(reference_type: 'order' | 'booking', status: string, gross = 1000) {
  return {
    reference_type,
    reference_id: 'r1',
    item_title: reference_type === 'order' ? 'A course' : 'A 1:1 session',
    status,
    buyer_name: 'Priya',
    buyer_email: 'priya@example.com',
    gross_amount: gross,
    commission_amount: 80,
    transaction_fee_amount: 30,
    creator_net_amount: gross === 1000 ? 890 : 0,
    created_at: '2026-09-20T09:00:00.000Z',
  } satisfies AdminPaymentDetail['reference']
}

describe('payment reference type meta', () => {
  it('labels order, booking and unknown', () => {
    expect(paymentReferenceTypeMeta('order').label).toBe('Order')
    expect(paymentReferenceTypeMeta('booking').tone).toBe('slate')
    expect(paymentReferenceTypeMeta(undefined).label).toBe('—')
  })
})

describe('payment flag meta', () => {
  it('prioritizes slot over refund over aged', () => {
    expect(paymentFlagMeta({ refund: true, slot: true, aged: false })?.label).toBe('Slot unavailable')
    expect(paymentFlagMeta({ refund: true, slot: false, aged: false })?.label).toBe('Refund pending')
    expect(paymentFlagMeta({ refund: false, slot: false, aged: true })?.label).toBe('Aged')
    expect(paymentFlagMeta({ refund: false, slot: false, aged: false })).toBeNull()
  })
})

describe('payment actions (legal transitions)', () => {
  it('matches the engine state machine', () => {
    expect(paymentActions('created')).toEqual({ capture: false, fail: true, refund: false })
    expect(paymentActions('pending')).toEqual({ capture: false, fail: true, refund: false })
    expect(paymentActions('authorized')).toEqual({ capture: true, fail: true, refund: false })
    expect(paymentActions('captured')).toEqual({ capture: false, fail: false, refund: true })
    expect(paymentActions('failed')).toEqual({ capture: false, fail: false, refund: false })
    expect(paymentActions('refunded')).toEqual({ capture: false, fail: false, refund: false })
  })
})

describe('refund consequence preview', () => {
  function preview(
    status: PaymentStatus,
    flags: Partial<AdminPaymentDetail['flags']> = {},
    reference = ref('order', 'paid'),
  ): RefundPreview {
    return refundPreview({ ...basePayment, status }, reference, {
      sale_credited: true,
      sale_net_amount: reference.creator_net_amount,
      refund_flag: false,
      slot_unavailable: false,
      aged: false,
      ...flags,
    })
  }

  it('is only refundable when captured', () => {
    expect(preview('authorized').refundable).toBe(false)
    expect(preview('captured').refundable).toBe(true)
    expect(preview('refunded').refundable).toBe(false)
  })

  it('refunds the full gross to the buyer and reverses the stored NET credit', () => {
    const p = preview('captured')
    expect(p.buyerRefund).toBe(1000)
    expect(p.ledgerReversal).toBe(-890)
    expect(p.credited).toBe(true)
    expect(p.reversalLabel).toContain('890')
  })

  it('uses the stored snapshot fallback when the reference is missing', () => {
    const p = refundPreview(basePayment, null, {
      sale_credited: true,
      sale_net_amount: 890,
      refund_flag: false,
      slot_unavailable: false,
      aged: false,
    })
    expect(p.buyerRefund).toBe(1000)
    expect(p.ledgerReversal).toBe(-890)
  })

  it('declares the target reference status change per type', () => {
    expect(preview('captured').targetStatus).toBe('refunded')
    expect(
      refundPreview({ ...basePayment, status: 'captured', reference_type: 'booking' }, ref('booking', 'confirmed'), {
        sale_credited: true,
        sale_net_amount: 890,
        refund_flag: false,
        slot_unavailable: false,
        aged: false,
      }).targetStatus,
    ).toBe('cancelled')
  })

  it('reports no reversal when the sale was never credited (slot_unavailable case)', () => {
    const p = preview('captured', { sale_credited: false, sale_net_amount: 0 })
    expect(p.ledgerReversal).toBe(0)
    expect(p.credited).toBe(false)
    expect(p.reversalLabel).toContain('No sale credit')
  })
})