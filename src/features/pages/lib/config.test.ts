import { describe, expect, it } from 'vitest'
import { PAGE_LIMITS } from '../../../lib/constants'
import type { PageCustomizationConfig } from '../../../lib/types'
import {
  defaultPageConfig,
  isOwnPageAsset,
  migratePageConfig,
  PAGE_SCHEMA_VERSION,
  resolvePageConfig,
  validatePageConfig,
} from './config'
import { DEFAULT_PAGE_ANIMATION } from './animationPresets'

const OWNER = '11111111-1111-1111-1111-111111111111'

function validCoverConfig(): PageCustomizationConfig {
  const config = defaultPageConfig('product')
  config.cover.url = `https://x.supabase.co/storage/v1/object/public/page-assets/${OWNER}/cover.jpg`
  return config
}

describe('defaultPageConfig', () => {
  it('is valid for both entity types', () => {
    for (const type of ['product', 'session'] as const) {
      const result = validatePageConfig(defaultPageConfig(type), type, { ownerId: OWNER })
      expect(result.ok).toBe(true)
    }
  })

  it('starts new pages with only data-backed sections, never empty optionals', () => {
    for (const type of ['product', 'session'] as const) {
      const types = defaultPageConfig(type).sections.map((s) => s.type)
      expect(types).toEqual(['cover', 'title', 'price', 'description', 'cta'])
    }
    expect(defaultPageConfig('product').sections.map((s) => s.type)).not.toContain('agenda')
    expect(defaultPageConfig('session').sections.map((s) => s.type)).not.toContain('whats_included')
  })

  it('always includes the required sections', () => {
    for (const type of ['product', 'session'] as const) {
      const types = defaultPageConfig(type).sections.map((s) => s.type)
      expect(types).toEqual(expect.arrayContaining(['title', 'description', 'cta']))
    }
  })
})

