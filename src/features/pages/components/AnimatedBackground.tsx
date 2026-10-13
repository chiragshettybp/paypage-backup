import { useEffect, useRef, useState } from 'react'
import { cn } from '../../../lib/utils'
import type { PageAnimationIntensity, PageAnimationPreset } from '../../../lib/types'
import { GradientBarsBackground } from './GradientBarsBackground'

/**
 * The one renderer for a page's animated hero background.
 *
 * It sits BEHIND the "back" link and the creator profile header (the parent
 * layers the header at a higher z-index, and this element is pinned with
 * `absolute inset-0`), so it never covers content or intercepts taps.
 *
 * Every preset except `'bars'` is a fixed CSS effect driven purely by the page
 * theme tokens (`--page-*`) which the parent provides; this component only
 * selects the effect and reports when it is scrolled out of view so the browser
 * can pause the animation. There is no JavaScript animation loop.
 */
export interface AnimatedBackgroundProps {
  preset: PageAnimationPreset
  /** When false the hero shows just the page background. Defaults to true. */
  enabled?: boolean
  /** How strongly the effect reads. Defaults to 'standard'. */
  intensity?: PageAnimationIntensity
  className?: string
}

export function AnimatedBackground({
  preset,
  enabled = true,
  intensity = 'standard',
  className,
}: AnimatedBackgroundProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (!enabled || preset === 'bars') return
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    // Pause the (compositor-cheap) animation once the hero scrolls away so an
    // idle open page is not repainting it forever.
    const observer = new IntersectionObserver(
      ([entry]) => setPaused(!entry.isIntersecting),
      { rootMargin: '120px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [enabled, preset])

  if (!enabled) return null

  if (preset === 'bars') {
    return <GradientBarsBackground numBars={15} animationDuration={2} className={cn('inset-0', className)} />
  }

  return (
    <div
      ref={ref}
      className={cn('pg-anim', `pg-anim--${preset}`, className)}
      data-preset={preset}
      data-intensity={intensity}
      data-paused={paused ? '' : undefined}
      aria-hidden="true"
      data-testid="page-animated-background"
    />
  )
}

export default AnimatedBackground
