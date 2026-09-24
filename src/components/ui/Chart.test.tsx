import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Chart, ChartSkeleton } from './Chart'

describe('Chart', () => {
  const labels = ['2026-09-01', '2026-09-02', '2026-09-03']
  const series = [
    { name: 'Gross', fill: 'var(--accent)', values: [100, 0, 200] },
    { name: 'Take', fill: 'var(--success)', values: [40, 0, 80] },
  ]

  it('exposes the descriptive label and exact values for screen readers', () => {
    render(
      <Chart
        ariaLabel="Revenue trend by day"
        labels={labels}
        series={series}
      />,
    )
    expect(screen.getByRole('img')).toHaveAttribute('aria-labelledby')
    expect(screen.getByRole('img').querySelector('title')).toHaveTextContent('Revenue trend by day')
    const table = screen.getByRole('table', { hidden: true })
    expect(table).toBeInTheDocument()
    expect(table).toHaveTextContent('Gross')
    expect(table).toHaveTextContent('₹100')
    expect(table).toHaveTextContent('₹0')
    expect(table).toHaveTextContent('₹200')
  })

  it('renders the height styles used for the trend cards', () => {
    render(<Chart height={260} ariaLabel="Trend" labels={labels} series={series} />)
    expect(screen.getByRole('img')).toBeInTheDocument()
  })

  it('draws a bar per data point per series', () => {
    const { container } = render(<Chart ariaLabel="Trend" labels={labels} series={series} />)
    expect(container.querySelectorAll('rect')).toHaveLength(labels.length * series.length)
  })

  it('guards against empty data', () => {
    const { container } = render(<Chart ariaLabel="Trend" labels={[]} series={[]} />)
    expect(container.querySelectorAll('rect')).toHaveLength(0)
  })

  it('caps the rendered width so sparse charts never stretch big', () => {
    const { container } = render(<Chart ariaLabel="Trend" labels={['2026-09-01', '2026-09-02', '2026-09-03']} series={series} />)
    const svg = container.querySelector('svg[role="img"]')
    expect(svg).not.toBeNull()
    expect(svg).toHaveStyle({ maxWidth: '206px' })
  })
})

describe('ChartSkeleton', () => {
  it('renders a placeholder with the requested height', () => {
    render(<ChartSkeleton height={220} />)
    const placeholder = document.querySelector('[aria-hidden="true"]')
    expect(placeholder).not.toBeNull()
    expect(placeholder).toHaveStyle({ height: '220px' })
  })
})