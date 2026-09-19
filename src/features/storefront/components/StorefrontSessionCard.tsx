import { Link } from 'react-router-dom'
import { CalendarClock, Clock } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import type { StorefrontSession } from '../../../lib/types'

interface StorefrontSessionCardProps {
  username: string
  session: StorefrontSession
}

export function StorefrontSessionCard({ username, session }: StorefrontSessionCardProps) {
  return (
    <li className="group">
      <Link
        to={`/@${username}/session/${session.id}`}
        className="flex h-full items-start gap-4 rounded-2xl border border-border bg-surface p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
          <CalendarClock className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-sm font-semibold text-foreground">{session.title}</h3>
          {session.description?.trim() ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted">{session.description}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden="true" />
              {session.duration_minutes} min
            </span>
            <Amount value={session.price} className="text-sm font-semibold" />
          </div>
        </div>
      </Link>
    </li>
  )
}
