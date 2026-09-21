import { Link } from 'react-router-dom'
import { APP_NAME } from '../../../lib/constants'
import { initials, formatRating } from '../lib/storefront'
import { StorefrontBadges } from './StorefrontBadges'
import type { StorefrontBadgeConfig, StorefrontProfile, StorefrontStats } from '../../../lib/types'

interface StorefrontProfileHeaderProps {
  profile: StorefrontProfile
  stats: StorefrontStats
  badges: StorefrontBadgeConfig[]
  interactive?: boolean
  showProfile?: boolean
  showStats?: boolean
  showBadges?: boolean
}

function EmptyStat() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M2 10a8 8 0 1116 0 8 8 0 01-16 0zm3 0a1 1 0 011-1h8a1 1 0 110 2H6a1 1 0 01-1-1z"
        clipRule="evenodd"
      />
    </svg>
  )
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
  const ratingValue = stats.rating_avg != null ? `${formatRating(stats.rating_avg)}/5` : <EmptyStat />
  const ratingLabel = stats.rating_count === 1 ? '1 rating' : `${stats.rating_count} ratings`
  const testimonialLabel = stats.testimonials_count === 1 ? 'testimonial' : 'testimonials'

  const cta = (
    <span
      className="inline-flex min-h-11 items-center rounded-full px-4 py-2 text-xs font-semibold leading-4 shadow-sm transition-standard hover:brightness-110 press-subtle motion-reduce:transform-none"
      style={{ backgroundColor: 'var(--storefront-header-text)', color: 'var(--storefront-header-bg)' }}
    >
      Start your page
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
            aria-label="Start your page on PayPage"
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
            <div className="h-16 w-16 overflow-hidden rounded-full border-2 shadow-md ring-2 ring-black/10" style={{ borderColor: 'var(--storefront-header-chip-border)' }}>
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={`${name} avatar`}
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
            <span
              className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border-2 p-1 shadow-md"
              style={{ backgroundColor: 'var(--storefront-accent)', borderColor: 'var(--storefront-header-bg)', color: 'var(--storefront-header-text)' }}
              aria-label="Verified"
            >
              <svg className="h-3 w-3 fill-current" viewBox="0 0 20 20" aria-hidden="true">
                <path
                  clipRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  fillRule="evenodd"
                />
              </svg>
            </span>
          </div>
        ) : null}

        {showStats ? (
          <div className="grid min-w-0 flex-1 grid-cols-3 divide-x text-center" style={{ borderColor: 'var(--storefront-header-stats-divider)' }}>
            <div className="flex min-w-0 flex-col px-0.5">
              <span className="text-base font-bold leading-6 tracking-tight" style={{ color: 'var(--storefront-header-text)' }}>
                {ratingValue}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4" style={{ color: 'var(--storefront-header-muted)' }}>
                {ratingLabel}
              </span>
            </div>
            <div className="flex min-w-0 flex-col px-0.5">
              <span className="text-base font-bold leading-6 tracking-tight" style={{ color: 'var(--storefront-header-text)' }}>
                {stats.bookings_count != null ? stats.bookings_count : <EmptyStat />}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4" style={{ color: 'var(--storefront-header-muted)' }}>
                bookings
              </span>
            </div>
            <div className="flex min-w-0 flex-col px-0.5">
              <span className="text-base font-bold leading-6 tracking-tight" style={{ color: 'var(--storefront-header-text)' }}>
                {stats.testimonials_count}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-xs font-medium leading-4" style={{ color: 'var(--storefront-header-muted)' }}>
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
            <p className="text-sm font-normal leading-5" style={{ color: 'var(--storefront-header-bio)' }}>
              {profile.bio}
            </p>
          ) : null}
        </div>
      ) : null}

      {showBadges ? <StorefrontBadges badges={badges} /> : null}
    </header>
  )
}