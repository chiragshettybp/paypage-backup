import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PeriodSelector } from './PeriodSelector'
import type { AdminPeriodControls } from '../hooks/useAdminOverviewPeriod'

function makeControls(overrides: Partial<AdminPeriodControls> = {}): AdminPeriodControls {
  return {
    range: { from: '2026-08-23', to: '2026-09-21' },
    error: null,
    activePreset: '30d',
    applyPreset: vi.fn(),
    setRange: vi.fn(),
    ...overrides,
  }
}

describe('PeriodSelector', () => {
  it('renders the three presets with the active one highlighted', () => {
    render(<PeriodSelector period={makeControls()} />)
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '90 days' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('fires the preset when clicked', () => {
    const applyPreset = vi.fn()
    render(<PeriodSelector period={makeControls({ applyPreset })} />)
    fireEvent.click(screen.getByRole('button', { name: '7 days' }))
    expect(applyPreset).toHaveBeenCalledWith('7d')
  })

  it('publishes date changes to the range', () => {
    const setRange = vi.fn()
    render(<PeriodSelector period={makeControls({ setRange })} />)
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-09-01' } })
    expect(setRange).toHaveBeenCalledWith('2026-09-01', '2026-09-21')
  })

  it('surfaces an invalid range as a live error region', () => {
    render(<PeriodSelector period={makeControls({ error: 'The overview period can cover at most 90 days.' })} />)
    expect(screen.getByRole('alert')).toHaveTextContent('90 days')
    expect(screen.getByLabelText('From')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('To')).toHaveAttribute('aria-invalid', 'true')
  })
})