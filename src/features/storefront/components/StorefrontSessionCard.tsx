import { useId } from 'react'
import { Link } from 'react-router-dom'
import { formatInr } from '../../../lib/format'
import { formatRating } from '../lib/storefront'
import type { StorefrontSession, StorefrontTheme } from '../../../lib/types'

interface StorefrontSessionCardProps {
  username: string
  session: StorefrontSession
  theme: StorefrontTheme
  rating: number | null
  interactive?: boolean
}

export function StorefrontSessionCard({
  username,
  session,
  theme,
  rating,
  interactive = true,
}: StorefrontSessionCardProps) {
  const titleId = useId()
  const free = session.price === 0

  const card = (
    <>
      <div className="mb-2 flex items-center justify-between text-xs font-medium" style={{ color: theme.secondaryText }}>
        <span>Video meeting · {session.duration_minutes} mins</span>
        {rating != null ? (
          <span className="flex items-center text-xs font-semibold" style={{ color: theme.primaryText }}>
            <span className="mr-1 text-[12px]" style={{ color: theme.accent }}>
              ★
            </span>
            <span>{formatRating(rating)}</span>
          </span>
        ) : null}
      </div>
      <div className="mb-4">
        <h2 id={titleId} className="text-base font-extrabold tracking-tight" style={{ color: theme.primaryText }}>
          {session.title}
        </h2>
        {session.description?.trim() ? (
          <p className="mt-1 text-xs leading-relaxed" style={{ color: theme.secondaryText }}>
            {session.description}
          </p>
        ) : null}
      </div>
      <div className="flex items-center justify-between pt-1">
        {free ? (
          <span className="inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider" style={freePillStyle()}>
            Free
          </span>
        ) : (
          <span className="text-base font-extrabold tracking-tight" style={{ color: theme.primaryText }}>
            {formatInr(session.price)}
          </span>
        )}
        <span
          className="flex h-11 w-11 items-center justify-center rounded-full shadow-xs transition-transform hover:brightness-110 active:scale-95"
          style={{ backgroundColor: theme.buttonBackground, color: theme.buttonText }}
        >
          <svg className="h-4 w-4 fill-current" viewBox="0 0 20 20" aria-hidden="true">
            <path
              clipRule="evenodd"
              d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
              fillRule="evenodd"
            />
          </svg>
        </span>
      </div>
    </>
  )

  function freePillStyle() {
    return {
      backgroundColor: theme.badgeBackground,
      borderColor: 'rgba(16, 185, 129, 0.35)',
      color: theme.badgeText,
    }
  }

  const classes = 'cursor-pointer rounded-2xl border bg-white p-4 shadow-sm transition-shadow hover:shadow-md'
  const style = { backgroundColor: theme.cardBackground, borderColor: theme.cardBorder }

  if (interactive) {
    return (
      <article>
        <Link to={`/@${username}/session/${session.id}`} aria-labelledby={titleId} className={classes} style={style}>
          {card}
        </Link>
      </article>
    )
  }
  return (
    <article>
      <div className={classes} style={style}>
        {card}
      </div>
    </article>
  )
}