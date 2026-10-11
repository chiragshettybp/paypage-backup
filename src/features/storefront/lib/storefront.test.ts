import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STOREFRONT_CONFIG,
  DEFAULT_STOREFRONT_THEME,
  defaultComponents,
  resolveStorefrontConfig,
} from './storefront'

const HEX = /^#[0-9a-f]{6}$/i

describe('default storefront theme (Golden Yellow × Soft White)', () => {
  it('is golden yellow on soft white with dark readable text', () => {
    expect(DEFAULT_STOREFRONT_THEME.headerBackground).toBe('#f5b301')
    expect(DEFAULT_STOREFRONT_THEME.accent).toBe('#f5b301')
    expect(DEFAULT_STOREFRONT_THEME.pageBackground).toBe('#faf7f0')
    // Dark foregrounds keep the gold surfaces readable.
    expect(DEFAULT_STOREFRONT_THEME.headerText).toBe('#1a1a1a')
    expect(DEFAULT_STOREFRONT_THEME.buttonText).toBe('#1a1a1a')
  })

  it('exposes the same accent as the top-level accentColor', () => {
    expect(DEFAULT_STOREFRONT_CONFIG.accentColor).toBe(DEFAULT_STOREFRONT_THEME.accent)
  })

  it('keeps every colour token a six-digit hex value', () => {
    const colourKeys = [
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
    for (const key of colourKeys) {
      expect(DEFAULT_STOREFRONT_THEME[key], key).toMatch(HEX)
    }
  })

  it('a brand-new storefront (no saved config) resolves to the golden default', () => {
    const resolved = resolveStorefrontConfig(null)
    expect(resolved.theme.headerBackground).toBe('#f5b301')
    expect(resolved.theme.pageBackground).toBe('#faf7f0')
    expect(resolved.accentColor).toBe('#f5b301')
    // Still ships the documented default component set.
    expect(resolved.components.map((c) => c.kind)).toEqual(defaultComponents().map((c) => c.kind))
  })

  it('a saved config still wins over the default (existing creators unaffected)', () => {
    const resolved = resolveStorefrontConfig({
      ...DEFAULT_STOREFRONT_CONFIG,
      heroTitle: 'Hello',
      theme: { ...DEFAULT_STOREFRONT_THEME, headerBackground: '#145932', accent: '#145932' },
    })
    expect(resolved.heroTitle).toBe('Hello')
    expect(resolved.theme.headerBackground).toBe('#145932')
    expect(resolved.theme.pageBackground).toBe('#faf7f0')
  })
})
