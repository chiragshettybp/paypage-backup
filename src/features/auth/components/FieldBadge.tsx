import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

type BadgeTone = 'neutral' | 'success' | 'danger' | 'accent'

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-secondary text-muted',
  success: 'bg-success/10 text-success',
  danger: 'bg-danger/10 text-danger',
  accent: 'bg-accent-soft text-accent-soft-foreground',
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
        'inline-flex min-h-6 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold leading-4',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
