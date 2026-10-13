import { Link } from 'react-router-dom'
import { CalendarCheck, MessageSquareQuote, Star } from 'lucide-react'
import { APP_NAME } from '../../../lib/constants'
import { initials, formatRating } from '../lib/storefront'
import { StorefrontBadgeImages } from '../../../components/ui/StorefrontBadgeImages'
import type { StorefrontBadgeId, StorefrontProfile, StorefrontStats } from '../../../lib/types'

const EMPTY_STAT_VALUE = '0'

interface StorefrontProfileHeaderProps {
  profile: StorefrontProfile
  stats: StorefrontStats
  badges: StorefrontBadgeId[]
  interactive?: boolean
  showProfile?: boolean
  showStats?: boolean
  showBadges?: boolean
}

export function StorefrontProfileHeader({
  profile,
  stats,
  badges,
  interactive = true,
  showProfile = true,
  showStats = true,
  showBadges = true,
}: StorefrontProfileHeaderProps) {
  const name = profile.name ?? profile.username ?? APP_NAME
  const ratingValue = stats.rating_avg != null ? `${formatRating(stats.rating_avg)}/5` : EMPTY_STAT_VALUE
  const bookingsValue = stats.bookings_count != null ? String(stats.bookings_count) : EMPTY_STAT_VALUE
  const ratingLabel = stats.rating_count === 1 ? '1 rating' : `${stats.rating_count} ratings`
  const testimonialLabel = stats.testimonials_count === 1 ? 'testimonial' : 'testimonials'

  const cta = (
    <span
      className="inline-flex min-h-11 items-center rounded-full px-4 py-2 text-xs font-semibold leading-4 shadow-sm transition-standard hover:brightness-110 press-subtle motion-reduce:transform-none"
      style={{ backgroundColor: 'var(--storefront-header-text)', color: 'var(--storefront-header-bg)' }}
    >
      Create your page
    </span>
  )

  return (
    <header
      className="px-5 pb-6 pt-5"
      style={{ backgroundColor: 'var(--storefront-header-bg)', color: 'var(--storefront-header-text)' }}
      data-purpose="creator-profile-header"
    >
      <nav aria-label="Top navigation" className="mb-5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" aria-label={`${APP_NAME} home`}>
          <img
            src="/storefront-logo.png"
            alt=""
            className="h-7 w-7 object-contain opacity-90"
            width={28}
            height={28}
          />
          <span className="text-xl font-bold leading-none tracking-tight" style={{ color: 'var(--storefront-header-text)' }}>
            {APP_NAME}
          </span>
        </Link>
        {interactive ? (
          <Link
            to="/signup"
            className="cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            aria-label="Create your page on PayPage"
          >
            {cta}
          </Link>
        ) : (
          cta
        )}
      </nav>

      <div className="mb-4 flex items-center gap-4" data-purpose="avatar-and-stats">
        {showProfile ? (
          <div className="relative flex-shrink-0">
            <div className="h-[4.8rem] w-[4.8rem] overflow-hidden rounded-full border-2 shadow-md ring-2 ring-black/10" style={{ borderColor: 'var(--storefront-header-chip-border)' }}>
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={`${name} avatar`}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <span
                  className="flex h-full w-full items-center justify-center text-lg font-bold"
                  style={{ backgroundColor: 'var(--storefront-header-chip-bg)', color: 'var(--storefront-header-text)' }}
                >
                  {initials(name)}
                </span>
              )}
            </div>
            <img
              src="/badge.png"
              alt="Verified creator"
              className="absolute -bottom-1.5 -right-1.5 h-7 w-7 object-contain"
              width={28}
              height={28}
              aria-hidden="true"
            />
          </div>
        ) : null}

        {showStats ? (
          <div
            className="grid min-w-0 flex-1 grid-cols-3 divide-x"
            style={{ borderColor: 'var(--storefront-header-stats-divider)' }}
            data-purpose="storefront-stats"
          >
            <div className="flex min-w-0 flex-col items-center justify-start px-1 text-center">
              <span
                className="inline-flex min-w-0 items-center justify-center gap-1 text-base font-bold leading-6 tracking-tight"
                style={{ color: 'var(--storefront-header-text)' }}
              >
                <Star
                  className="size-3.5 shrink-0"
                  style={{ color: 'var(--storefront-header-icon)', fill: 'var(--storefront-header-icon)' }}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{ratingValue}</span>
              </span>
              <span
                className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4"
                style={{ color: 'var(--storefront-header-muted)' }}
              >
                {ratingLabel}
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-start px-1 text-center">
              <span
                className="inline-flex min-w-0 items-center justify-center gap-1 text-base font-bold leading-6 tracking-tight"
                style={{ color: 'var(--storefront-header-text)' }}
              >
                <CalendarCheck
                  className="size-3.5 shrink-0"
                  style={{ color: 'var(--storefront-header-icon)' }}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{bookingsValue}</span>
              </span>
              <span
                className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4"
                style={{ color: 'var(--storefront-header-muted)' }}
              >
                bookings
              </span>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-start px-1 text-center">
              <span
                className="inline-flex min-w-0 items-center justify-center gap-1 text-base font-bold leading-6 tracking-tight"
                style={{ color: 'var(--storefront-header-text)' }}
              >
                <MessageSquareQuote
                  className="size-3.5 shrink-0"
                  style={{ color: 'var(--storefront-header-icon)' }}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">{stats.testimonials_count}</span>
              </span>
              <span
                className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4"
                style={{ color: 'var(--storefront-header-muted)' }}
              >
                {testimonialLabel}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {showProfile ? (
        <div className="mb-3 space-y-1.5" data-purpose="profile-bio">
          <h1 className="text-lg font-bold leading-7 tracking-tight" style={{ color: 'var(--storefront-header-text)' }}>
            {name}
          </h1>
          {profile.bio?.trim() ? (
            <p className="whitespace-pre-line text-sm font-normal leading-5" style={{ color: 'var(--storefront-header-bio)' }}>
              {profile.bio}
            </p>
          ) : null}
        </div>
      ) : null}

      {showBadges ? <StorefrontBadgeImages ids={badges} /> : null}
    </header>
  )
}
