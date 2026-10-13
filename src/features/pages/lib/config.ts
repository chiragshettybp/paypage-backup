import { PAGE_LIMITS } from '../../../lib/constants'
import type {
  PageAnimationSetting,
  PageCustomizationConfig,
  PageDesignTokens,
  PageEntityType,
  PageSection,
  PageSectionSettings,
  PageSectionType,
} from '../../../lib/types'
import {
  defaultPageSections,
  defaultSectionOrder,
  defaultSectionSettings,
  makeSection,
  PAGE_SECTION_META,
  newSectionId,
} from './sections'
import {
  DEFAULT_PAGE_ANIMATION,
  isPageAnimationIntensity,
  isPageAnimationPreset,
} from './animationPresets'
import { DEFAULT_PAGE_DESIGN } from './tokens'

/** Bump when the stored shape changes so `migratePageConfig` can upgrade it. */
export const PAGE_SCHEMA_VERSION = 1

const HEX_RE = /^#[0-9a-fA-F]{6}$/

const ENUMS = {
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
  align: ['left', 'center', 'right'],
  height: ['compact', 'standard', 'tall'],
} as const

/** Enum-valued design keys (colour + font keys are validated separately). */
type DesignEnumKey =
  | 'headingWeight'
  | 'bodyWeight'
  | 'headingScale'
  | 'bodyScale'
  | 'contentWidth'
  | 'sectionSpacing'
  | 'radius'
  | 'border'
  | 'buttonStyle'
  | 'buttonSize'
  | 'buttonRadius'
  | 'imageRadius'
  | 'imageLayout'
  | 'cardLayout'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function pickEnum<K extends DesignEnumKey>(
  value: unknown,
  key: K,
  fallback: PageDesignTokens[K],
): PageDesignTokens[K] {
  const allowed = ENUMS[key] as readonly string[]
  return (typeof value === 'string' && allowed.includes(value) ? value : fallback) as PageDesignTokens[K]
}

function clampString(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\r\n/g, '\n').trim().slice(0, max)
}

function nullableString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.trim().slice(0, max)
  return cleaned || null
}

function httpUrlOrNull(value: unknown, max: number): string | null {
  const cleaned = nullableString(value, max)
  if (!cleaned) return null
  return /^https?:\/\//i.test(cleaned) ? cleaned : null
}

function hexOr(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const cleaned = value.trim().slice(0, 7)
  return HEX_RE.test(cleaned) ? cleaned : fallback
}

/**
 * True when a cover URL points into THIS owner's page-assets folder. Mirrors
 * the server check in `save-page-customization`; a config can never reference
 * another creator's asset (or an arbitrary external URL).
 */
