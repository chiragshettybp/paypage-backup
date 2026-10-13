import type { StorefrontBadgeId } from './types'

export interface StorefrontBadgeDefinition {
  id: StorefrontBadgeId
  label: string
  image: string
}

/**
 * The fixed catalogue of storefront badges. A badge is artwork (a PNG) rather
 * than free-form text, so every storefront renders the same recognisable marks
 * and creators only choose which ones to show. This is the ONE source of truth
 * for badge identity, shared by the builder selector, the profile header and the
 * detail pages.
 */
export const STOREFRONT_BADGES: readonly StorefrontBadgeDefinition[] = [
  { id: 'featured', label: 'Featured', image: '/featured.png' },
  { id: 'bestseller', label: 'Bestseller', image: '/bestseller.png' },
]

export const STOREFRONT_BADGE_IDS: readonly StorefrontBadgeId[] = STOREFRONT_BADGES.map((badge) => badge.id)

const BADGE_BY_ID = new Map<string, StorefrontBadgeDefinition>(
  STOREFRONT_BADGES.map((badge) => [badge.id, badge]),
)

/** Resolves a badge definition by id, or null when the id is not in the catalogue. */
export function storefrontBadge(id: string | null | undefined): StorefrontBadgeDefinition | null {
  if (!id) return null
  return BADGE_BY_ID.get(id) ?? null
}

/** Type guard: is `value` a known catalogue badge id? */
export function isStorefrontBadgeId(value: string): value is StorefrontBadgeId {
  return BADGE_BY_ID.has(value)
}

/**
 * Coerces a persisted/legacy badges value into a clean, de-duplicated list of
 * catalogue ids. Accepts plain id strings and object entries carrying an `id`
 * (tolerating any older shape) and silently drops anything unknown — so a config
 * saved before badges became a catalogue (free-form `{label,icon,kind}` chips)
 * or one hand-edited on the admin side can never render a broken badge.
 */
export function normalizeStorefrontBadges(value: unknown): StorefrontBadgeId[] {
  if (!Array.isArray(value)) return []
  const out: StorefrontBadgeId[] = []
  for (const entry of value) {
    const raw = typeof entry === 'string' ? entry : isRecord(entry) && typeof entry.id === 'string' ? entry.id : null
    const def = storefrontBadge(raw)
    if (def && !out.includes(def.id)) out.push(def.id)
  }
  return out
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
