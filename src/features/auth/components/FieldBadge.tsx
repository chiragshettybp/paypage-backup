import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

type BadgeTone = 'neutral' | 'success' | 'danger' | 'accent'

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-secondary text-muted',
  success: 'bg-success/10 text-success',
  danger: 'bg-danger/10 text-danger',
  accent: 'bg-accent/15 text-accent',
}

interface FieldBadgeProps {
  tone?: BadgeTone
  children: ReactNode
  className?: string
}

export function FieldBadge({ tone = 'neutral', children, className }: FieldBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
