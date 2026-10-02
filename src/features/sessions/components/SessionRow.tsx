import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { MerchTagButton } from '../../../components/ui/MerchTagButton'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import { StatusPill } from '../../../components/ui/StatusPill'
import { timeAgo } from '../../../lib/format'
import type { Session } from '../../../lib/types'
import { SESSION_STATUS_META } from '../lib/sessionForm'
import { SessionStatusActions } from './SessionStatusActions'
import { useSessionTags } from '../hooks/useSessionMutations'

export function SessionRow({ session }: { session: Session }) {
  const meta = SESSION_STATUS_META[session.status]
  const tags = useSessionTags()

  return (
    <li className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-secondary/50">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/dashboard/sessions/${session.id}`}
            className="truncate rounded text-sm font-semibold leading-5 tracking-tight text-foreground hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {session.title}
          </Link>
          <StatusPill tone={meta.tone} label={meta.label} />
        </div>
        <p className="mt-0.5 line-clamp-1 text-xs leading-4 text-muted">
          {session.description?.trim() || 'No description yet.'}
        </p>
        <div className="mt-1 flex items-center gap-2 text-xs leading-4 text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {session.duration_minutes} min
          </span>
          <span aria-hidden="true">·</span>
          <span>Updated {timeAgo(session.updated_at)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MerchTagButton
            tag="is_featured"
            active={session.is_featured}
            pending={tags.isPending}
            onToggle={() =>
              tags.mutate({ item: session, tag: 'is_featured', on: !session.is_featured })
            }
          />
          <MerchTagButton
            tag="is_bestseller"
            active={session.is_bestseller}
            pending={tags.isPending}
            onToggle={() =>
              tags.mutate({ item: session, tag: 'is_bestseller', on: !session.is_bestseller })
            }
          />
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <PricingLabel fields={session} size="sm" showSuggestion />
        <SessionStatusActions session={session} />
      </div>
    </li>
  )
}
