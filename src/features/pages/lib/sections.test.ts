import { describe, expect, it } from 'vitest'
import {
  availableSections,
  defaultPageSections,
  defaultSectionOrder,
  defaultSectionSettings,
  isSectionAllowed,
  makeSection,
  PAGE_SECTION_META,
  sectionsForEntity,
} from './sections'

describe('section registry', () => {
  it('keeps session-only sections off products', () => {
    expect(isSectionAllowed('agenda', 'product')).toBe(false)
    expect(isSectionAllowed('delivery_format', 'product')).toBe(false)
    expect(isSectionAllowed('agenda', 'session')).toBe(true)
    const productTypes = sectionsForEntity('product').map((m) => m.type)
    expect(productTypes).not.toContain('agenda')
    expect(productTypes).toContain('whats_included')
  })

  it('has meta for every type in both default orders', () => {
    for (const type of defaultSectionOrder('product').concat(defaultSectionOrder('session'))) {
      expect(PAGE_SECTION_META[type]).toBeTruthy()
    }
  })
})

describe('availableSections', () => {
  it('hides present single-instance sections but keeps duplicable ones', () => {
    const present = defaultPageSections('product')
    const available = availableSections('product', present).map((m) => m.type)
    expect(available).not.toContain('title')
    expect(available).toContain('custom_text')
    expect(available).toContain('custom_card')
  })
})

describe('defaultSectionSettings', () => {
  it('gives list sections an empty items array', () => {
    expect(defaultSectionSettings('whats_included').items).toEqual([])
    expect(defaultSectionSettings('agenda').items).toEqual([])
  })

  it('gives the cover a standard height and title off (avoid a duplicated title)', () => {
    expect(defaultSectionSettings('cover')).toEqual({ height: 'standard', showTitle: false })
  })
})

describe('makeSection', () => {
  it('generates unique ids across calls', () => {
    const ids = new Set(Array.from({ length: 50 }, () => makeSection('custom_text').id))
    expect(ids.size).toBe(50)
  })

  it('defaults to visible', () => {
    expect(makeSection('title').visible).toBe(true)
    expect(makeSection('title', false).visible).toBe(false)
  })
})
