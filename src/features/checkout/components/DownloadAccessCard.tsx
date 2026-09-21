import { AlertCircle, Download, FileWarning, RefreshCw } from 'lucide-react'
import { Button, Skeleton } from '@heroui/react'
import type { DeliveryInfo } from '../../../lib/types'

interface DownloadAccessCardProps {
  delivery: DeliveryInfo | undefined
  isLoading: boolean
  isError: boolean
  isRetrying?: boolean
  onRetry: () => void
}

export function DownloadAccessCard({ delivery, isLoading, isError, isRetrying = false, onRetry }: DownloadAccessCardProps) {
  if (isLoading) {
    return (
      <div className="skeleton-crossfade space-y-3 rounded-xl border border-border bg-surface shadow-sm p-5">
        <Skeleton className="skeleton-wash h-5 w-40 rounded-lg" />
        <Skeleton className="skeleton-wash h-11 w-full rounded-xl" />
      </div>
    )
  }

  if (isError || !delivery) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-surface shadow-sm p-5 text-center">
        <AlertCircle className="mx-auto size-6 text-danger" aria-hidden="true" />
        <p className="text-sm leading-5 text-muted">We couldn’t prepare your download link yet.</p>
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          isPending={isRetrying}
          onPress={onRetry}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Try again
        </Button>
      </div>
    )
  }

  if (delivery.file_unavailable) {
    return (
      <div className="space-y-2 rounded-xl border border-warning/30 bg-warning-soft p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold leading-5 text-warning-soft-foreground">
          <FileWarning className="size-4 shrink-0" aria-hidden="true" />
          File coming soon
        </div>
        <p className="text-sm leading-5 text-warning-soft-foreground">
          Your payment went through, but the creator hasn’t attached the file yet. We’ve let them
          know — keep this page or your receipt email, and you’ll be able to download once it’s
          added.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-5 shadow-sm">
      <div className="space-y-0.5">
        <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Your download</h2>
        <p className="text-xs leading-4 text-muted">This secure link expires in a few minutes.</p>
      </div>
      <Button
        fullWidth
        className="min-h-12"
        onPress={() => {
          if (delivery.download_url) window.open(delivery.download_url, '_blank', 'noopener')
        }}
      >
        <Download className="size-4" aria-hidden="true" />
        Download {delivery.item_title ?? 'your file'}
      </Button>
    </div>
  )
}
