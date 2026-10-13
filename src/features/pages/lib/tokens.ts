import type { PageDesignTokens } from '../../../lib/types'

/**
 * Default design tokens for a page that has never been customised. Golden
 * Yellow x soft white, matching the platform default so a first-time creator
 * opens a page that already looks branded rather than unstyled.
 */
export const DEFAULT_PAGE_DESIGN: PageDesignTokens = {
  pageBackground: '#faf7f0',
  surface: '#ffffff',
  primary: '#f5b301',
  secondary: '#1a1a1a',
  accent: '#f5b301',
  text: '#161616',
  muted: '#6b7280',
  fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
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

export interface PageDesignPreset {
  id: string
  label: string
  tokens: PageDesignTokens
}

/**
 * Ready-made palettes. Every preset is a complete token set, so applying one
 * is a single deterministic replacement (never a partial merge that could
 * leave a half-themed page).
 */
export const PAGE_DESIGN_PRESETS: PageDesignPreset[] = [
  { id: 'golden', label: 'Golden Yellow', tokens: { ...DEFAULT_PAGE_DESIGN } },
  {
    id: 'midnight',
    label: 'Midnight',
    tokens: {
      ...DEFAULT_PAGE_DESIGN,
      pageBackground: '#0f1115',
      surface: '#171a21',
      primary: '#f5b301',
      accent: '#f5b301',
      text: '#f4f5f7',
      muted: '#9aa3b2',
      border: 'strong',
      cardLayout: 'flat',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    tokens: {
      ...DEFAULT_PAGE_DESIGN,
      pageBackground: '#f2f7fa',
      surface: '#ffffff',
      primary: '#1f7a8c',
      accent: '#1f7a8c',
      secondary: '#0b3c48',
      text: '#122029',
      muted: '#5b7080',
      buttonStyle: 'solid',
      cardLayout: 'outlined',
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    tokens: {
      ...DEFAULT_PAGE_DESIGN,
      pageBackground: '#f4f8f3',
      surface: '#ffffff',
      primary: '#2f7a4f',
      accent: '#2f7a4f',
      secondary: '#173b26',
      text: '#15241b',
      muted: '#5d7267',
      radius: 'md',
    },
  },
  {
    id: 'mono',
    label: 'Mono',
    tokens: {
      ...DEFAULT_PAGE_DESIGN,
      pageBackground: '#f5f5f5',
      surface: '#ffffff',
      primary: '#1a1a1a',
      accent: '#1a1a1a',
      secondary: '#1a1a1a',
      text: '#111111',
      muted: '#6b7280',
      buttonStyle: 'outline',
      radius: 'sm',
    },
  },
]

const RADIUS_REM: Record<PageDesignTokens['radius'], string> = {
  none: '0rem',
  sm: '0.375rem',
  md: '0.5rem',
  lg: '0.75rem',
  full: '9999px',
}

const SPACING_REM: Record<PageDesignTokens['sectionSpacing'], string> = {
  compact: '1.25rem',
  standard: '2rem',
  relaxed: '3rem',
}

const CONTENT_WIDTH_REM: Record<PageDesignTokens['contentWidth'], string> = {
  narrow: '38rem',
  standard: '48rem',
  wide: '64rem',
}

const HEADING_SIZE: Record<PageDesignTokens['headingScale'], string> = {
  sm: '1.5rem',
  md: '1.875rem',
  lg: '2.5rem',
}

const BODY_SIZE: Record<PageDesignTokens['bodyScale'], string> = {
  sm: '0.875rem',
  md: '1rem',
  lg: '1.125rem',
}

export function pageRadius(tokens: PageDesignTokens): string {
  return RADIUS_REM[tokens.radius]
}

/**
 * Maps design tokens to the `--page-*` custom properties the public renderers
 * read. Everything is a fixed token lookup, so no creator-authored string is
 * ever interpolated into CSS.
 */
export function buildPageThemeVars(tokens: PageDesignTokens): Record<string, string> {
  const borderColor =
    tokens.border === 'none'
      ? 'transparent'
      : tokens.border === 'strong'
        ? tokens.text
        : mixWithSurface(tokens.muted, tokens.surface, 0.35)

  return {
    '--page-bg': tokens.pageBackground,
    '--page-surface': tokens.surface,
    '--page-primary': tokens.primary,
    '--page-secondary': tokens.secondary,
    '--page-accent': tokens.accent,
    '--page-text': tokens.text,
    '--page-muted': tokens.muted,
    '--page-font': tokens.fontFamily,
    '--page-heading-weight': tokens.headingWeight,
    '--page-body-weight': tokens.bodyWeight,
    '--page-heading-size': HEADING_SIZE[tokens.headingScale],
    '--page-body-size': BODY_SIZE[tokens.bodyScale],
    '--page-content-width': CONTENT_WIDTH_REM[tokens.contentWidth],
    '--page-section-gap': SPACING_REM[tokens.sectionSpacing],
    '--page-radius': RADIUS_REM[tokens.radius],
    '--page-image-radius': RADIUS_REM[tokens.imageRadius],
    '--page-border-color': borderColor,
    '--page-border-width': tokens.border === 'none' ? '0px' : '1px',
    '--page-btn-bg': tokens.buttonStyle === 'outline' ? 'transparent' : tokens.buttonStyle === 'soft' ? mixWithSurface(tokens.primary, tokens.surface, 0.82) : tokens.primary,
    '--page-btn-text': tokens.buttonStyle === 'outline' ? tokens.primary : tokens.buttonStyle === 'soft' ? tokens.text : contrastingText(tokens.primary, tokens.text),
    '--page-btn-border': tokens.buttonStyle === 'outline' ? tokens.primary : 'transparent',
    '--page-btn-radius': RADIUS_REM[tokens.buttonRadius],
    '--page-btn-align': tokens.buttonAlign,
    '--page-card-layout': tokens.cardLayout,
    '--page-section-align': tokens.sectionAlign,
    '--page-image-fit': tokens.imageLayout,
  }
}

// ---------------------------------------------------------------------------
// Color helpers (used for token derivation + contrast checks; pure math only)
// ---------------------------------------------------------------------------

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim())
  if (!m) return null
  const int = parseInt(m[1], 16)
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255]
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
}

