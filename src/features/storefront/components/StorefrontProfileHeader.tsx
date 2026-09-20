import { Link } from 'react-router-dom'
import { Link2 } from 'lucide-react'
import { APP_NAME } from '../../../lib/constants'
import { initials, formatRating } from '../lib/storefront'
import { StorefrontBadges } from './StorefrontBadges'
import type { StorefrontBadgeConfig, StorefrontProfile, StorefrontStats, StorefrontTheme } from '../../../lib/types'

interface StorefrontProfileHeaderProps {
  profile: StorefrontProfile
  stats: StorefrontStats
  badges: StorefrontBadgeConfig[]
  theme: StorefrontTheme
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
  theme,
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
      className="px-4 py-2 text-xs font-semibold rounded-full shadow-sm transition-all hover:bg-neutral-100 active:scale-95"
      style={{ backgroundColor: theme.headerText, color: theme.headerBackground }}
    >
      Start your page
    </span>
  )

  return (
    <header className="px-4 pt-4 pb-6 text-white" data-purpose="creator-profile-header">
      <nav aria-label="Top navigation" className="mb-5 flex items-center justify-between">
        <Link to="/" className="flex items-center space-x-2 rounded-lg" aria-label={`${APP_NAME} home`}>
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg object-contain text-white shadow-sm"
            style={{ backgroundColor: 'rgba(255, 255, 255, 0.15)' }}
          >
            <Link2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-xl font-bold leading-none tracking-tight" style={{ color: theme.headerText }}>
            {APP_NAME}
          </span>
        </Link>
        {interactive ? (
          <button
            type="button"
            className="cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {cta}
          </button>
        ) : (
          cta
        )}
      </nav>

      <div className="mb-4 flex items-center space-x-4" data-purpose="avatar-and-stats">
        {showProfile ? (
          <div className="relative flex-shrink-0">
            <div className="h-16 w-16 overflow-hidden rounded-full border-2 shadow-md ring-2 ring-black/10" style={{ borderColor: 'rgba(255, 255, 255, 0.2)' }}>
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={`${name} avatar`}
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <span
                  className="flex h-full w-full items-center justify-center text-lg font-bold"
                  style={{ backgroundColor: theme.buttonBackground, color: theme.buttonText }}
                >
                  {initials(name)}
                </span>
              )}
            </div>
            <span
              className="absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border-2 p-1 shadow-md"
              style={{ backgroundColor: theme.accent, borderColor: theme.headerBackground, color: theme.headerText }}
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
          <div className="grid flex-1 grid-cols-3 divide-x text-center" style={{ borderColor: 'rgba(255, 255, 255, 0.15)' }}>
            <div className="flex flex-col px-1">
              <span className="text-base font-extrabold leading-tight tracking-tight" style={{ color: theme.headerText }}>
                {ratingValue}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-tight" style={{ color: 'rgba(255, 255, 255, 0.8)' }}>
                {ratingLabel}
              </span>
            </div>
            <div className="flex flex-col px-1">
              <span className="text-base font-extrabold leading-tight tracking-tight" style={{ color: theme.headerText }}>
                {stats.bookings_count != null ? stats.bookings_count : <EmptyStat />}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-tight" style={{ color: 'rgba(255, 255, 255, 0.8)' }}>
                bookings
              </span>
            </div>
            <div className="flex flex-col px-1">
              <span className="text-base font-extrabold leading-tight tracking-tight" style={{ color: theme.headerText }}>
                {stats.testimonials_count}
              </span>
              <span className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-tight" style={{ color: 'rgba(255, 255, 255, 0.8)' }}>
                {testimonialLabel}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {showProfile ? (
        <div className="mb-3 space-y-1.5" data-purpose="profile-bio">
          <h1 className="text-lg font-extrabold tracking-normal" style={{ color: theme.headerText }}>
            {name}
          </h1>
          {profile.bio?.trim() ? (
            <p className="text-xs font-normal leading-relaxed opacity-95" style={{ color: 'rgba(255, 255, 255, 0.9)' }}>
              {profile.bio}
            </p>
          ) : null}
        </div>
      ) : null}

      {showBadges ? <StorefrontBadges badges={badges} theme={theme} /> : null}
    </header>
  )
}