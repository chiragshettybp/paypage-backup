import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface EyebrowProps {
  icon?: ReactNode
  children: ReactNode
  className?: string
}

/**
 * Single pill label used above section headings.
 * 12px medium · muted text · 1px border · surface bg · 20px icon.
 */
export function Eyebrow({ icon, children, className }: EyebrowProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted',
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}
