import { Instagram, Linkedin, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { SocialEntry } from '../lib/storefront'

const ICONS: Record<SocialEntry['key'], LucideIcon> = {
  instagram: Instagram,
  youtube: Youtube,
  linkedin: Linkedin,
  x: Twitter,
}

interface StorefrontSocialLinksProps {
  entries: SocialEntry[]
  tone?: 'default' | 'onImage'
  className?: string
}

export function StorefrontSocialLinks({ entries, tone = 'default', className }: StorefrontSocialLinksProps) {
  if (entries.length === 0) return null

  return (
    <ul className={cn('flex flex-wrap items-center justify-center gap-2', className)}>
      {entries.map((entry) => {
        const Icon = ICONS[entry.key]
        return (
          <li key={entry.key}>
            <a
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${entry.label} (opens in a new tab)`}
              className={cn(
                'inline-flex size-11 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2',
                tone === 'onImage'
                  ? 'border-white/30 bg-black/20 text-white hover:bg-black/35'
                  : 'border-border bg-surface text-foreground hover:border-accent hover:text-accent',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
            </a>
          </li>
        )
      })}
    </ul>
  )
}
