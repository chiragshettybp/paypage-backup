import { useId } from 'react'
import { Link } from 'react-router-dom'
import { formatRating } from '../lib/storefront'
import type { StorefrontSession } from '../../../lib/types'
import { isFreePricing, toPricingConfig } from '../../../lib/pricing'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import { StorefrontMerchBadges } from './StorefrontMerchBadges'

interface StorefrontSessionCardProps {
  username: string
  session: StorefrontSession
  rating: number | null
  interactive?: boolean
}

export function StorefrontSessionCard({
  username,
  session,
  rating,
  interactive = true,
}: StorefrontSessionCardProps) {
  const titleId = useId()
  // Only a genuinely zero-charge session gets the Free pill and the plain
  // "Book" CTA. A pay-what-you-like session priced from 0 is not free, it is
  // open-ended, and `PricingLabel` says so.
  const config = toPricingConfig(session)
  const free = isFreePricing(config)

  const card = (
    <>
      <div
        className="mb-2 flex items-center justify-between gap-3 text-xs font-medium leading-4"
        style={{ color: 'var(--storefront-secondary-text)' }}
      >
        <span className="truncate">Video meeting · {session.duration_minutes} mins</span>
        {rating != null ? (
          <span
            className="flex flex-shrink-0 items-center gap-1 text-xs font-semibold leading-4"
            style={{ color: 'var(--storefront-primary-text)' }}
          >
            <span className="text-xs" style={{ color: 'var(--storefront-accent)' }} aria-hidden="true">
              ★
            </span>
            <span>{formatRating(rating)}</span>
          </span>
        ) : null}
      </div>

      <h2
        id={titleId}
        className="text-lg font-bold leading-7 tracking-tight"
        style={{ color: 'var(--storefront-primary-text)' }}
      >
        {session.title}
      </h2>

      {session.description?.trim() ? (
        <p
          className="mt-1.5 max-w-lg text-xs leading-relaxed"
          style={{ color: 'var(--storefront-secondary-text)' }}
        >
          {session.description}
        </p>
      ) : null}

      <div
        className="mt-4 flex items-center justify-between gap-3 border-t pt-3.5"
        style={{ borderColor: 'var(--storefront-card-border)' }}
      >
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <StorefrontMerchBadges
            featured={session.is_featured}
            bestseller={session.is_bestseller}
          />
          {free ? (
            <span
              className="inline-flex min-h-8 items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-bold uppercase leading-4 tracking-wider"
              style={freePillStyle()}
            >
              Free
            </span>
          ) : (
            <PricingLabel
              fields={session}
              showSuggestion
              color="var(--storefront-primary-text)"
            />
          )}
        </span>
        <span
          className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold shadow-xs transition-standard hover:brightness-110 press-strong motion-reduce:transform-none"
          style={{ backgroundColor: 'var(--storefront-button-bg)', color: 'var(--storefront-button-text)' }}
        >
          {free ? 'Book' : 'Book now'}
          <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 20 20" aria-hidden="true">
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
      backgroundColor: 'var(--storefront-badge-bg)',
      borderColor: 'rgba(16, 185, 129, 0.35)',
      color: 'var(--storefront-badge-text)',
    }
  }

  const classes =
    'block cursor-pointer rounded-2xl border p-4 shadow-sm transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 sm:p-5'
  const style = {
    backgroundColor: 'var(--storefront-card-bg)',
    borderColor: 'var(--storefront-card-border)',
  }

  const href = `/@${username}/session/${session.id}`

  if (interactive) {
    return (
      <article>
        <Link to={href} aria-labelledby={titleId} className={classes} style={style}>
          {card}
        </Link>
      </article>
    )
  }
  return (
    <article>
      <a href={href} target="_blank" rel="noreferrer" aria-labelledby={titleId} className={classes} style={style}>
        {card}
      </a>
    </article>
  )
}
