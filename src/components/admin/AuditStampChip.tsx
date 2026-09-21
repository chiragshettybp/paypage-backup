import { User } from 'lucide-react'
import { cn } from '../../lib/utils'
import { formatDateTime } from '../../lib/format'

interface AuditStampChipProps {
  actor: string
  timestamp: string
  className?: string
}

export function AuditStampChip({ actor, timestamp, className }: AuditStampChipProps) {
  const when = formatDateTime(timestamp)
  const label = `${actor} · ${when}`
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full bg-surface-secondary px-2.5 py-1 text-xs leading-4 text-muted',
        className,
      )}
      title={label}
    >
      <User className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{actor}</span>
      <span className="shrink-0 tabular-nums" aria-hidden="true">
        · {when}
      </span>
    </span>
  )
}