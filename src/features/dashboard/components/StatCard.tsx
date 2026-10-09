import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../../lib/utils'

export interface StatCardSource {
  label: string
  kind: 'authoritative' | 'derived'
}

interface StatCardProps {
  icon: LucideIcon
  label: string
  value: ReactNode
  hint?: ReactNode
  source?: StatCardSource
  className?: string
}

export function StatCard({ icon: Icon, label, value, hint, source, className }: StatCardProps) {
  return (
    <div className={cn('card min-w-0 p-4 sm:p-5', className)}>
      <div className="flex items-center gap-2.5 sm:gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground sm:size-10">
          <Icon className="size-4 sm:size-5" aria-hidden="true" />
        </span>
        <p className="min-w-0 text-[13px] font-medium leading-5 text-muted sm:text-sm">{label}</p>
      </div>
      <p className="mt-2.5 break-words text-xl font-bold leading-7 tracking-tight text-foreground tabular-nums sm:mt-3 sm:text-2xl sm:leading-8">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-4 text-muted">{hint}</p> : null}
      {source ? (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-separator/70 bg-surface-secondary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
          <span
            className={cn(
              'size-1.5 rounded-full',
              source.kind === 'authoritative' ? 'bg-success' : 'bg-warning',
            )}
            aria-hidden="true"
          />
          {source.label}
        </p>
      ) : null}
    </div>
  )
}
