// Page Customizer — server-side config validation (authoritative).
//
// Mirrors src/features/pages/lib/config.ts. This is the copy that actually
// protects the database: any value that reaches `page_customizations` has been
// through here. Kept intentionally self-contained (no imports) so it can run
// in the Deno edge runtime without a build step.

export const PAGE_SCHEMA_VERSION = 1

const HEX_RE = /^#[0-9a-fA-F]{6}$/

const LIMITS = {
  maxSections: 40,
  maxListItems: 20,
  content: 1400,
  heading: 80,
  listItem: 200,
  cardTitle: 80,
  cardDescription: 320,
  linkLabel: 60,
  linkUrl: 300,
  ctaLabel: 40,
  ctaNote: 160,
  sectionLabel: 60,
  fontFamily: 80,
} as const

const PRODUCT_TYPES = [
  'cover',
  'title',
  'price',
  'description',
  'whats_included',
  'what_you_learn',
  'audience',
  'creator',
  'faq',
  'support',
  'related',
  'cta',
  'custom_text',
  'custom_card',
] as const

const SESSION_TYPES = [
  'cover',
  'title',
  'price',
  'description',
  'agenda',
  'schedule',
  'delivery_format',
  'audience',
  'creator',
  'faq',
  'support',
  'related',
  'cta',
  'custom_text',
  'custom_card',
] as const

const PRODUCT_ORDER = [
  'cover',
  'title',
  'price',
  'description',
  'whats_included',
  'what_you_learn',
  'audience',
  'creator',
  'faq',
  'related',
  'cta',
] as const

const SESSION_ORDER = [
  'cover',
  'title',
  'price',
  'description',
  'agenda',
  'schedule',
  'delivery_format',
  'audience',
  'creator',
  'faq',
  'related',
  'cta',
] as const

const REQUIRED = new Set(['title', 'description', 'cta'])

const DUPLICABLE = new Set([
  'whats_included',
  'what_you_learn',
  'audience',
  'agenda',
  'support',
  'custom_text',
  'custom_card',
])

const DESIGN_ENUMS: Record<string, readonly string[]> = {
  headingWeight: ['600', '700', '800'],
  bodyWeight: ['400', '500'],
  headingScale: ['sm', 'md', 'lg'],
  bodyScale: ['sm', 'md', 'lg'],
  contentWidth: ['narrow', 'standard', 'wide'],
  sectionSpacing: ['compact', 'standard', 'relaxed'],
  radius: ['none', 'sm', 'md', 'lg', 'full'],
  border: ['none', 'subtle', 'strong'],
  buttonStyle: ['solid', 'outline', 'soft'],
  buttonSize: ['sm', 'md', 'lg'],
  buttonRadius: ['sm', 'md', 'lg', 'full'],
  buttonAlign: ['left', 'center', 'right'],
  imageRadius: ['none', 'sm', 'md', 'lg', 'full'],
  imageLayout: ['cover', 'contain'],
  sectionAlign: ['left', 'center'],
  cardLayout: ['elevated', 'outlined', 'flat'],
}

const DESIGN_COLOR_DEFAULTS: Record<string, string> = {
  pageBackground: '#faf7f0',
  surface: '#ffffff',
  primary: '#f5b301',
  secondary: '#1a1a1a',
  accent: '#f5b301',
  text: '#161616',
  muted: '#6b7280',
}

const DESIGN_ENUM_DEFAULTS: Record<string, string> = {
  headingWeight: '700',
  bodyWeight: '400',
  headingScale: 'md',
  bodyScale: 'md',
  contentWidth: 'standard',
  sectionSpacing: 'standard',
  radius: 'lg',
  border: 'subtle',
  buttonStyle: 'solid',
  buttonSize: 'md',
  buttonRadius: 'md',
  buttonAlign: 'left',
  imageRadius: 'lg',
  imageLayout: 'cover',
  sectionAlign: 'left',
  cardLayout: 'outlined',
}

// Animated hero background (decorative). Closed preset list — a stored config
// can only ever name one of these, never arbitrary CSS/HTML/JS.
const ANIMATION_PRESETS = [
  'bars',
  'diagonal-grid-wipe',
  'radial-halftone',
  'concentric-dot-waves',
  'diagonal-crosshatch',
  'moving-circles',
  'rotating-checker',
  'radial-checker-reveal',
  'diagonal-stripe-flow',
  'radial-sunburst',
  'diamond-grid',
] as const

const ANIMATION_INTENSITIES = ['subtle', 'standard', 'bold'] as const

const DEFAULT_ANIMATION = { preset: 'bars', enabled: true, intensity: 'standard' } as const

export const DEFAULT_FONT = 'Inter, ui-sans-serif, system-ui, sans-serif'

export type EntityType = 'product' | 'session'

export interface StoredSection {
  id: string
  type: string
  visible: boolean
  settings: Record<string, unknown>
}

