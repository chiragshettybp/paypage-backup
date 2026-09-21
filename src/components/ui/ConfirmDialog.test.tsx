import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ConfirmDialog } from './ConfirmDialog'

describe('ConfirmDialog', () => {
  it('keeps the confirm button disabled until the type-in text matches', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        isOpen
        onOpenChange={vi.fn()}
        title="Suspend creator?"
        description="This will hide the storefront immediately."
        confirmLabel="Suspend"
        tone="danger"
        confirmType={{ label: 'Type the username to confirm', value: '@ravi' }}
        onConfirm={onConfirm}
      />,
    )

    const input = screen.getByLabelText('Type the username to confirm')
    const confirm = screen.getByRole('button', { name: 'Suspend' })
    expect(confirm).toBeDisabled()

    fireEvent.change(input, { target: { value: '@ravi' } })
    expect(confirm).toBeEnabled()

    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('keeps the confirm disabled on a partial match', () => {
    render(
      <ConfirmDialog
        isOpen
        onOpenChange={vi.fn()}
        title="Refund?"
        confirmLabel="Refund"
        confirmType={{ label: 'Type the amount', value: '1000.00' }}
        onConfirm={vi.fn()}
      />,
    )
    const input = screen.getByLabelText('Type the amount')
    fireEvent.change(input, { target: { value: '1000' } })
    expect(screen.getByRole('button', { name: 'Refund' })).toBeDisabled()

    fireEvent.change(input, { target: { value: '1000.00' } })
    expect(screen.getByRole('button', { name: 'Refund' })).toBeEnabled()
  })
})