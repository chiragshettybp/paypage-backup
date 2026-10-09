import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TransactionItem } from './TransactionItem'
import type { TransactionRow } from '../../../lib/types'

/**
 * Phase 7's creator-facing claim: a `clip_reward` ledger row renders as the
 * campaign reward it is, with the amount, the views the money was priced on,
 * and a LOCKED pill — never as spendable income. The copy is asserted because
 * "credited and locked" versus "available" is the whole honesty rule of this
 * phase.
 */
function row(overrides: Partial<TransactionRow> = {}): TransactionRow {
  return {
    id: 'led-1',
    type: 'clip_reward',
    amount: 600,
    direction: 'credit',
    reference_type: 'clip_reward',
    reference_id: 'rew-1',
    balance_before: 1400,
    balance_after: 2000,
    created_at: '2026-10-06T10:00:00Z',
    item_title: 'Campaign reward — Diwali Reels',
    gross_amount: null,
    commission_rate: null,
    commission_amount: null,
    transaction_fee_rate: null,
    transaction_fee_amount: null,
    creator_net_amount: null,
    withdrawal_status: null,
    failure_reason: null,
    reward_views: 12000,
    reward_status: 'locked',
    total_count: 1,
    ...overrides,
  } as TransactionRow
}

function renderItem(overrides: Partial<TransactionRow> = {}) {
  return render(
    <ul>
      <TransactionItem transaction={row(overrides)} />
    </ul>,
  )
}

describe('TransactionItem: clip_reward rows', () => {
  it('renders the campaign reward with the LOCKED pill and the views it was priced on', () => {
    renderItem()

    expect(screen.getByText('Campaign reward — Diwali Reels')).toBeInTheDocument()
    expect(screen.getByText('Clip reward')).toBeInTheDocument()
    expect(screen.getByText('Locked')).toBeInTheDocument()
    expect(screen.getByText(/12,000 verified views/)).toBeInTheDocument()
    // Signed positive credit: the money IS in the ledger balance…
    expect(screen.getByText('+₹600.00')).toBeInTheDocument()
  })

  it('drops the pill to Unlocked once Phase 8 has released it', () => {
    renderItem({ reward_status: 'unlocked' })

    expect(screen.getByText('Unlocked')).toBeInTheDocument()
    expect(screen.queryByText('Locked')).not.toBeInTheDocument()
  })

  it('never claims availability — no spendable wording anywhere on the row', () => {
    const { container } = renderItem()
    expect(container.textContent).not.toMatch(/available|in your wallet|withdrawn/i)
  })

  it('shows no views line for a non-clip ledger row', () => {
    renderItem({ type: 'adjustment', item_title: 'Manual adjustment', reward_views: null, reward_status: null })

    expect(screen.queryByText(/verified views/)).not.toBeInTheDocument()
    expect(screen.queryByText('Locked')).not.toBeInTheDocument()
  })
})
