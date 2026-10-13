import { describe, expect, it } from 'vitest'
import { PAGE_LIMITS } from '../../../lib/constants'
import { defaultPageConfig } from './config'
import { makeSection, PAGE_SECTION_META } from './sections'
import {
  addSection,
  applyDesignTokens,
  duplicateSection,
  entityLabel,
  moveSection,
  removeSection,
  sectionHasContent,
  setCoverUrl,
  toggleSection,
  updateAnimation,
  updateDesign,
  updateSectionSettings,
} from './edit'

describe('addSection', () => {
  it('appends a section with a fresh stable id', () => {
    const config = defaultPageConfig('product')
    const before = config.sections.length
    const next = addSection(config, 'faq')
    expect(next.sections).toHaveLength(before + 1)
    expect(next.sections.at(-1)?.type).toBe('faq')
    expect(next.sections.at(-1)?.id).toBeTruthy()
  })
})

describe('removeSection', () => {
  it('never drops a required section', () => {
    const config = defaultPageConfig('product')
    const required = config.sections.find((s) => PAGE_SECTION_META[s.type].required)
    expect(required).toBeDefined()
    const next = removeSection(config, required!.id)
    expect(next.sections.some((s) => s.id === required!.id)).toBe(true)
  })

  it('removes an optional section', () => {
    const config = addSection(defaultPageConfig('product'), 'faq')
    const added = config.sections.at(-1)!
    const next = removeSection(config, added.id)
    expect(next.sections.some((s) => s.id === added.id)).toBe(false)
  })
})

describe('toggleSection / moveSection', () => {
  it('flips visibility in place', () => {
    const config = addSection(defaultPageConfig('product'), 'faq')
    const added = config.sections.at(-1)!
    const hidden = toggleSection(config, added.id)
    expect(hidden.sections.at(-1)?.visible).toBe(false)
    const shown = toggleSection(hidden, added.id)
    expect(shown.sections.at(-1)?.visible).toBe(true)
  })

  it('swaps neighbours and clamps at the ends', () => {
    const config = addSection(defaultPageConfig('product'), 'faq')
    const first = config.sections[0]
    const second = config.sections[1]
    const moved = moveSection(config, second.id, -1)
    expect(moved.sections[0].id).toBe(second.id)
    expect(moved.sections[1].id).toBe(first.id)

    const clamped = moveSection(config, first.id, -1)
    expect(clamped.sections.map((s) => s.id)).toEqual(config.sections.map((s) => s.id))
  })
})

describe('duplicateSection', () => {
  it('inserts a copy right after the original with a new id', () => {
    const config = addSection(defaultPageConfig('product'), 'support')
    const source = config.sections.at(-1)!
    const next = duplicateSection(config, source.id)
    const index = next.sections.findIndex((s) => s.id === source.id)
    expect(next.sections[index + 1].type).toBe('support')
    expect(next.sections[index + 1].id).not.toBe(source.id)
  })

  it('refuses to duplicate a non-duplicable section', () => {
    const config = defaultPageConfig('product')
    const notDuplicable = config.sections.find((s) => !PAGE_SECTION_META[s.type].duplicable)
    expect(notDuplicable).toBeDefined()
    const next = duplicateSection(config, notDuplicable!.id)
    expect(next.sections).toHaveLength(config.sections.length)
  })

  it('respects the section ceiling', () => {
    let config = defaultPageConfig('product')
    while (config.sections.length < PAGE_LIMITS.maxSections) {
      config = addSection(config, 'custom_card')
    }
    const lastAdded = config.sections.at(-1)!.id
    expect(config.sections.length).toBe(PAGE_LIMITS.maxSections)
    const next = duplicateSection(config, lastAdded)
    expect(next.sections.length).toBe(PAGE_LIMITS.maxSections)
  })
})

describe('settings and design updates', () => {
  it('merges section settings for one section only', () => {
    const config = addSection(defaultPageConfig('product'), 'faq')
    const id = config.sections.at(-1)!.id
    const other = config.sections[0].id
    const next = updateSectionSettings(config, id, { heading: 'Questions' })
    expect(next.sections.find((s) => s.id === id)?.settings.heading).toBe('Questions')
    expect(next.sections.find((s) => s.id === other)?.settings.heading).not.toBe('Questions')
  })

  it('merges design tokens and replaces them wholesale from a preset', () => {
    const config = defaultPageConfig('product')
    const merged = updateDesign(config, { radius: 'lg' })
    expect(merged.design.radius).toBe('lg')
    expect(merged.design.primary).toBe(config.design.primary)

    const replaced = applyDesignTokens(config, { ...config.design, primary: '#123456' })
    expect(replaced.design.primary).toBe('#123456')
  })

  it('sets and clears the cover url', () => {
    const config = defaultPageConfig('product')
    expect(setCoverUrl(config, null).cover.url).toBeNull()
    expect(setCoverUrl(config, 'https://example.com/x.jpg').cover.url).toBe('https://example.com/x.jpg')
  })

  it('merges animation patches without disturbing the rest of the config', () => {
    const config = defaultPageConfig('product')
    const next = updateAnimation(config, { preset: 'radial-sunburst', intensity: 'bold' })
    expect(next.animation).toEqual({ preset: 'radial-sunburst', enabled: true, intensity: 'bold' })
    expect(next.design).toEqual(config.design)
    expect(next.sections).toBe(config.sections)
    // The original config is untouched (pure update).
    expect(config.animation.preset).toBe('bars')
  })
})

describe('sectionHasContent', () => {
  it('treats data-backed sections as always renderable', () => {
    for (const type of ['title', 'price', 'description', 'creator', 'schedule', 'related', 'cta'] as const) {
      expect(sectionHasContent(makeSection(type))).toBe(true)
    }
  })

  it('flags empty creator-authored lists but passes once they have items', () => {
    const empty = makeSection('faq')
    expect(sectionHasContent(empty)).toBe(false)
    const filled = { ...empty, settings: { ...empty.settings, items: ['', '  ', 'Q\nA'] } }
    expect(sectionHasContent(filled)).toBe(true)
  })

  it('flags empty support but passes with a link', () => {
    const support = makeSection('support')
    expect(sectionHasContent(support)).toBe(false)
    const withLink = { ...support, settings: { ...support.settings, linkUrl: 'https://example.com' } }
    expect(sectionHasContent(withLink)).toBe(true)
  })
})

describe('entityLabel', () => {
  it('names the entity type', () => {
    expect(entityLabel('product')).toBe('Product')
    expect(entityLabel('session')).toBe('Session')
  })
})
