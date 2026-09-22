import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TraceChain } from './TraceChain'
import type { AdminTraceLedgerEntry, AdminTracePayment, AdminTraceWithdrawal } from '../../lib/types'

const SEEDED_PAYMENT: AdminTracePayment = {
  id: 'pay-1',
  razorpay_order_id: 'order_RZP_123',
  razorpay_payment_id: 'pay_RZP_123',
  amount: 1000,
  currency: 'INR',
  status: 'captured',
  verified_at: '2026-09-20T10:00:00.000Z',
  created_at: '2026-09-20T09:59:00.000Z',
  updated_at: '2026-09-20T10:00:00.000Z',
}

const SEEDED_LEDGER: AdminTraceLedgerEntry = {
  id: 'led-1',
  type: 'sale',
  amount: 890,
  balance_before: 5000,
  balance_after: 5890,
  created_at: '2026-09-20T10:00:05.000Z',
}

const SEEDED_WITHDRAWAL: AdminTraceWithdrawal = {
  id: 'wd-1',
  amount: 2000,
  status: 'pending',
  reference_id: null,
  created_at: '2026-09-21T08:00:00.000Z',
  completed_at: null,
}

describe('TraceChain', () => {
  it('renders the full purchase → payment → ledger → withdrawal → delivery chain', () => {
    render(
      <TraceChain
        source={{
          label: 'Order',
          title: 'Notion templates pack',
          detail: 'Buyer paid ₹1,000.00 · fees ₹110.00',
          statusLabel: 'Paid',
          createdAt: '2026-09-20T09:00:00.000Z',
        }}
        payments={[SEEDED_PAYMENT]}
        ledgerEntries={[SEEDED_LEDGER]}
        withdrawals={[SEEDED_WITHDRAWAL]}
        endNode={{ title: 'Delivered', detail: 'file-templates.pdf' }}
      />,
    )
    expect(screen.getByText('Order')).toBeInTheDocument()
    expect(screen.getByText('Notion templates pack')).toBeInTheDocument()
    expect(screen.getByText('Razorpay payment')).toBeInTheDocument()
    expect(screen.getByText('Sale credited to creator balance')).toBeInTheDocument()
    expect(screen.getByText('Withdrawal reserved')).toBeInTheDocument()
    expect(screen.getByText('Delivered')).toBeInTheDocument()
  })

  it('shows honest empty states when hops are absent', () => {
    render(
      <TraceChain
        source={{
          label: 'Booking',
          title: '1:1 strategy call',
          detail: '60 minutes',
          statusLabel: 'Pending',
          createdAt: '2026-09-22T09:00:00.000Z',
        }}
        payments={[]}
        ledgerEntries={[]}
        withdrawals={[]}
      />,
    )
    expect(screen.getByText('No payment pair')).toBeInTheDocument()
    expect(screen.getByText('No ledger credit')).toBeInTheDocument()
    expect(screen.getByText('No withdrawal reservation')).toBeInTheDocument()
  })

  it('labels pooled withdrawals as not directly tied to the purchase', () => {
    render(
      <TraceChain
        source={{
          label: 'Order',
          title: 'Widget',
          detail: '',
          statusLabel: 'Paid',
          createdAt: '2026-09-20T09:00:00.000Z',
        }}
        payments={[SEEDED_PAYMENT]}
        ledgerEntries={[SEEDED_LEDGER]}
        withdrawals={[SEEDED_WITHDRAWAL]}
      />,
    )
    expect(screen.getByText(/Pooled funds/)).toBeInTheDocument()
  })
})