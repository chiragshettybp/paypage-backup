import { cn } from '../../../lib/utils'
import type { StorefrontConfig, StorefrontProfile } from '../../../lib/types'
import { initials, socialEntries } from '../lib/storefront'
import { StorefrontSocialLinks } from './StorefrontSocialLinks'

interface StorefrontHeroProps {
  profile: StorefrontProfile
  config: StorefrontConfig
}

export function StorefrontHero({ profile, config }: StorefrontHeroProps) {
  const hasImage = Boolean(config.backgroundUrl)
  const heading = config.heroTitle.trim() || profile.name
  const subtitle = config.tagline.trim() || profile.bio.trim()
  const socials = socialEntries(profile.social_links)

  return (
    <header className="relative isolate overflow-hidden border-b border-border">
      {hasImage ? (
        <img
          src={config.backgroundUrl ?? ''}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 -z-20 size-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-gradient-to-b from-accent-soft via-accent-soft/50 to-background"
        />
      )}
      {hasImage ? (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/45 to-black/20"
        />
      ) : null}

      <div className="mx-auto flex max-w-3xl flex-col items-center gap-4 px-4 pb-10 pt-12 text-center sm:pt-16">
        <span
          className={cn(
            'relative inline-flex size-24 items-center justify-center overflow-hidden rounded-full border-2 shadow-lg',
            hasImage ? 'border-white/70' : 'border-background ring-2 ring-accent/40',
          )}
        >
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="size-full object-cover" />
          ) : (
            <span className="flex size-full items-center justify-center bg-accent text-2xl font-semibold text-accent-foreground">
              {initials(profile.name)}
            </span>
          )}
        </span>

        <div className="space-y-1">
          <h1
            className={cn(
              'text-2xl font-bold tracking-tight sm:text-3xl',
              hasImage ? 'text-white' : 'text-foreground',
            )}
          >
            {heading}
          </h1>
          <p className={cn('text-sm font-medium', hasImage ? 'text-white/80' : 'text-accent')}>
            @{profile.username}
          </p>
        </div>

        {subtitle ? (
          <p
            className={cn(
              'max-w-xl whitespace-pre-line text-sm sm:text-base',
              hasImage ? 'text-white/90' : 'text-muted',
            )}
          >
            {subtitle}
          </p>
        ) : null}

        <StorefrontSocialLinks entries={socials} tone={hasImage ? 'onImage' : 'default'} />
      </div>
    </header>
  )
}

export function StorefrontBanner({ text }: { text: string }) {
  if (!text.trim()) return null
  return (
    <div
      role="status"
      className="bg-accent px-4 py-2.5 text-center text-sm font-medium text-accent-foreground"
    >
      {text}
    </div>
  )
}
