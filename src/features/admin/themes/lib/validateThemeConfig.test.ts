import { describe, expect, it } from 'vitest'
import { DEFAULT_STOREFRONT_THEME, defaultComponents } from '../../../storefront/lib/storefront'
import { validateThemeConfig, validateStorefrontThemeConfig } from './validateThemeConfig'
import type { StorefrontConfig } from '../../../../lib/types'

function baseConfig(overrides: Partial<StorefrontConfig> = {}): StorefrontConfig {
  return {
    heroTitle: '',
    tagline: '',
    accentColor: DEFAULT_STOREFRONT_THEME.accent,
    backgroundUrl: null,
    bannerText: '',
    showProducts: true,
    showSessions: true,
    showTestimonials: true,
    components: defaultComponents(),
    theme: DEFAULT_STOREFRONT_THEME,
    ...overrides,
  }
}

function invalidErrors(config: unknown): string[] {
  const validation = validateThemeConfig(config)
  if (validation.ok) throw new Error('expected theme config validation to fail')
  return validation.errors
}

describe('validateThemeConfig', () => {
  it('accepts a well-formed theme config', () => {
    expect(validateStorefrontThemeConfig(baseConfig())).toEqual({ ok: true })
  })

  it('rejects non-object configs', () => {
    expect(validateThemeConfig(null)).toEqual({
      ok: false,
      errors: ['theme_config must be a JSON object'],
    })
    expect(validateThemeConfig([])).toEqual({
      ok: false,
      errors: ['theme_config must be a JSON object'],
    })
  })

  it('rejects a missing theme object', () => {
    const { theme, ...rest } = baseConfig()
    void theme
    expect(validateThemeConfig(rest)).toEqual({ ok: false, errors: ['theme must be an object'] })
  })

  it('rejects a bad hex accentColor', () => {
    expect(validateThemeConfig(baseConfig({ accentColor: 'coral' }))).toMatchObject({
      ok: false,
      errors: ['accentColor must be a hex color like #f5a623'],
    })
  })

  it('rejects non-hex theme color tokens', () => {
    const errors = invalidErrors(
      baseConfig({ theme: { ...DEFAULT_STOREFRONT_THEME, accent: '#e8722bz' } }),
    )
    expect(errors).toContain('theme.accent must be a hex color like #f5a623')
  })

  it('rejects a blank fontFamily', () => {
    const errors = invalidErrors(
      baseConfig({ theme: { ...DEFAULT_STOREFRONT_THEME, fontFamily: '  ' } }),
    )
    expect(errors).toContain('theme.fontFamily must be a non-empty string')
  })

  it('rejects an unknown contentType', () => {
    const broken = baseConfig()
    const errors = invalidErrors({
      ...broken,
      theme: { ...broken.theme, contentType: 'list' },
    })
    expect(errors).toContain('theme.contentType must be products or grid')
  })

  it('rejects an unknown component kind', () => {
    const errors = invalidErrors({
      ...baseConfig(),
      components: [{ kind: 'mystery', visible: true }],
    } as unknown as StorefrontConfig)
    expect(errors).toContain("unknown component kind 'mystery'")
  })

  it('rejects null custom_card link fields only when present and typed wrongly', () => {
    const { ok } = validateThemeConfig({
      ...baseConfig(),
      components: [
        { kind: 'custom_card', visible: false, card: { title: '', description: '', icon: 'sparkle', linkUrl: null, linkLabel: null } },
      ],
    })
    expect(ok).toBe(true)
  })

  it('rejects a non-string custom_card title', () => {
    const errors = invalidErrors(
      baseConfig({
        components: [{ kind: 'custom_card', visible: false, card: { title: 5 } },
    ...defaultComponents().slice(1)] as StorefrontConfig['components'],
      }),
    )
    expect(errors).toContain('custom_card.title must be a string')
  })

  it('rejects a bad backgroundUrl', () => {
    const result = validateThemeConfig(baseConfig({ backgroundUrl: 'https://evil.example/x' }))
    expect(result).toMatchObject({ ok: false })
  })

  it('accepts testimonial carousel-control booleans', () => {
    const { ok } = validateThemeConfig(
      baseConfig({
        components: [
          { kind: 'testimonials', visible: true, showArrows: false, showAll: true },
        ] as StorefrontConfig['components'],
      }),
    )
    expect(ok).toBe(true)
  })

  it('rejects non-boolean testimonial carousel-control flags', () => {
    const errors = invalidErrors(
      baseConfig({
        components: [
          { kind: 'testimonials', visible: true, showArrows: 'no', showAll: 1 },
        ] as unknown as StorefrontConfig['components'],
      }),
    )
    expect(errors).toContain('testimonials.showArrows must be a boolean')
    expect(errors).toContain('testimonials.showAll must be a boolean')
  })
})