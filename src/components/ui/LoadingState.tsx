import { Skeleton, Spinner } from '@heroui/react'
import { cn } from '../../lib/utils'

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
    <div className="space-y-6" aria-hidden="true">
      <div className="space-y-2">
        <Skeleton className="h-8 w-52 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
    </div>
  )
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className={cn('h-16 rounded-xl')} />
      ))}
    </div>
  )
}
