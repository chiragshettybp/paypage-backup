import type { CSSProperties } from 'react'
import type { StorefrontTheme } from '../../../lib/types'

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
  }
  return vars as CSSProperties
}