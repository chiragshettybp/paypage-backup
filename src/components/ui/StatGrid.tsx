import type { ElementType, HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface StatGridProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  className?: string
  /** Render as another element (e.g. `dl` for definition-list roll-ups). */
  as?: ElementType
}

/**
 * Single responsive grid language for every repeated metric, summary and
 * statistic card set (StatCard tiles, roll-up totals, health tiles).
 *
 * Mobile is always an equal 2-column grid with compact gaps; pages add only
 * their upper breakpoints (e.g. `sm:grid-cols-2 lg:grid-cols-4`) via
 * className, so tablet/desktop density stays tuned per section instead of
 * forcing one column count everywhere. Cards inside must tolerate ~160px
 * columns: keep values wrapping (StatCard scales its figure down on mobile)
 * and never put full-width-only content (bars, tables, forms) in here.
 */
export function StatGrid({ children, className, as: Tag = 'div', ...rest }: StatGridProps) {
  return (
    <Tag className={cn('grid grid-cols-2 gap-3 sm:gap-4', className)} {...rest}>
      {children}
    </Tag>
  )
}
