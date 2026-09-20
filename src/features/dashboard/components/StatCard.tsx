import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../../lib/utils'

interface StatCardProps {
  icon: LucideIcon
  label: string
  value: ReactNode
  hint?: ReactNode
  className?: string
}

export function StatCard({ icon: Icon, label, value, hint, className }: StatCardProps) {
  return (
    <div className={cn('card p-5', className)}>
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <p className="text-sm font-medium leading-5 text-muted">{label}</p>
      </div>
      <p className="mt-3 text-2xl font-bold leading-8 tracking-tight text-foreground tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs leading-4 text-muted">{hint}</p> : null}
    </div>
  )
}
