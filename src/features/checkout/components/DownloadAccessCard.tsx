import { AlertCircle, Download, FileWarning, RefreshCw } from 'lucide-react'
import { Button, Skeleton } from '@heroui/react'
import type { DeliveryInfo } from '../../../lib/types'

interface DownloadAccessCardProps {
  delivery: DeliveryInfo | undefined
  isLoading: boolean
  isError: boolean
  onRetry: () => void
}

export function DownloadAccessCard({ delivery, isLoading, isError, onRetry }: DownloadAccessCardProps) {
  if (isLoading) {
    return (
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
        <Skeleton className="h-5 w-40 rounded-lg" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    )
  }

  if (isError || !delivery) {
    return (
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 text-center">
        <AlertCircle className="mx-auto size-6 text-danger" aria-hidden="true" />
        <p className="text-sm text-muted">We couldn’t prepare your download link yet.</p>
        <Button variant="secondary" size="sm" onPress={onRetry}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Try again
        </Button>
      </div>
    )
  }

  if (delivery.file_unavailable) {
    return (
      <div className="space-y-2 rounded-2xl border border-warning/40 bg-warning-soft p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileWarning className="size-4 text-warning" aria-hidden="true" />
          File coming soon
        </div>
        <p className="text-sm text-muted">
          Your payment went through, but the creator hasn’t attached the file yet. We’ve let them
          know — keep this page or your receipt email, and you’ll be able to download once it’s
          added.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Your download</h2>
        <p className="text-xs text-muted">This secure link expires in a few minutes.</p>
      </div>
      <Button
        fullWidth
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
