import { useOnline } from '../../hooks/useOnline'
import { WifiOff } from 'lucide-react'

export function OfflineBanner() {
  const online = useOnline()
  if (online) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="notice-in flex min-h-10 items-center justify-center gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-sm font-medium leading-5 text-warning-soft-foreground"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <span>You are offline. Changes will be saved once your connection returns.</span>
    </div>
  )
}
