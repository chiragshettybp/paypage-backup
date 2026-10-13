import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InspectorPanel } from './InspectorPanel'
import { defaultPageConfig } from '../lib/config'

afterEach(cleanup)

function renderPanel(overrides: Partial<React.ComponentProps<typeof InspectorPanel>> = {}) {
  return render(
    <InspectorPanel
      entityType="product"
      section={null}
      config={defaultPageConfig('product')}
      ownerId="11111111-1111-1111-1111-111111111111"
      coverFallbackUrl={null}
      onUpdateSettings={vi.fn()}
      onUpdateDesign={vi.fn()}
      onUpdateAnimation={vi.fn()}
      onApplyPreset={vi.fn()}
      onCoverChange={vi.fn()}
      onUpload={vi.fn()}
      {...overrides}
    />,
  )
}

describe('InspectorPanel design tab', () => {
  it('shows the animated background library and reports a preset choice', () => {
    const onUpdateAnimation = vi.fn()
    renderPanel({ onUpdateAnimation })

    fireEvent.click(screen.getByRole('button', { name: 'Design' }))

    expect(screen.getByRole('heading', { name: 'Animated background' })).toBeTruthy()

    const options = screen.getAllByRole('radio')
    expect(options.length).toBeGreaterThanOrEqual(10)

    const sunburst = screen.getByRole('radio', { name: /Radial Sunburst/ })
    fireEvent.click(sunburst)
    expect(onUpdateAnimation).toHaveBeenCalledWith(expect.objectContaining({ preset: 'radial-sunburst' }))
  })
})
