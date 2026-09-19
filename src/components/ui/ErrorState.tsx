import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@heroui/react'
import { cn } from '../../lib/utils'

interface ErrorStateProps {
  title?: string
  description?: string
  onRetry?: () => void
  retryLabel?: string
  className?: string
  action?: ReactNode
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'We could not load this right now. Please try again.',
  onRetry,
  retryLabel = 'Try again',
  className,
  action,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface px-6 py-12 text-center',
        className,
      )}
    >
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="mx-auto max-w-md text-sm text-muted">{description}</p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onPress={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
      {action}
    </div>
  )
}
