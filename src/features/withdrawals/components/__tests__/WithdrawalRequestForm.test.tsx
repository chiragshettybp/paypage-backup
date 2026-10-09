import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { WithdrawalRequestForm } from '../WithdrawalRequestForm'

const h = vi.hoisted(() => ({
  mutate: vi.fn(),
  invalidateQueries: vi.fn(),
  toast: { success: vi.fn(), danger: vi.fn(), warning: vi.fn() },
}))

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const mod = (await importOriginal()) as typeof import('@tanstack/react-query')
  return {
    ...mod,
    useMutation: () => ({ mutate: h.mutate, isPending: false, isError: false, error: null }),
    useQueryClient: () => ({ invalidateQueries: h.invalidateQueries }),
  }
})

vi.mock('../../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'creator-1' } }),
}))

vi.mock('../../../../hooks/usePlatformSettings', () => ({
  usePlatformSettings: () => ({ data: { minimum_withdrawal_amount: 100 } }),
}))

vi.mock('../../../../lib/api', () => ({
  createWithdrawal: vi.fn(),
}))

vi.mock('@heroui/react', async (importOriginal) => {
  const mod = (await importOriginal()) as typeof import('@heroui/react')
  return { ...mod, toast: h.toast }
})

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

function renderForm(overrides: Partial<{ availableBalance: number; lockedClips: number; payoutReady: boolean }> = {}) {
  render(
    <WithdrawalRequestForm
      availableBalance={overrides.availableBalance ?? 640}
      lockedClips={overrides.lockedClips}
      payoutReady={overrides.payoutReady ?? true}
    />,
  )
}

describe('WithdrawalRequestForm — Phase 9 locked money', () => {
  it('renders the muted lock line with the exact server figure when locked money exists', () => {
    renderForm({ lockedClips: 600 })
    expect(screen.getByText('₹600.00 is locked in clipping campaigns and cannot be withdrawn yet.')).toBeInTheDocument()
    expect(screen.getByText('Available to withdraw ₹640.00')).toBeInTheDocument()
  })

  it('renders no lock row and no lock copy at zero locked', () => {
    renderForm({ lockedClips: 0 })
    expect(screen.queryByText(/is locked in clipping campaigns/)).not.toBeInTheDocument()
    expect(screen.getByText('Available to withdraw ₹640.00')).toBeInTheDocument()
  })

  it('defaults missing lockedClips to zero (pre-Phase-9 behaviour, no empty lock row)', () => {
    renderForm()
    expect(screen.queryByText(/is locked in clipping campaigns/)).not.toBeInTheDocument()
  })

  it('shows the locked-specific insufficient message when an over-balance submit has locked money and some spendable', () => {
    renderForm({ availableBalance: 640, lockedClips: 600 })
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '641' } })
    fireEvent.click(screen.getByRole('button', { name: 'Review Withdrawal' }))

    expect(
      screen.getByText(
        '₹600.00 of your balance is locked in clipping campaigns. Stop the campaign or ask the admin to close it to make that money available.',
      ),
    ).toBeInTheDocument()
    expect(h.mutate).not.toHaveBeenCalled()
  })

  it('keeps the generic insufficient message when nothing is locked', () => {
    renderForm({ availableBalance: 640, lockedClips: 0 })
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '641' } })
    fireEvent.click(screen.getByRole('button', { name: 'Review Withdrawal' }))

    expect(screen.getByText('Insufficient balance. Available: ₹640.00.')).toBeInTheDocument()
    expect(screen.queryByText(/is locked in clipping campaigns/)).not.toBeInTheDocument()
    expect(h.mutate).not.toHaveBeenCalled()
  })
})