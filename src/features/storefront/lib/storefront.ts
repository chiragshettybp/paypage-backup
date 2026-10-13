import type {
  SessionSlot,
  StorefrontComponent,
  StorefrontConfig,
  StorefrontTheme,
} from '../../../lib/types'
import { normalizeStorefrontBadges } from '../../../lib/badges'

/**
 * The platform default look: Golden Yellow × Soft White.
 * Every creator who has not customised their storefront (a brand-new account,
 * or one that never opened the builder) resolves to this theme, so the public
 * page is branded the same way out of the box.
 */
export const DEFAULT_STOREFRONT_THEME: StorefrontTheme = {
  headerBackground: '#f5b301',
  headerText: '#1a1a1a',
  pageBackground: '#faf7f0',
  primaryText: '#161616',
  secondaryText: '#6b7280',
  accent: '#f5b301',
  buttonBackground: '#f5b301',
  buttonText: '#1a1a1a',
  cardBackground: '#ffffff',
  cardBorder: '#f0e6cc',
  badgeBackground: '#f5b301',
  badgeText: '#1a1a1a',
  tabActiveBackground: '#f5b301',
  tabActiveText: '#1a1a1a',
  tabInactiveBackground: '#f1ece1',
  tabInactiveText: '#161616',
  fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
  radius: 'xl',
  shadow: 'sm',
  contentType: 'products',
}

export const DEFAULT_STOREFRONT_CONFIG: StorefrontConfig = {
  heroTitle: '',
  tagline: '',
  accentColor: DEFAULT_STOREFRONT_THEME.accent,
  backgroundUrl: null,
  bannerText: '',
  showProducts: true,
  showSessions: true,
  showTestimonials: true,
  components: [],
  theme: DEFAULT_STOREFRONT_THEME,
}

export function defaultComponents(): StorefrontComponent[] {
  return [
    { kind: 'profile', visible: true },
    { kind: 'stats', visible: true },
    { kind: 'badges', visible: true, badges: [] },
    { kind: 'testimonials', visible: true, showArrows: true, showAll: true },
    { kind: 'categories', visible: true },
    { kind: 'products', visible: true },
    { kind: 'sessions', visible: true },
    { kind: 'custom_card', visible: false, card: { title: '', description: '', icon: 'sparkle', linkUrl: null, linkLabel: null } },
    { kind: 'text', visible: false, text: { content: '', align: 'left' } },
    { kind: 'button', visible: false, button: { label: '', url: '' } },
    { kind: 'testimonial_cta', visible: false, cta: { content: '', align: 'center' } },
    { kind: 'faq', visible: true },
    { kind: 'footer', visible: true },
  ]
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
  const base: StorefrontConfig = { ...DEFAULT_STOREFRONT_CONFIG, ...(config ?? {}) }
  const theme: StorefrontTheme = { ...DEFAULT_STOREFRONT_THEME, ...(base.theme ?? {}) }
  const hasComponents = Array.isArray(config?.components) && config.components.length > 0
  const components: StorefrontComponent[] = hasComponents
    ? base.components
    : defaultComponents().map((component) => {
        if (component.kind === 'products' && base.showProducts === false) return { ...component, visible: false }
        if (component.kind === 'sessions' && base.showSessions === false) return { ...component, visible: false }
        if (component.kind === 'testimonials' && base.showTestimonials === false)
          return { ...component, visible: false }
        return component
      })
  // Badges are a fixed catalogue; coerce whatever was stored (ids, legacy
  // free-form chips, or junk) into valid ids so no consumer ever renders a
  // broken badge.
  const normalized = components.map((component) => {
    if (component.kind === 'badges') {
      return { ...component, badges: normalizeStorefrontBadges(component.badges) }
    }
    if (component.kind === 'testimonials') {
      // Older configs predate the carousel-control toggles: absent means on.
      return {
        ...component,
        showArrows: component.showArrows !== false,
        showAll: component.showAll !== false,
      }
    }
    return component
  })
  return { ...base, theme, components: normalized, accentColor: base.accentColor || theme.accent }
}

/**
 * Deep string normalization used for the builder's draft-vs-saved comparison.
 * The save-storefront edge function trims/slices every string on the way in, so
 * comparing raw drafts against the normalized saved config would report false
 * "unsaved changes". `deepTrim` makes both sides comparable like-for-like.
 */
export function deepTrim(value: unknown): unknown {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) return value.map(deepTrim)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) out[key] = deepTrim(entry)
    return out
  }
  return value
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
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

/**
 * Renders an average rating with a single decimal, trimming a trailing ".0". */
export function formatRating(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return ''
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

const PRODUCT_GRADIENTS: ReadonlyArray<readonly [string, string]> = [
  ['#3f9d6e', '#165b3a'],
  ['#34a3a3', '#0f4c5c'],
  ['#ec9f3b', '#9a5b10'],
  ['#6fa34f', '#2f5b16'],
  ['#d0883f', '#7a3d0f'],
  ['#4f8f9d', '#163f4c'],
]

/** Deterministic brand gradient for a digital product cover (reference-style). */
export function productGradient(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  const [from, to] = PRODUCT_GRADIENTS[hash % PRODUCT_GRADIENTS.length]
  return `linear-gradient(135deg, ${from} 0%, ${to} 100%)`
}
