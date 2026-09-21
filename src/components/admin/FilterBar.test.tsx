import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { FilterBar, type FilterSelectSpec } from './FilterBar'

const filters: FilterSelectSpec[] = [
  { key: 'status', label: 'Status', options: [{ value: 'pending', label: 'Pending' }] },
  { key: 'type', label: 'Type', options: [{ value: 'order', label: 'Orders' }], value: 'order' },
]

describe('FilterBar', () => {
  it('renders a select per filter spec', () => {
    render(
      <FilterBar filters={filters} onFilterChange={vi.fn()} onDateRangeChange={vi.fn()} />,
    )
    expect(screen.getByLabelText('Status')).toBeInTheDocument()
    expect(screen.getByLabelText('Type')).toBeInTheDocument()
    expect(screen.getByLabelText('From')).toBeInTheDocument()
    expect(screen.getByLabelText('To')).toBeInTheDocument()
  })

  it('reports filter changes to the URL-state handler', () => {
    const onFilterChange = vi.fn()
    render(
      <FilterBar filters={filters} onFilterChange={onFilterChange} onDateRangeChange={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } })
    expect(onFilterChange).toHaveBeenCalledWith('status', 'pending')
  })

  it('reflects the supplied value on a select', () => {
    render(<FilterBar filters={filters} onFilterChange={vi.fn()} onDateRangeChange={vi.fn()} />)
    expect((screen.getByLabelText('Type') as HTMLSelectElement).value).toBe('order')
  })

  it('propagates date range changes', () => {
    const onDateRangeChange = vi.fn()
    render(<FilterBar filters={filters} onFilterChange={vi.fn()} onDateRangeChange={onDateRangeChange} />)
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-09-01' } })
    expect(onDateRangeChange).toHaveBeenCalledWith('2026-09-01', undefined)
  })
})