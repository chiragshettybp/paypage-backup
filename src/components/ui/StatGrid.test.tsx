import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatGrid } from './StatGrid'

describe('StatGrid', () => {
  it('renders an equal 2-column grid on mobile', () => {
    const { container } = render(
      <StatGrid>
        <div>A</div>
        <div>B</div>
      </StatGrid>,
    )
    const grid = container.firstElementChild as HTMLElement
    expect(grid.classList.contains('grid')).toBe(true)
    expect(grid.classList.contains('grid-cols-2')).toBe(true)
    expect(grid.classList.contains('gap-3')).toBe(true)
  })

  it('keeps page-tuned upper breakpoints and passes accessibility props', () => {
    render(
      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4" aria-label="Metrics" aria-live="polite">
        <div>A</div>
      </StatGrid>,
    )
    const grid = screen.getByLabelText('Metrics')
    expect(grid.classList.contains('lg:grid-cols-4')).toBe(true)
    expect(grid).toHaveAttribute('aria-live', 'polite')
  })
})