export interface StoredAnimation {
  preset: string
  enabled: boolean
  intensity: string
}

export interface StoredConfig {
  schemaVersion: number
  design: Record<string, unknown>
  sections: StoredSection[]
  animation: StoredAnimation
  cover: { url: string | null }
}

export type ValidateResult =
  | { ok: true; config: StoredConfig }
  | { ok: false; errors: string[] }

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function clampString(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  return v.replace(/\r\n/g, '\n').trim().slice(0, max)
}

function nullableString(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const cleaned = v.trim().slice(0, max)
  return cleaned || null
}

function httpUrlOrNull(v: unknown, max: number): string | null {
  const cleaned = nullableString(v, max)
  if (!cleaned) return null
  return /^https?:\/\//i.test(cleaned) ? cleaned : null
}

function hexOr(v: unknown, key: string): string {
  if (typeof v === 'string') {
    const cleaned = v.trim().slice(0, 7)
    if (HEX_RE.test(cleaned)) return cleaned
  }
  return DESIGN_COLOR_DEFAULTS[key] ?? '#000000'
}

function normalizeDesign(input: unknown): Record<string, unknown> {
  const source = isRecord(input) ? input : {}
  const design: Record<string, unknown> = {}
  for (const key of Object.keys(DESIGN_COLOR_DEFAULTS)) design[key] = hexOr(source[key], key)
  design.fontFamily =
    typeof source.fontFamily === 'string' && source.fontFamily.trim()
      ? source.fontFamily.trim().slice(0, LIMITS.fontFamily)
      : DEFAULT_FONT
  for (const key of Object.keys(DESIGN_ENUM_DEFAULTS)) {
    const allowed = DESIGN_ENUMS[key]
    design[key] =
      typeof source[key] === 'string' && allowed.includes(source[key] as string)
        ? source[key]
        : DESIGN_ENUM_DEFAULTS[key]
  }
  return design
}

function normalizeAnimation(input: unknown): StoredAnimation {
  const source = isRecord(input) ? input : {}
  return {
    preset:
      typeof source.preset === 'string' && (ANIMATION_PRESETS as readonly string[]).includes(source.preset)
        ? source.preset
        : DEFAULT_ANIMATION.preset,
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_ANIMATION.enabled,
    intensity:
      typeof source.intensity === 'string' &&
      (ANIMATION_INTENSITIES as readonly string[]).includes(source.intensity)
        ? source.intensity
        : DEFAULT_ANIMATION.intensity,
  }
}

function normalizeSettings(type: string, input: unknown): Record<string, unknown> {
  const source = isRecord(input) ? input : {}
  const out: Record<string, unknown> = {}

  if (type === 'cover') {
    out.height = source.height === 'compact' || source.height === 'tall' ? source.height : 'standard'
    out.showTitle = typeof source.showTitle === 'boolean' ? source.showTitle : true
    return out
  }
  if (type === 'description') {
    out.align = source.align === 'center' || source.align === 'right' ? source.align : 'left'
    return out
  }
  if (['whats_included', 'what_you_learn', 'audience', 'agenda', 'faq'].includes(type)) {
    out.heading = clampString(source.heading, LIMITS.heading)
    const items: string[] = []
    if (Array.isArray(source.items)) {
      for (const raw of source.items) {
        const item = clampString(raw, LIMITS.listItem)
        if (item) items.push(item)
        if (items.length >= LIMITS.maxListItems) break
      }
    }
    out.items = items
    return out
  }
  if (type === 'custom_text') {
    out.content = clampString(source.content, LIMITS.content)
    out.align = source.align === 'center' || source.align === 'right' ? source.align : 'left'
    return out
  }
  if (type === 'custom_card') {
    out.title = clampString(source.title, LIMITS.cardTitle)
    out.description = clampString(source.description, LIMITS.cardDescription)
    out.linkLabel = nullableString(source.linkLabel, LIMITS.linkLabel)
    out.linkUrl = httpUrlOrNull(source.linkUrl, LIMITS.linkUrl)
    return out
  }
  if (type === 'delivery_format') {
    out.label = clampString(source.label, LIMITS.sectionLabel)
    out.note = clampString(source.note, LIMITS.ctaNote)
    return out
  }
  if (type === 'schedule') {
    out.heading = clampString(source.heading, LIMITS.heading)
    out.note = clampString(source.note, LIMITS.ctaNote)
    return out
  }
  if (type === 'creator' || type === 'related') {
    out.heading = clampString(source.heading, LIMITS.heading)
    return out
  }
  if (type === 'support') {
    out.heading = clampString(source.heading, LIMITS.heading)
    out.content = clampString(source.content, LIMITS.content)
    out.linkLabel = nullableString(source.linkLabel, LIMITS.linkLabel)
    out.linkUrl = httpUrlOrNull(source.linkUrl, LIMITS.linkUrl)
    return out
  }
  if (type === 'cta') {
    out.label = clampString(source.label, LIMITS.ctaLabel)
    out.note = clampString(source.note, LIMITS.ctaNote)
    return out
  }
  return out
}

