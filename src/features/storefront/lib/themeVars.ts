import type { CSSProperties } from 'react'
import { readableForeground } from '../../../lib/color'
import type { PageDesignTokens, StorefrontTheme } from '../../../lib/types'

/**
 * Storefront radius -> page radius vocabulary. 'xl' has no page equivalent, so
 * it reads as the closest page step ('lg'). Looked up at runtime (not narrowed
 * by the type) so a persisted value outside the declared union still resolves.
 */
const PAGE_RADIUS: Record<string, PageDesignTokens['radius']> = {
  none: 'none',
  sm: 'sm',
  md: 'md',
  lg: 'lg',
  xl: 'lg',
  full: 'full',
}

/** Button radii have no 'none' step, so a square theme reads as 'sm'. */
const PAGE_BUTTON_RADIUS: Record<string, PageDesignTokens['buttonRadius']> = {
  none: 'sm',
  sm: 'sm',
  md: 'md',
  lg: 'lg',
  xl: 'lg',
  full: 'full',
}

/**
 * Projects a storefront theme onto the `--page-*` design-token vocabulary so a
 * page component (the sticky purchase bar) can be themed from the creator's
 * existing storefront theme without a second, parallel token system.
 *
 * Surfaces, buttons and accent follow the storefront theme, but text is kept
 * neutral (near-black) so the detail page reads as normal black-on-light copy
 * rather than inheriting a coloured theme text (e.g. an all-blue page).
 */
export function pageDesignTokensFromStorefrontTheme(theme: StorefrontTheme): PageDesignTokens {
  const radius = PAGE_RADIUS[theme.radius] ?? 'lg'
  return {
    pageBackground: theme.pageBackground,
    surface: theme.cardBackground,
    primary: theme.buttonBackground,
    secondary: '#1a1a1a',
    accent: theme.accent,
    text: '#161616',
    muted: '#6b7280',
    fontFamily: theme.fontFamily,
    headingWeight: '700',
    bodyWeight: '400',
    headingScale: 'md',
    bodyScale: 'md',
    contentWidth: 'standard',
    sectionSpacing: 'standard',
    radius,
    border: 'subtle',
    buttonStyle: 'solid',
    buttonSize: 'md',
    buttonRadius: PAGE_BUTTON_RADIUS[theme.radius] ?? 'md',
    buttonAlign: 'left',
    imageRadius: radius,
    imageLayout: 'cover',
    sectionAlign: 'left',
    cardLayout: theme.shadow === 'none' ? 'flat' : theme.shadow === 'lg' ? 'elevated' : 'outlined',
  }
}

/**
 * Keeps a page-design token set's layout/typography choices but takes every
 * colour from the creator's storefront theme, so a product/session detail page
 * reads as part of the same storefront without losing the page-studio layout.
 */
export function withStorefrontColors(design: PageDesignTokens, theme: StorefrontTheme): PageDesignTokens {
  const projected = pageDesignTokensFromStorefrontTheme(theme)
  return {
    ...design,
    pageBackground: projected.pageBackground,
    surface: projected.surface,
    primary: projected.primary,
    secondary: projected.secondary,
    accent: projected.accent,
    text: projected.text,
    muted: projected.muted,
  }
}

/**
 * Maps every storefront theme token plus derived header-surface tokens onto
 * CSS custom properties (`--storefront-*`). The renderer root applies these so
 * all storefront components inherit one token source — the same tree renders
 * identically in the live page and the builder preview. Derived header tokens
 * are mixed from the header text color so they stay readable against any
 * `headerBackground`.
 */
export function storefrontThemeVars(theme: StorefrontTheme): CSSProperties {
  const text = 'var(--storefront-header-text)'
  const vars: Record<string, string> = {
    '--storefront-header-bg': theme.headerBackground,
    '--storefront-header-text': theme.headerText,
    '--storefront-page-bg': theme.pageBackground,
    '--storefront-primary-text': theme.primaryText,
    '--storefront-secondary-text': theme.secondaryText,
    '--storefront-accent': theme.accent,
    '--storefront-button-bg': theme.buttonBackground,
    '--storefront-button-text': theme.buttonText,
    '--storefront-card-bg': theme.cardBackground,
    '--storefront-card-border': theme.cardBorder,
    '--storefront-badge-bg': theme.badgeBackground,
    '--storefront-badge-text': theme.badgeText,
    '--storefront-tab-active-bg': theme.tabActiveBackground,
    '--storefront-tab-active-text': theme.tabActiveText,
    '--storefront-tab-inactive-bg': theme.tabInactiveBackground,
    '--storefront-tab-inactive-text': theme.tabInactiveText,
    '--storefront-font': theme.fontFamily,
    '--storefront-radius': `var(--radius-${theme.radius || 'xl'})`,
    '--storefront-shadow': `var(--shadow-${theme.shadow || 'sm'})`,
    '--storefront-header-muted': `color-mix(in oklab, ${text} 82%, transparent)`,
    '--storefront-header-bio': `color-mix(in oklab, ${text} 90%, transparent)`,
    '--storefront-header-chip-bg': `color-mix(in oklab, ${text} 14%, transparent)`,
    '--storefront-header-chip-border': `color-mix(in oklab, ${text} 24%, transparent)`,
    '--storefront-header-stats-divider': `color-mix(in oklab, ${text} 16%, transparent)`,
    // Stat icons (rating star, bookings, testimonials) follow the header
    // background's luminance rather than the creator-chosen text colour, so a
    // light header always gets dark icons and a dark header light icons.
    '--storefront-header-icon': readableForeground(theme.headerBackground),
  }
  return vars as CSSProperties
}