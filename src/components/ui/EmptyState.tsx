import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center shadow-sm sm:px-8',
        className,
      )}
    >
      {Icon ? (
        <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-surface-secondary shadow-sm ring-1 ring-border qr-jump">
          <Icon className="size-6 text-foreground" aria-hidden="true" />
        </span>
      ) : null}
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
        {description ? <p className="mx-auto max-w-md text-sm leading-5 text-muted">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}
