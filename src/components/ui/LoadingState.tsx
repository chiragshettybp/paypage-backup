import { Skeleton, Spinner } from '@heroui/react'
import { cn } from '../../lib/utils'
import { StatGrid } from './StatGrid'

export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-4 py-16"
      role="status"
      aria-live="polite"
    >
      <Spinner size="lg" color="accent" />
      <p className="text-sm leading-5 text-muted">{label}</p>
    </div>
  )
}

export function InlineLoader({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <Spinner size="sm" color="accent" />
      {label ? <span className="text-sm text-muted">{label}</span> : null}
    </span>
  )
}

export function PageSkeleton() {
  return (
    <div className="skeleton-crossfade space-y-6" aria-hidden="true">
      <div className="space-y-2">
        <Skeleton className="skeleton-wash h-8 w-52 rounded-lg" />
        <Skeleton className="skeleton-wash h-4 w-80 max-w-full rounded-md" />
      </div>
      <StatGrid className="sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="skeleton-wash h-28 rounded-xl" />
        ))}
      </StatGrid>
    </div>
  )
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton-crossfade space-y-3" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className={cn('skeleton-wash h-16 rounded-xl')} />
      ))}
    </div>
  )
}

export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('card min-w-0 p-4 sm:p-5', className)} aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton className="skeleton-wash size-10 shrink-0 rounded-xl" />
        <Skeleton className="skeleton-wash h-4 w-24 rounded-md" />
      </div>
      <Skeleton className="skeleton-wash mt-5 h-7 w-28 rounded-md" />
      <Skeleton className="skeleton-wash mt-2 h-3 w-20 rounded" />
    </div>
  )
}
