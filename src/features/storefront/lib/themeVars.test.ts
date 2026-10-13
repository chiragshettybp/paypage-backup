import { describe, expect, it } from 'vitest'
import { DEFAULT_STOREFRONT_THEME } from './storefront'
import { pageDesignTokensFromStorefrontTheme, storefrontThemeVars } from './themeVars'
import type { StorefrontTheme } from '../../../lib/types'

function theme(overrides: Partial<StorefrontTheme> = {}): StorefrontTheme {
  return { ...DEFAULT_STOREFRONT_THEME, ...overrides }
}

describe('pageDesignTokensFromStorefrontTheme', () => {
  it('keeps text neutral near-black regardless of the theme text colour', () => {
    const tokens = pageDesignTokensFromStorefrontTheme(
      theme({ primaryText: '#0b4fd6', secondaryText: '#0b4fd6' }),
    )
    expect(tokens.text).toBe('#161616')
    expect(tokens.muted).toBe('#6b7280')
    expect(tokens.secondary).toBe('#1a1a1a')
  })

  it('still takes surfaces, button and accent from the storefront theme', () => {
    const tokens = pageDesignTokensFromStorefrontTheme(
      theme({ pageBackground: '#000000', cardBackground: '#111111', buttonBackground: '#222222', accent: '#333333' }),
    )
    expect(tokens.pageBackground).toBe('#000000')
    expect(tokens.surface).toBe('#111111')
    expect(tokens.primary).toBe('#222222')
    expect(tokens.accent).toBe('#333333')
  })
})

describe('storefrontThemeVars header icon contrast', () => {
  it('uses dark icons on a light header background', () => {
    const vars = storefrontThemeVars(theme({ headerBackground: '#ffffff' })) as Record<string, string>
    expect(vars['--storefront-header-icon']).toBe('#0b0b0f')
  })

  it('uses light icons on a dark header background', () => {
    const vars = storefrontThemeVars(theme({ headerBackground: '#101010' })) as Record<string, string>
    expect(vars['--storefront-header-icon']).toBe('#ffffff')
  })
})
