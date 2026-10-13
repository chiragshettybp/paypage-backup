import type { StorefrontConfig } from '../../../../lib/types'
import { isStorefrontBadgeId } from '../../../../lib/badges'

/**
 * Client mirror of `_admin_validate_theme_config` (supabase/migrations
 * 20260923000000_admin_themes.sql), which itself mirrors the save-storefront
 * edge function's rules. Used by the Theme workspace's Validate action so the
 * admin sees the same errors the server would reject — never silently
 * normalized like save-storefront, because a theme must be a *valid* config.
 *
 * Contract: returns `{ ok: true }` or `{ ok: false, errors: string[] }`.
 * String length limits (STOREFRONT_LIMITS) are truncated server-side, so they
 * are NOT errors here — only type/kind/enum/hex violations are.
 */

const HEX_RE = /^#[0-9a-fA-F]{6}$/

const COLOR_THEME_KEYS = [
  'headerBackground',
  'headerText',
  'pageBackground',
  'primaryText',
  'secondaryText',
  'accent',
  'buttonBackground',
  'buttonText',
  'cardBackground',
  'cardBorder',
  'badgeBackground',
  'badgeText',
  'tabActiveBackground',
  'tabActiveText',
  'tabInactiveBackground',
  'tabInactiveText',
] as const

const COMPONENT_KINDS = [
  'profile',
  'stats',
  'badges',
  'testimonials',
  'categories',
  'products',
  'sessions',
  'custom_card',
  'text',
  'button',
  'testimonial_cta',
  'faq',
  'footer',
] as const

const BACKGROUND_URL_RE =
  /^https:\/\/[^/]+\/storage\/v1\/object\/public\/storefront-images\/[^@]{1,2000}$/

