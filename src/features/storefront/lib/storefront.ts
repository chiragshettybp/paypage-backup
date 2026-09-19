import { ACCENT_COLOR_DEFAULT, SOCIAL_PLATFORMS } from '../../../lib/constants'
import type { SessionSlot, StoreJson, StorefrontConfig } from '../../../lib/types'

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  heroTitle: '',
  tagline: '',
  accentColor: ACCENT_COLOR_DEFAULT,
  backgroundUrl: null,
  bannerText: '',
  showProducts: true,
  showSessions: true,
}

const USERNAME_PARAM_RE = /^[a-z][a-z0-9_]{2,19}$/

/**
 * Normalizes the `:username` route segment (accepts an optional leading "@",
 * any casing) into a canonical lowercase username, or null when the segment
 * cannot be a real username. Reserved names are static routes so never reach here.
 */
export function parseUsernameParam(raw: string | undefined | null): string | null {
  if (!raw) return null
  const withoutAt = raw.startsWith('@') ? raw.slice(1) : raw
  const normalized = withoutAt.trim().toLowerCase()
  if (!USERNAME_PARAM_RE.test(normalized)) return null
  if (normalized.endsWith('_') || normalized.includes('__')) return null
  return normalized
}

export function resolveStorefrontConfig(config: StorefrontConfig | null | undefined): StorefrontConfig {
  return { ...DEFAULT_STOREFRONT_CONFIG, ...(config ?? {}) }
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export interface SocialEntry {
  key: (typeof SOCIAL_PLATFORMS)[number]['key']
  label: string
  url: string
}

export function socialEntries(links: StoreJson | null | undefined): SocialEntry[] {
  const entries: SocialEntry[] = []
  for (const platform of SOCIAL_PLATFORMS) {
    const value = links?.[platform.key]
    if (typeof value === 'string' && value.trim()) {
      entries.push({ key: platform.key, label: platform.label, url: value.trim() })
    }
  }
  return entries
}

export interface SlotDayGroup {
  key: string
  label: string
  slots: SessionSlot[]
}

export function groupSlotsByDate(slots: SessionSlot[]): SlotDayGroup[] {
  const buckets = new Map<string, SessionSlot[]>()
  for (const slot of slots) {
    const date = new Date(slot.start_time)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')}`
    const bucket = buckets.get(key) ?? []
    bucket.push(slot)
    buckets.set(key, bucket)
  }
  return Array.from(buckets.entries()).map(([key, items]) => ({
    key,
    label: new Date(items[0].start_time).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }),
    slots: items,
  }))
}