/** Linear blend of `overlay` toward `base`; amount 0 = base, 1 = overlay. */
export function mixWithSurface(base: string, overlay: string, amount: number): string {
  const a = parseHex(base)
  const b = parseHex(overlay)
  if (!a || !b) return overlay
  const t = Math.max(0, Math.min(1, amount))
  return toHex([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ])
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex)
  if (!rgb) return 1
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const light = Math.max(la, lb)
  const dark = Math.min(la, lb)
  return (light + 0.05) / (dark + 0.05)
}

/** Returns whichever of `light`/`dark` reads better on `background`. */
export function contrastingText(background: string, fallback: string): string {
  const white = contrastRatio(background, '#ffffff')
  const black = contrastRatio(background, '#111111')
  if (white >= black) return '#ffffff'
  return contrastRatio(background, fallback) >= 4.5 ? fallback : '#111111'
}

export function isReadable(foreground: string, background: string, minimum = 4.5): boolean {
  return contrastRatio(foreground, background) >= minimum
}

export interface ContrastWarning {
  pair: string
  ratio: number
}

/** Non-blocking contrast audit used by the designer to nudge, never to block. */
export function contrastWarnings(tokens: PageDesignTokens): ContrastWarning[] {
  const checks: Array<[string, string, string]> = [
    ['Body text on page', tokens.text, tokens.pageBackground],
    ['Body text on card', tokens.text, tokens.surface],
    ['Muted text on page', tokens.muted, tokens.pageBackground],
    ['Button label', contrastingText(tokens.primary, tokens.text), tokens.primary],
  ]
  const warnings: ContrastWarning[] = []
  for (const [pair, fg, bg] of checks) {
    const ratio = contrastRatio(fg, bg)
    if (ratio < 4.5) warnings.push({ pair, ratio: Math.round(ratio * 100) / 100 })
  }
  return warnings
}