describe('validatePageConfig', () => {
  it('rejects a non-object', () => {
    expect(validatePageConfig(null, 'product', { ownerId: OWNER }).ok).toBe(false)
  })

  it('rejects a section type that does not belong to the entity', () => {
    const config = defaultPageConfig('product') as PageCustomizationConfig
    config.sections.push({ id: 'x', type: 'agenda', visible: true, settings: {} })
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join(' ')).toMatch(/agenda/)
  })

  it('rejects a duplicated non-duplicable section', () => {
    const config = defaultPageConfig('product')
    config.sections.push({ id: 'dup', type: 'title', visible: true, settings: {} })
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(false)
  })

  it('allows duplicating a content section', () => {
    const config = defaultPageConfig('product')
    config.sections.push({ id: 'custom-1', type: 'custom_text', visible: true, settings: { content: 'a' } })
    config.sections.push({ id: 'custom-2', type: 'custom_text', visible: true, settings: { content: 'b' } })
    expect(validatePageConfig(config, 'product', { ownerId: OWNER }).ok).toBe(true)
  })

  it('rejects a cover url from another owner', () => {
    const config = defaultPageConfig('product')
    config.cover.url = 'https://x.supabase.co/storage/v1/object/public/page-assets/other/cover.jpg'
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(false)
  })

  it('clamps oversized list items and caps the item count', () => {
    const config = defaultPageConfig('product')
    config.sections.push({ id: 'included-1', type: 'whats_included', visible: true, settings: {} })
    const included = config.sections.find((s) => s.type === 'whats_included')!
    included.settings.items = Array.from({ length: 50 }, () => 'x'.repeat(1000))
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      const section = result.config.sections.find((s) => s.type === 'whats_included')!
      expect(section.settings.items!.length).toBe(PAGE_LIMITS.maxListItems)
      expect(section.settings.items![0].length).toBe(PAGE_LIMITS.listItem)
    }
  })

  it('re-inserts a required section that was omitted', () => {
    const config = defaultPageConfig('product')
    config.sections = config.sections.filter((s) => s.type !== 'description')
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.config.sections.map((s) => s.type)).toContain('description')
  })

  it('completes a partial design with defaults', () => {
    const config = defaultPageConfig('product')
    const result = validatePageConfig({ sections: config.sections, design: { accent: 'bad' } }, 'product')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.config.design.accent).toBe('#f5b301')
      expect(result.config.design.accent).toMatch(/^#/)
    }
  })

  it('preserves FAQ questions and answers through a save round-trip', () => {
    const config = defaultPageConfig('product')
    config.sections.push({ id: 'faq-1', type: 'faq', visible: true, settings: {} })
    const faqSection = config.sections.find((s) => s.type === 'faq')!
    faqSection.settings = { heading: 'Questions', items: ['When?\nAnytime.'] }
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      const faq = result.config.sections.find((s) => s.type === 'faq')!
      expect(faq.settings.heading).toBe('Questions')
      expect(faq.settings.items).toEqual(['When?\nAnytime.'])
    }
  })

  it('preserves the support link through a save round-trip', () => {
    const config = defaultPageConfig('product')
    config.sections.push({
      id: 'support-1',
      type: 'support',
      visible: true,
      settings: { heading: 'Help', content: 'Ping us.', linkLabel: 'Email', linkUrl: 'https://example.com/help' },
    })
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      const support = result.config.sections.find((s) => s.type === 'support')!
      expect(support.settings.linkLabel).toBe('Email')
      expect(support.settings.linkUrl).toBe('https://example.com/help')
    }
  })

  it('preserves creator, related and schedule headings through a save round-trip', () => {
    const config = defaultPageConfig('session')
    for (const type of ['creator', 'related', 'schedule'] as const) {
      const section = config.sections.find((s) => s.type === type)
      if (section) section.settings.heading = `Heading ${type}`
      else config.sections.push({ id: `${type}-1`, type, visible: true, settings: { heading: `Heading ${type}` } })
    }
    const result = validatePageConfig(config, 'session', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      for (const type of ['creator', 'related', 'schedule'] as const) {
        const section = result.config.sections.find((s) => s.type === type)!
        expect(section.settings.heading).toBe(`Heading ${type}`)
      }
    }
  })

  it('drops a non-http support link', () => {
    const config = defaultPageConfig('product')
    config.sections.push({
      id: 'support-1',
      type: 'support',
      visible: true,
      settings: { linkUrl: 'javascript:alert(1)' },
    })
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.config.sections.find((s) => s.type === 'support')!.settings.linkUrl).toBeNull()
    }
  })
})

describe('resolvePageConfig', () => {
  it('never throws and drops unknown sections', () => {
    const resolved = resolvePageConfig(
      { schemaVersion: 1, sections: [{ id: 'a', type: 'nope', visible: true, settings: {} }] },
      'product',
    )
    expect(resolved.schemaVersion).toBe(PAGE_SCHEMA_VERSION)
    expect(resolved.sections.map((s) => s.type)).not.toContain('nope')
    // Empty/invalid input falls back to the full default set.
    expect(resolved.sections.length).toBeGreaterThan(0)
  })

  it('drops a foreign cover url', () => {
    const resolved = resolvePageConfig(
      { cover: { url: 'https://evil.example/x.jpg' } },
      'product',
      { ownerId: OWNER },
    )
    expect(resolved.cover.url).toBeNull()
  })

  it('preserves an existing customised section set (no destructive narrowing)', () => {
    const legacy = defaultPageConfig('product')
    legacy.sections.push({ id: 'faq-1', type: 'faq', visible: true, settings: { heading: 'Q', items: ['a\nb'] } })
    legacy.sections.push({ id: 'inc-1', type: 'whats_included', visible: true, settings: { items: ['a'] } })
    const resolved = resolvePageConfig(legacy, 'product')
    expect(resolved.sections.map((s) => s.type)).toContain('faq')
    expect(resolved.sections.map((s) => s.type)).toContain('whats_included')
    expect(resolved.sections.map((s) => s.type)).not.toContain('agenda')
  })

  it('falls back to the minimal data-backed set only when no sections exist', () => {
    const resolved = resolvePageConfig({ ...defaultPageConfig('product'), sections: [] }, 'product')
    expect(resolved.sections.map((s) => s.type)).toEqual(['cover', 'title', 'price', 'description', 'cta'])
  })
})

