import { useState } from 'react'
import type { StorefrontBadgeConfig } from '../../../lib/types'

interface StorefrontBadgesProps {
  badges: StorefrontBadgeConfig[]
}

const ICON_COLOR: Record<StorefrontBadgeConfig['kind'], string> = {
  accent: 'text-purple-300',
  gold: 'text-amber-300',
  outline: 'text-emerald-300',
}

const MAX_VISIBLE = 4

export function StorefrontBadges({ badges }: StorefrontBadgesProps) {
  const [showAll, setShowAll] = useState(false)
  const overflow = Math.max(0, badges.length - MAX_VISIBLE)
  const shown = overflow === 0 || showAll ? badges : badges.slice(0, MAX_VISIBLE)

  if (badges.length === 0) return null

  return (
    <div className="no-scrollbar flex items-center space-x-1.5 overflow-x-auto pt-1">
      {shown.map((badge) => (
        <span
          key={`${badge.label}-${badge.icon}`}
          className="flex h-6 flex-shrink-0 items-center space-x-1 rounded-full border px-2.5 shadow-xs backdrop-blur-sm"
          style={{
            backgroundColor: 'var(--storefront-header-chip-bg)',
            borderColor: 'var(--storefront-header-chip-border)',
          }}
        >
          <BadgeIcon name={badge.icon} kind={badge.kind} />
          <span style={{ color: 'var(--storefront-header-text)' }} className="whitespace-nowrap text-[10px] font-medium">
            {badge.label}
          </span>
        </span>
      ))}
      {overflow > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll((current) => !current)}
          className="rounded whitespace-nowrap pl-1 text-xs font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          style={{ color: 'var(--storefront-header-text)' }}
        >
          {showAll ? 'Show less' : `+${overflow} more`}
        </button>
      ) : null}
    </div>
  )
}

function BadgeIcon({ name, kind }: { name: string; kind: StorefrontBadgeConfig['kind'] }) {
  const color = ICON_COLOR[kind]
  switch ((name ?? '').toLowerCase()) {
    case 'zap':
      return (
        <svg className={`h-3 w-3 ${color}`} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      )
    case 'star':
      return (
        <svg className={`h-3 w-3 ${color}`} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
        </svg>
      )
    default:
      return (
        <svg className={`h-3 w-3 ${color}`} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2l2.9 6.26L21 9.27l-4.5 4.38L17.8 21 12 17.77 6.2 21l1.3-7.35L3 9.27l6.1-1.01z" />
        </svg>
      )
  }
}