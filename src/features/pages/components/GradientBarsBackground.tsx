import type { CSSProperties } from 'react'
import { cn } from '../../../lib/utils'

/**
 * Decorative animated gradient-bar background for the public product page.
 *
 * A row of vertical bars whose heights fall away from the centre, each one a
 * top-to-transparent gradient in the page's theme colour, all gently pulsing.
 *
 * Purely presentational: it holds no product data, intercepts no pointer events
 * and is hidden from assistive tech. The parent decides where it is pinned and
 * how tall it is via `className`; this component only owns the bar geometry and
 * motion, so it stays reusable and never entangles with content rendering.
 */

export interface GradientBarsBackgroundProps {
  /**
   * How many bars to draw. More bars = finer texture; the demo uses 15.
   */
  numBars?: number
  /**
   * Top colour of each bar. Defaults to the page's theme colour so the effect
   * follows the creator's design (golden yellow for the default theme) instead
   * of hardcoding one accent.
   */
  gradientFrom?: string
  /**
   * Bottom colour of each bar. Defaults to fully transparent so the bars fade
   * into the white background.
   */
  gradientTo?: string
  /** Seconds for one half-pulse. */
  animationDuration?: number
  /** Bar fill behind the white page surface. Defaults to the page background. */
  backgroundColor?: string
  className?: string
}

/**
 * Height of each bar as a percentage of the container, forming a symmetric
 * "valley" that is shortest in the middle and tallest at both ends.
 */
function barHeightFraction(index: number, total: number): number {
  const position = index / (total - 1)
  const maxHeight = 100
  const minHeight = 30
  const distanceFromCenter = Math.abs(position - 0.5)
  const heightPercentage = Math.pow(distanceFromCenter * 2, 1.2)
  return (minHeight + (maxHeight - minHeight) * heightPercentage) / 100
}

/**
 * The pulse itself: each bar scales from its own initial height down to 70% of
 * it and back, offset per bar so the row shimmers instead of pumping in unison.
 * The reduced-motion query parks every bar at its rest height so the pattern
 * is still visible, it simply stops moving.
 */
const barKeyframes = `
@keyframes page-bar-pulse {
  0% { transform: scaleY(var(--bar-initial-scale)); }
  100% { transform: scaleY(calc(var(--bar-initial-scale) * 0.7)); }
}
@media (prefers-reduced-motion: reduce) {
  .page-bar {
    animation: none !important;
    transform: scaleY(var(--bar-initial-scale)) !important;
  }
}
`

export function GradientBarsBackground({
  numBars = 15,
  gradientFrom = 'var(--page-primary)',
  gradientTo = 'transparent',
  animationDuration = 2,
  backgroundColor = 'var(--page-bg)',
  className,
}: GradientBarsBackgroundProps) {
  return (
    <div
      className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}
      style={{ background: backgroundColor }}
      aria-hidden="true"
      data-testid="gradient-bars-background"
    >
      <style>{barKeyframes}</style>
      <div className="flex h-full w-full">
        {Array.from({ length: numBars }, (_, index) => {
          const fraction = barHeightFraction(index, numBars)
          return (
            <div
              key={index}
              className="page-bar"
              style={{
                flex: '1 0 0%',
                maxWidth: `calc(100% / ${numBars})`,
                height: '100%',
                background: `linear-gradient(to top, ${gradientFrom}, ${gradientTo})`,
                transform: `scaleY(${fraction})`,
                transformOrigin: 'bottom',
                animation: `page-bar-pulse ${animationDuration}s ease-in-out infinite alternate`,
                animationDelay: `${index * 0.1}s`,
                // Consumed by the keyframes above so each bar knows its own
                // rest height.
                ['--bar-initial-scale' as string]: String(fraction),
              } as CSSProperties}
            />
          )
        })}
      </div>
    </div>
  )
}

export default GradientBarsBackground
