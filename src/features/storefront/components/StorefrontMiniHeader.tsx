import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import type { StorefrontProfile } from '../../../lib/types'
import { initials } from '../lib/storefront'

export function BackToStorefront({ username }: { username: string }) {
  return (
    <Link
      to={`/@${username}`}
      // min-w-0 + truncate so a long handle shrinks (and ellipsises) instead of
      // wrapping or colliding with the profile beside it in the header row.
      className="inline-flex min-h-11 min-w-0 items-center gap-1.5 truncate rounded-lg px-2 text-sm font-medium leading-5 text-muted transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
      Back to @{username}
    </Link>
  )
}

export function StorefrontMiniHeader({
  profile,
  username,
  accent,
}: {
  profile: StorefrontProfile
  username: string
  accent: string
}) {
  const themeStyle = { '--mini-accent': accent } as CSSProperties
  return (
    <div className="flex items-center gap-3">
      <Link
        to={`/@${username}`}
        aria-label={`${profile.name}’s PayPage`}
        style={{ backgroundColor: accent }}
        className="inline-flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border text-sm font-semibold text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        {profile.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="size-full object-cover" />
        ) : (
          initials(profile.name)
        )}
      </Link>
      <div className="min-w-0">
        <Link
          to={`/@${username}`}
          style={themeStyle}
          className="block truncate text-sm font-semibold text-foreground transition hover:text-[var(--mini-accent)]"
        >
          {profile.name}
        </Link>
        <p className="truncate text-xs text-muted">@{profile.username}</p>
      </div>
    </div>
  )
}