export type ThemeConfigValidation = { ok: true } | { ok: false; errors: string[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateThemeConfig(config: unknown): ThemeConfigValidation {
  const errors: string[] = []

  if (!isRecord(config)) {
    return { ok: false, errors: ['theme_config must be a JSON object'] }
  }

  for (const [key, max] of [
    ['heroTitle', 60],
    ['tagline', 140],
    ['bannerText', 120],
  ] as const) {
    if (key in config && config[key] !== undefined && typeof config[key] !== 'string') {
      errors.push(`${key} must be a string`)
    }
    void max
  }

  if ('accentColor' in config && config.accentColor !== undefined && typeof config.accentColor === 'string' && !HEX_RE.test(config.accentColor)) {
    errors.push('accentColor must be a hex color like #f5a623')
  } else if ('accentColor' in config && config.accentColor !== undefined && typeof config.accentColor !== 'string') {
    errors.push('accentColor must be a hex color like #f5a623')
  }

  const backgroundUrl = 'backgroundUrl' in config ? config.backgroundUrl : null
  if (backgroundUrl !== null && backgroundUrl !== undefined) {
    if (typeof backgroundUrl !== 'string') {
      errors.push('backgroundUrl must be null or a string')
    } else if (!BACKGROUND_URL_RE.test(backgroundUrl)) {
      errors.push('backgroundUrl must be an https storefront-images object URL')
    }
  }

  for (const key of ['showProducts', 'showSessions', 'showTestimonials'] as const) {
    if (key in config && config[key] !== undefined && typeof config[key] !== 'boolean') {
      errors.push(`${key} must be a boolean`)
    }
  }

  const theme = config.theme
  if (!isRecord(theme)) {
    errors.push('theme must be an object')
    return { ok: false, errors }
  }

  for (const key of COLOR_THEME_KEYS) {
    if (!(key in theme) || typeof theme[key] !== 'string' || !HEX_RE.test(theme[key] as string)) {
      errors.push(`theme.${key} must be a hex color like #f5a623`)
    }
  }

  if (typeof theme.fontFamily !== 'string' || theme.fontFamily.trim() === '') {
    errors.push('theme.fontFamily must be a non-empty string')
  }

  const contentType = theme.contentType
  if (contentType !== undefined && contentType !== null && contentType !== 'products' && contentType !== 'grid') {
    errors.push('theme.contentType must be products or grid')
  }

  const components = 'components' in config ? config.components : undefined
  if (components !== undefined && components !== null && !Array.isArray(components)) {
    errors.push('components must be an array')
    return { ok: false, errors }
  }

  if (Array.isArray(components)) {
    for (const entry of components) {
      if (!isRecord(entry)) {
        errors.push('components entries must be objects')
        continue
      }
      const kind = entry.kind
      if (typeof kind !== 'string' || !(COMPONENT_KINDS as readonly string[]).includes(kind)) {
        errors.push(`unknown component kind '${String(kind)}'`)
        continue
      }
      if ('visible' in entry && entry.visible !== undefined && typeof entry.visible !== 'boolean') {
        errors.push(`component.${kind}.visible must be a boolean`)
      }
      validateComponentFields(kind, entry, errors)
    }
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}

function validateComponentFields(
  kind: string,
  entry: Record<string, unknown>,
  errors: string[],
): void {
  switch (kind) {
    case 'custom_card': {
      const card = entry.card
      if (card === undefined || card === null) break
      if (!isRecord(card)) break
      if ('title' in card && card.title !== undefined && typeof card.title !== 'string') errors.push('custom_card.title must be a string')
      if ('description' in card && card.description !== undefined && typeof card.description !== 'string') errors.push('custom_card.description must be a string')
      if ('icon' in card && card.icon !== undefined && typeof card.icon !== 'string') errors.push('custom_card.icon must be a string')
      if ('linkUrl' in card && card.linkUrl !== undefined && card.linkUrl !== null && typeof card.linkUrl !== 'string') errors.push('custom_card.linkUrl must be a string or null')
      if ('linkLabel' in card && card.linkLabel !== undefined && card.linkLabel !== null && typeof card.linkLabel !== 'string') errors.push('custom_card.linkLabel must be a string or null')
      break
    }
    case 'text': {
      const text = entry.text
      if (text === undefined || text === null) break
      if (!isRecord(text)) break
      if ('content' in text && text.content !== undefined && typeof text.content !== 'string') errors.push('text.content must be a string')
      if ('align' in text && text.align !== undefined && !['left', 'center', 'right'].includes(text.align as string)) errors.push('text.align must be left, center or right')
      break
    }
    case 'button': {
      const button = entry.button
      if (button === undefined || button === null) break
      if (!isRecord(button)) break
      if ('label' in button && button.label !== undefined && typeof button.label !== 'string') errors.push('button.label must be a string')
      if ('url' in button && button.url !== undefined && typeof button.url !== 'string') errors.push('button.url must be a string')
      break
    }
    case 'testimonial_cta': {
      const cta = entry.cta
      if (cta === undefined || cta === null) break
      if (!isRecord(cta)) break
      if ('content' in cta && cta.content !== undefined && typeof cta.content !== 'string') errors.push('testimonial_cta.content must be a string')
      if ('align' in cta && cta.align !== undefined && !['left', 'center', 'right'].includes(cta.align as string)) errors.push('testimonial_cta.align must be left, center or right')
      break
    }
    case 'badges': {
      const badges = entry.badges
      if (badges === undefined || badges === null) break
      if (!Array.isArray(badges)) {
        errors.push('badges must be an array')
        break
      }
      for (const badge of badges) {
        // Badges are fixed-catalogue ids. Legacy free-form chip objects (from
        // before badges became a catalogue) are tolerated: the server keeps them
        // and the runtime resolves them to none. Anything else is rejected.
        if (typeof badge === 'string') {
          if (!isStorefrontBadgeId(badge)) errors.push(`unknown badge id '${badge}'`)
          continue
        }
        if (isRecord(badge)) continue
        errors.push('badge entries must be a badge id')
      }
      break
    }
    case 'testimonials': {
      if ('showArrows' in entry && entry.showArrows !== undefined && typeof entry.showArrows !== 'boolean') {
        errors.push('testimonials.showArrows must be a boolean')
      }
      if ('showAll' in entry && entry.showAll !== undefined && typeof entry.showAll !== 'boolean') {
        errors.push('testimonials.showAll must be a boolean')
      }
      break
    }
    default:
      break
  }
}

/** Convenience: validate a typed config draft (the workspace always holds one). */
export function validateStorefrontThemeConfig(config: StorefrontConfig): ThemeConfigValidation {
  return validateThemeConfig(config)
}