describe('migratePageConfig', () => {
  it('upgrades a versionless config to the current schema', () => {
    const migrated = migratePageConfig({ sections: [] }, 'session')
    expect(migrated.schemaVersion).toBe(PAGE_SCHEMA_VERSION)
    expect(migrated.sections.length).toBeGreaterThan(0)
  })
})

describe('isOwnPageAsset', () => {
  it('accepts only the owner page-assets folder on https', () => {
    expect(isOwnPageAsset(`https://x.supabase.co/storage/v1/object/public/page-assets/${OWNER}/a.png`, OWNER)).toBe(true)
    expect(isOwnPageAsset(`http://x.supabase.co/storage/v1/object/public/page-assets/${OWNER}/a.png`, OWNER)).toBe(false)
    expect(isOwnPageAsset('https://x.supabase.co/storage/v1/object/public/storefront-images/other/a.png', OWNER)).toBe(false)
    expect(isOwnPageAsset('not a url', OWNER)).toBe(false)
  })
})

describe('validCoverConfig helper', () => {
  it('validates an owner cover', () => {
    expect(validatePageConfig(validCoverConfig(), 'product', { ownerId: OWNER }).ok).toBe(true)
  })
})

describe('animation config', () => {
  it('defaults to the gradient-bars hero on a fresh config', () => {
    expect(defaultPageConfig('product').animation).toEqual(DEFAULT_PAGE_ANIMATION)
  })

  it('resolves a missing animation to the default (legacy configs stay renderable)', () => {
    const resolved = resolvePageConfig({ schemaVersion: 1 }, 'product')
    expect(resolved.animation).toEqual(DEFAULT_PAGE_ANIMATION)
  })

  it('resolves a partial animation against the defaults and drops unknown presets', () => {
    const resolved = resolvePageConfig(
      { animation: { preset: 'radial-sunburst', intensity: 'bold' } },
      'product',
    )
    expect(resolved.animation).toEqual({ preset: 'radial-sunburst', enabled: true, intensity: 'bold' })

    const bad = resolvePageConfig({ animation: { preset: 'rm -rf /' } }, 'product')
    expect(bad.animation.preset).toBe(DEFAULT_PAGE_ANIMATION.preset)
  })

  it('accepts a known preset through validation', () => {
    const config = defaultPageConfig('product')
    config.animation = { preset: 'concentric-dot-waves', enabled: false, intensity: 'subtle' }
    const result = validatePageConfig(config, 'product', { ownerId: OWNER })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.config.animation).toEqual({ preset: 'concentric-dot-waves', enabled: false, intensity: 'subtle' })
    }
  })

  it('rejects an unknown preset, a non-boolean enabled and a bogus intensity', () => {
    const unknownPreset = defaultPageConfig('product')
    // @ts-expect-error deliberately invalid preset id
    unknownPreset.animation.preset = 'not-a-preset'
    expect(validatePageConfig(unknownPreset, 'product', { ownerId: OWNER }).ok).toBe(false)

    const nonBoolean = defaultPageConfig('product')
    // @ts-expect-error deliberately wrong type
    nonBoolean.animation.enabled = 'yes'
    expect(validatePageConfig(nonBoolean, 'product', { ownerId: OWNER }).ok).toBe(false)

    const badIntensity = defaultPageConfig('product')
    // @ts-expect-error deliberately invalid intensity
    badIntensity.animation.intensity = 'extreme'
    expect(validatePageConfig(badIntensity, 'product', { ownerId: OWNER }).ok).toBe(false)
  })
})
