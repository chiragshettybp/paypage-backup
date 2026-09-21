import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@heroui/react'
import { cn } from '../../lib/utils'

interface ErrorStateProps {
  title?: string
  description?: string
  onRetry?: () => void
  retryLabel?: string
  isRetrying?: boolean
  className?: string
  action?: ReactNode
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'We could not load this right now. Please try again.',
  onRetry,
  retryLabel = 'Try again',
  isRetrying = false,
  className,
  action,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-surface px-6 py-12 text-center shadow-sm sm:px-8',
        className,
      )}
    >
      <span className="inline-flex size-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </span>
      <div className="space-y-1.5">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
        <p className="mx-auto max-w-md text-sm leading-5 text-muted">{description}</p>
      </div>
      {onRetry ? (
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          isDisabled={isRetrying}
          isPending={isRetrying}
          onPress={onRetry}
        >
          {retryLabel}
        </Button>
      ) : null}
      {action}
    </div>
  )
}
