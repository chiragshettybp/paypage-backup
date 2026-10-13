import { describe, expect, it } from 'vitest'
import {
  buildPageThemeVars,
  contrastRatio,
  contrastingText,
  DEFAULT_PAGE_DESIGN,
  isReadable,
  PAGE_DESIGN_PRESETS,
  relativeLuminance,
} from './tokens'

describe('buildPageThemeVars', () => {
  it('emits the page-scoped custom properties', () => {
    const vars = buildPageThemeVars(DEFAULT_PAGE_DESIGN)
    expect(vars['--page-bg']).toBe(DEFAULT_PAGE_DESIGN.pageBackground)
    expect(vars['--page-text']).toBe(DEFAULT_PAGE_DESIGN.text)
    expect(vars['--page-accent']).toBe(DEFAULT_PAGE_DESIGN.accent)
    expect(vars['--page-content-width']).toBeTruthy()
    expect(vars['--page-section-gap']).toBeTruthy()
    expect(Object.keys(vars).every((k) => k.startsWith('--page-'))).toBe(true)
  })

  it('never leaks a non-token value into a CSS variable', () => {
    const vars = buildPageThemeVars(DEFAULT_PAGE_DESIGN)
    for (const value of Object.values(vars)) {
      expect(value).not.toMatch(/[{};]/)
    }
  })

  it('turns the border off when border is none', () => {
    const vars = buildPageThemeVars({ ...DEFAULT_PAGE_DESIGN, border: 'none' })
    expect(vars['--page-border-width']).toBe('0px')
    expect(vars['--page-border-color']).toBe('transparent')
  })
})

describe('contrast', () => {
  it('gives 21:1 for black on white and 1:1 for identical colours', () => {
    expect(Math.round(contrastRatio('#000000', '#ffffff'))).toBe(21)
    expect(contrastRatio('#123456', '#123456')).toBeCloseTo(1, 5)
  })

  it('picks readable text for a light and a dark background', () => {
    expect(contrastingText('#f5b301', '#161616')).toBe('#161616')
    expect(contrastingText('#0f1115', '#161616')).toBe('#ffffff')
  })

  it('reports readability against the 4.5 threshold', () => {
    expect(isReadable('#161616', '#ffffff')).toBe(true)
    expect(isReadable('#eeeeee', '#ffffff')).toBe(false)
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5)
  })
})

describe('PAGE_DESIGN_PRESETS', () => {
  it('are all complete, distinct token sets', () => {
    const ids = new Set(PAGE_DESIGN_PRESETS.map((p) => p.id))
    expect(ids.size).toBe(PAGE_DESIGN_PRESETS.length)
    for (const preset of PAGE_DESIGN_PRESETS) {
      const vars = buildPageThemeVars(preset.tokens)
      expect(Object.keys(vars).length).toBeGreaterThan(10)
    }
  })
})
