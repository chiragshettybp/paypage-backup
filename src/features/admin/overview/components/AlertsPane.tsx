import { Link } from 'react-router-dom'
import { Skeleton } from '@heroui/react'
import { CheckCircle2 } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import type { AlertSeverity, OverviewAlert } from '../lib/alerts'

const severityMeta: Record<AlertSeverity, { dot: string; valueClass: string }> = {
  danger: { dot: 'bg-danger', valueClass: 'text-danger' },
  warning: { dot: 'bg-warning', valueClass: 'text-warning' },
  success: { dot: 'bg-success', valueClass: 'text-success' },
  info: { dot: 'bg-muted', valueClass: 'text-muted' },
}

export function AlertsPane({ alerts }: { alerts: readonly OverviewAlert[] }) {
  return (
    <section aria-labelledby="overview-alerts-title" className="space-y-3">
      <h2 id="overview-alerts-title" className="text-base font-semibold leading-6 tracking-tight text-foreground">
        Needs attention
      </h2>
      <ul className="space-y-3" aria-live="polite">
        {alerts.map((alert) => {
          const meta = severityMeta[alert.severity]
          return (
            <li key={alert.id} className="rounded-xl border border-border bg-surface p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h3 className="flex items-center gap-2 text-sm font-semibold leading-5 text-foreground">
                    <span className={cn('size-2 shrink-0 rounded-full', meta.dot)} aria-hidden="true" />
                    <span className="truncate">{alert.title}</span>
                  </h3>
                  <p className="text-xs leading-4 text-muted">{alert.detail}</p>
                </div>
                <span className={cn('shrink-0 text-lg font-bold leading-6 tabular-nums', meta.valueClass)}>
                  {alert.value}
                </span>
              </div>
              <div className="mt-3">
                <Link
                  to={alert.href}
                  className="text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                >
                  {alert.hrefLabel}
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function AlertsPaneSkeleton() {
  return (
    <section aria-label="Needs attention" className="space-y-3">
      <Skeleton className="skeleton-wash h-5 w-40 rounded-md" aria-hidden="true" />
      <div className="space-y-3" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="skeleton-wash h-24 rounded-xl" />
        ))}
      </div>
    </section>
  )
}

/** Terminal state once every source has loaded and nothing needs attention. */
export function AlertsPaneEmpty() {
  return (
    <section aria-labelledby="overview-alerts-title" className="space-y-3">
      <h2 id="overview-alerts-title" className="text-base font-semibold leading-6 tracking-tight text-foreground">
        Needs attention
      </h2>
      <div className="flex items-center gap-3 rounded-xl border border-success/30 bg-success-soft p-4 text-sm text-foreground">
        <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden="true" />
        <p>All clear — nothing needs your attention right now.</p>
      </div>
    </section>
  )
}