export function isOwnPageAsset(url: string, ownerId: string): boolean {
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

export function normalizePageDesign(input: unknown): PageDesignTokens {
  const source = isRecord(input) ? input : {}
  const base = DEFAULT_PAGE_DESIGN
  const align = (v: unknown, fb: 'left' | 'center' | 'right') =>
    typeof v === 'string' && (ENUMS.align as readonly string[]).includes(v)
      ? (v as 'left' | 'center' | 'right')
      : fb
  return {
    pageBackground: hexOr(source.pageBackground, base.pageBackground),
    surface: hexOr(source.surface, base.surface),
    primary: hexOr(source.primary, base.primary),
    secondary: hexOr(source.secondary, base.secondary),
    accent: hexOr(source.accent, base.accent),
    text: hexOr(source.text, base.text),
    muted: hexOr(source.muted, base.muted),
    fontFamily:
      typeof source.fontFamily === 'string' && source.fontFamily.trim()
        ? source.fontFamily.trim().slice(0, 80)
        : base.fontFamily,
    headingWeight: pickEnum(source.headingWeight, 'headingWeight', base.headingWeight),
    bodyWeight: pickEnum(source.bodyWeight, 'bodyWeight', base.bodyWeight),
    headingScale: pickEnum(source.headingScale, 'headingScale', base.headingScale),
    bodyScale: pickEnum(source.bodyScale, 'bodyScale', base.bodyScale),
    contentWidth: pickEnum(source.contentWidth, 'contentWidth', base.contentWidth),
    sectionSpacing: pickEnum(source.sectionSpacing, 'sectionSpacing', base.sectionSpacing),
    radius: pickEnum(source.radius, 'radius', base.radius),
    border: pickEnum(source.border, 'border', base.border),
    buttonStyle: pickEnum(source.buttonStyle, 'buttonStyle', base.buttonStyle),
    buttonSize: pickEnum(source.buttonSize, 'buttonSize', base.buttonSize),
    buttonRadius: pickEnum(source.buttonRadius, 'buttonRadius', base.buttonRadius),
    buttonAlign: align(source.buttonAlign, base.buttonAlign),
    imageRadius: pickEnum(source.imageRadius, 'imageRadius', base.imageRadius),
    imageLayout: pickEnum(source.imageLayout, 'imageLayout', base.imageLayout),
    sectionAlign: align(source.sectionAlign, base.sectionAlign) as 'left' | 'center',
    cardLayout: pickEnum(source.cardLayout, 'cardLayout', base.cardLayout),
  }
}

/** Normalizes an animation choice, silently falling back on anything unknown. */
export function normalizeAnimation(input: unknown): PageAnimationSetting {
  const source = isRecord(input) ? input : {}
  return {
    preset: isPageAnimationPreset(source.preset) ? source.preset : DEFAULT_PAGE_ANIMATION.preset,
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_PAGE_ANIMATION.enabled,
    intensity: isPageAnimationIntensity(source.intensity)
      ? source.intensity
      : DEFAULT_PAGE_ANIMATION.intensity,
  }
}

const LIST_TYPES: PageSectionType[] = ['whats_included', 'what_you_learn', 'audience', 'agenda', 'faq']

function normalizeSettings(type: PageSectionType, input: unknown): PageSectionSettings {
  const source = isRecord(input) ? input : {}
  const out: PageSectionSettings = {}

  if (type === 'cover') {
    out.height =
      typeof source.height === 'string' && (ENUMS.height as readonly string[]).includes(source.height)
        ? (source.height as 'compact' | 'standard' | 'tall')
        : 'standard'
    out.showTitle = typeof source.showTitle === 'boolean' ? source.showTitle : true
    return out
  }

  if (type === 'description') {
    out.align =
      typeof source.align === 'string' && (ENUMS.align as readonly string[]).includes(source.align)
        ? (source.align as 'left' | 'center' | 'right')
        : 'left'
    return out
  }

  if (LIST_TYPES.includes(type)) {
    out.heading = clampString(source.heading, PAGE_LIMITS.heading)
    const items: string[] = []
    if (Array.isArray(source.items)) {
      for (const raw of source.items) {
        const item = clampString(raw, PAGE_LIMITS.listItem)
        if (item) items.push(item)
        if (items.length >= PAGE_LIMITS.maxListItems) break
      }
    }
    out.items = items
    return out
  }

  if (type === 'custom_text') {
    out.content = clampString(source.content, PAGE_LIMITS.content)
    out.align =
      typeof source.align === 'string' && (ENUMS.align as readonly string[]).includes(source.align)
        ? (source.align as 'left' | 'center' | 'right')
        : 'left'
    return out
  }

  if (type === 'custom_card') {
    out.title = clampString(source.title, PAGE_LIMITS.cardTitle)
    out.description = clampString(source.description, PAGE_LIMITS.cardDescription)
    out.linkLabel = nullableString(source.linkLabel, PAGE_LIMITS.linkLabel)
    out.linkUrl = httpUrlOrNull(source.linkUrl, PAGE_LIMITS.linkUrl)
    return out
  }

  if (type === 'delivery_format') {
    out.label = clampString(source.label, PAGE_LIMITS.sectionLabel)
    out.note = clampString(source.note, PAGE_LIMITS.ctaNote)
    return out
  }

  if (type === 'schedule') {
    out.heading = clampString(source.heading, PAGE_LIMITS.heading)
    out.note = clampString(source.note, PAGE_LIMITS.ctaNote)
    return out
  }

  if (type === 'creator' || type === 'related') {
    out.heading = clampString(source.heading, PAGE_LIMITS.heading)
    return out
  }

  if (type === 'support') {
    out.heading = clampString(source.heading, PAGE_LIMITS.heading)
    out.content = clampString(source.content, PAGE_LIMITS.content)
    out.linkLabel = nullableString(source.linkLabel, PAGE_LIMITS.linkLabel)
    out.linkUrl = httpUrlOrNull(source.linkUrl, PAGE_LIMITS.linkUrl)
    return out
  }

  if (type === 'cta') {
    out.label = clampString(source.label, PAGE_LIMITS.ctaLabel)
    out.note = clampString(source.note, PAGE_LIMITS.ctaNote)
    return out
  }

  return out
}

function isKnownType(value: unknown, entityType: PageEntityType): value is PageSectionType {
  if (typeof value !== 'string' || !(value in PAGE_SECTION_META)) return false
  return PAGE_SECTION_META[value as PageSectionType].entityTypes.includes(entityType)
}

interface NormalizeSectionsResult {
  sections: PageSection[]
  errors: string[]
}

function normalizeSections(input: unknown, entityType: PageEntityType): NormalizeSectionsResult {
  const errors: string[] = []
  if (!Array.isArray(input)) {
    if (input !== undefined && input !== null) errors.push('sections must be an array')
    return { sections: [], errors }
  }

  const seenIds = new Set<string>()
  const nonDuplicableSeen = new Set<PageSectionType>()
  const sections: PageSection[] = []

  for (const raw of input) {
    if (sections.length >= PAGE_LIMITS.maxSections) {
      errors.push(`sections cannot exceed ${PAGE_LIMITS.maxSections}`)
      break
    }
    if (!isRecord(raw)) {
      errors.push('each section must be an object')
      continue
    }
    if (!isKnownType(raw.type, entityType)) {
      errors.push(`unknown section type "${String(raw.type)}"`)
      continue
    }
    const type = raw.type
    if (!PAGE_SECTION_META[type].duplicable && nonDuplicableSeen.has(type)) {
      errors.push(`section "${type}" may only appear once`)
      continue
    }
    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : newSectionId(type)
    if (seenIds.has(id)) id = newSectionId(type)
    seenIds.add(id)
    nonDuplicableSeen.add(type)
    sections.push({
      id,
      type,
      visible: typeof raw.visible === 'boolean' ? raw.visible : true,
      settings: normalizeSettings(type, raw.settings),
    })
  }

  return { sections, errors }
}

/**
 * Ensures every required section for the entity is present, inserting a
 * default instance at its canonical position when a save omitted it.
 */
function ensureRequired(sections: PageSection[], entityType: PageEntityType): PageSection[] {
  const present = new Set(sections.map((s) => s.type))
  const order = defaultSectionOrder(entityType)
  const result = [...sections]
  for (const type of order) {
    if (!PAGE_SECTION_META[type].required || present.has(type)) continue
    const insertAt = result.findIndex((s) => order.indexOf(s.type) > order.indexOf(type))
    const index = insertAt === -1 ? result.length : insertAt
    result.splice(index, 0, makeSection(type))
    present.add(type)
  }
  return result
}

/** The default, valid config for an entity that has never been customised. */
export function defaultPageConfig(entityType: PageEntityType): PageCustomizationConfig {
  return {
    schemaVersion: PAGE_SCHEMA_VERSION,
    design: { ...DEFAULT_PAGE_DESIGN },
    sections: defaultPageSections(entityType),
    animation: { ...DEFAULT_PAGE_ANIMATION },
    cover: { url: null },
  }
}

export interface ValidateOptions {
  /** When provided, a cover URL must belong to this owner's page-assets folder. */
  ownerId?: string
}

export type ValidateResult =
  | { ok: true; config: PageCustomizationConfig }
  | { ok: false; errors: string[] }

/**
 * Lenient resolver used by the renderer on already-stored configs: it never
 * fails, always returns a complete config, and silently drops anything it
 * cannot understand (so an old or partly-invalid snapshot still renders).
 */
export function resolvePageConfig(
  raw: unknown,
  entityType: PageEntityType,
  options: ValidateOptions = {},
): PageCustomizationConfig {
  const source = isRecord(raw) ? raw : {}
  const { sections } = normalizeSections(source.sections, entityType)
  const usable = sections.length > 0 ? sections : defaultPageSections(entityType)
  const coverUrl = typeof source.cover === 'object' && source.cover !== null && isRecord(source.cover)
    ? source.cover.url
    : null
  const cover =
    typeof coverUrl === 'string' && (!options.ownerId || isOwnPageAsset(coverUrl, options.ownerId))
      ? coverUrl
      : null

  return {
    schemaVersion: PAGE_SCHEMA_VERSION,
    design: normalizePageDesign(source.design),
    sections: ensureRequired(usable, entityType),
    animation: normalizeAnimation(source.animation),
    cover: { url: cover },
  }
}

/**
 * Strict validation for a save. Unlike `resolvePageConfig` it reports errors,
 * so the editor and the edge function can refuse an invalid payload rather
 * than persisting a silently-repaired one.
 */
export function validatePageConfig(
  raw: unknown,
  entityType: PageEntityType,
  options: ValidateOptions = {},
): ValidateResult {
  if (!isRecord(raw)) return { ok: false, errors: ['config must be an object'] }

  const errors: string[] = []
  const design = normalizePageDesign(raw.design)

  const normalized = normalizeSections(raw.sections, entityType)
  errors.push(...normalized.errors)
  if (normalized.sections.length === 0) errors.push('at least one section is required')

  let coverUrl: string | null = null
  const coverSource = isRecord(raw.cover) ? raw.cover : {}
  if (coverSource.url !== undefined && coverSource.url !== null) {
    if (typeof coverSource.url !== 'string') {
      errors.push('cover.url must be a string or null')
    } else if (options.ownerId && !isOwnPageAsset(coverSource.url.trim(), options.ownerId)) {
      errors.push('cover.url must be an image uploaded to your page')
    } else {
      coverUrl = coverSource.url.trim()
    }
  }

  // The animation is a closed preset id — never arbitrary CSS. An unknown id is
  // a hard error so a bad client can never persist an unrenderable choice.
  if (raw.animation !== undefined && raw.animation !== null && !isRecord(raw.animation)) {
    errors.push('animation must be an object')
  } else if (isRecord(raw.animation)) {
    if (raw.animation.preset !== undefined && !isPageAnimationPreset(raw.animation.preset)) {
      errors.push('animation.preset is not a known preset')
    }
    if (raw.animation.enabled !== undefined && typeof raw.animation.enabled !== 'boolean') {
      errors.push('animation.enabled must be a boolean')
    }
    if (raw.animation.intensity !== undefined && !isPageAnimationIntensity(raw.animation.intensity)) {
      errors.push('animation.intensity is not valid')
    }
  }

  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    config: {
      schemaVersion: PAGE_SCHEMA_VERSION,
      design,
      sections: ensureRequired(normalized.sections, entityType),
      animation: normalizeAnimation(raw.animation),
      cover: { url: coverUrl },
    },
  }
}

/**
 * Upgrades a stored config of an older schema to the current one. v1 is the
 * baseline; future versions add branches here rather than mutating old rows.
 */
export function migratePageConfig(raw: unknown, entityType: PageEntityType): PageCustomizationConfig {
  const source = isRecord(raw) ? raw : {}
  const version = typeof source.schemaVersion === 'number' ? source.schemaVersion : 1
  if (version >= PAGE_SCHEMA_VERSION) return resolvePageConfig(source, entityType)
  return resolvePageConfig(source, entityType)
}

export { defaultSectionSettings }
