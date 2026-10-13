import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AnimatedBackground } from './AnimatedBackground'

afterEach(cleanup)

describe('AnimatedBackground', () => {
  it('renders nothing when the animation is disabled', () => {
    const { container } = render(<AnimatedBackground preset="radial-sunburst" enabled={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('falls back to the gradient-bars hero for the default preset', () => {
    render(<AnimatedBackground preset="bars" />)
    expect(screen.getByTestId('gradient-bars-background')).toBeTruthy()
    expect(screen.queryByTestId('page-animated-background')).toBeNull()
  })

  it('mounts the selected library preset as a decorative, non-interactive layer', () => {
    render(<AnimatedBackground preset="diamond-grid" intensity="bold" className="rounded-xl" />)
    const node = screen.getByTestId('page-animated-background')
    expect(node.getAttribute('data-preset')).toBe('diamond-grid')
    expect(node.getAttribute('data-intensity')).toBe('bold')
    expect(node.getAttribute('aria-hidden')).toBe('true')
    expect(node.className).toContain('pg-anim--diamond-grid')
    expect(node.className).toContain('rounded-xl')
  })

  it('defaults the intensity to standard', () => {
    render(<AnimatedBackground preset="moving-circles" />)
    expect(screen.getByTestId('page-animated-background').getAttribute('data-intensity')).toBe('standard')
  })
})