function typeAllowed(type: unknown, entityType: EntityType): boolean {
  const allowed = entityType === 'session' ? SESSION_TYPES : PRODUCT_TYPES
  return typeof type === 'string' && (allowed as readonly string[]).includes(type)
}

function defaultSection(type: string): StoredSection {
  return {
    id: `${type}-${crypto.randomUUID()}`,
    type,
    visible: true,
    settings: normalizeSettings(type, {}),
  }
}

function isOwnPageAsset(url: string, ownerId: string): boolean {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      u.pathname.startsWith(`/storage/v1/object/public/page-assets/${ownerId}/`)
    )
  } catch {
    return false
  }
}

export function normalizeAndValidatePageConfig(
  raw: unknown,
  entityType: EntityType,
  ownerId: string,
): ValidateResult {
  if (!isRecord(raw)) return { ok: false, errors: ['config must be an object'] }

  const errors: string[] = []
  const design = normalizeDesign(raw.design)

  const rawSections = raw.sections
  if (!Array.isArray(rawSections)) {
    return { ok: false, errors: ['sections must be an array'] }
  }

  const seenIds = new Set<string>()
  const nonDuplicableSeen = new Set<string>()
  const sections: StoredSection[] = []

  for (const entry of rawSections) {
    if (sections.length >= LIMITS.maxSections) {
      errors.push(`sections cannot exceed ${LIMITS.maxSections}`)
      break
    }
    if (!isRecord(entry)) {
      errors.push('each section must be an object')
      continue
    }
    if (!typeAllowed(entry.type, entityType)) {
      errors.push(`unknown section type "${String(entry.type)}"`)
      continue
    }
    const type = entry.type as string
    if (!DUPLICABLE.has(type) && nonDuplicableSeen.has(type)) {
      errors.push(`section "${type}" may only appear once`)
      continue
    }
    let id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim().slice(0, 80) : `${type}-${crypto.randomUUID()}`
    if (seenIds.has(id)) id = `${type}-${crypto.randomUUID()}`
    seenIds.add(id)
    nonDuplicableSeen.add(type)
    sections.push({
      id,
      type,
      visible: typeof entry.visible === 'boolean' ? entry.visible : true,
      settings: normalizeSettings(type, entry.settings),
    })
  }

  if (sections.length === 0) errors.push('at least one section is required')

  let coverUrl: string | null = null
  const coverSource = isRecord(raw.cover) ? raw.cover : {}
  if (coverSource.url !== undefined && coverSource.url !== null) {
    if (typeof coverSource.url !== 'string') {
      errors.push('cover.url must be a string or null')
    } else if (!isOwnPageAsset(coverSource.url.trim(), ownerId)) {
      errors.push('cover.url must be an image uploaded to your page')
    } else {
      coverUrl = coverSource.url.trim()
    }
  }

  // The animation must name a known preset; anything else is rejected outright
  // so a bad client can never persist an unrenderable (or injectable) choice.
  if (raw.animation !== undefined && raw.animation !== null && !isRecord(raw.animation)) {
    errors.push('animation must be an object')
  } else if (isRecord(raw.animation)) {
    if (
      raw.animation.preset !== undefined &&
      !(typeof raw.animation.preset === 'string' && (ANIMATION_PRESETS as readonly string[]).includes(raw.animation.preset))
    ) {
      errors.push('animation.preset is not a known preset')
    }
    if (raw.animation.enabled !== undefined && typeof raw.animation.enabled !== 'boolean') {
      errors.push('animation.enabled must be a boolean')
    }
    if (
      raw.animation.intensity !== undefined &&
      !(typeof raw.animation.intensity === 'string' && (ANIMATION_INTENSITIES as readonly string[]).includes(raw.animation.intensity))
    ) {
      errors.push('animation.intensity is not valid')
    }
  }

  if (errors.length > 0) return { ok: false, errors }

  // Re-insert any required section a client omitted, at its canonical position.
  const order: readonly string[] = entityType === 'session' ? SESSION_ORDER : PRODUCT_ORDER
  const present = new Set(sections.map((s) => s.type))
  for (const type of order) {
    if (!REQUIRED.has(type) || present.has(type)) continue
    const at = sections.findIndex((s) => order.indexOf(s.type) > order.indexOf(type))
    sections.splice(at === -1 ? sections.length : at, 0, defaultSection(type))
    present.add(type)
  }

  return {
    ok: true,
    config: {
      schemaVersion: PAGE_SCHEMA_VERSION,
      design,
      sections,
      animation: normalizeAnimation(raw.animation),
      cover: { url: coverUrl },
    },
  }
}
