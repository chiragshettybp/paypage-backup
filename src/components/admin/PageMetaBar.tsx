import { cn } from '../../lib/utils'
import { formatTime } from '../../lib/format'

export interface PageMetaSource {
  label: string
  kind: 'authoritative' | 'derived'
}

interface PageMetaBarProps {
  sources?: readonly PageMetaSource[]
  updatedAt?: string
  className?: string
}

export function PageMetaBar({ sources = [], updatedAt, className }: PageMetaBarProps) {
  const time = formatTime(updatedAt)
  return (
    <p className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-4 text-muted', className)}>
      {sources.map((source) => (
        <span key={source.label} className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              'size-1.5 rounded-full',
              source.kind === 'authoritative' ? 'bg-success' : 'bg-warning',
            )}
            aria-hidden="true"
          />
          {source.label}
        </span>
      ))}
      {updatedAt && time !== '—' ? (
        <time dateTime={updatedAt} className="tabular-nums">
          Updated {time}
        </time>
      ) : null}
    </p>
  )
}