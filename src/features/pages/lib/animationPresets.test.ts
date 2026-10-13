import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_ANIMATION,
  isPageAnimationIntensity,
  isPageAnimationPreset,
  PAGE_ANIMATION_INTENSITIES,
  PAGE_ANIMATION_PRESETS,
  PAGE_ANIMATION_PRESET_IDS,
  pageAnimationPresetMeta,
} from './animationPresets'

describe('PAGE_ANIMATION_PRESETS', () => {
  it('exposes the ten library presets plus the default bars hero', () => {
    expect(PAGE_ANIMATION_PRESET_IDS).toContain('bars')
    // The library proper is exactly ten distinct effects, bars excluded.
    const library = PAGE_ANIMATION_PRESET_IDS.filter((id) => id !== 'bars')
    expect(library).toHaveLength(10)
  })

  it('has unique ids and a label + description for each', () => {
    const ids = PAGE_ANIMATION_PRESETS.map((preset) => preset.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const preset of PAGE_ANIMATION_PRESETS) {
      expect(preset.label.trim().length).toBeGreaterThan(0)
      expect(preset.description.trim().length).toBeGreaterThan(0)
    }
  })

  it('every meta entry maps to a listed id', () => {
    for (const preset of PAGE_ANIMATION_PRESETS) {
      expect(PAGE_ANIMATION_PRESET_IDS).toContain(preset.id)
    }
  })
})

describe('guards', () => {
  it('accepts only known presets', () => {
    expect(isPageAnimationPreset('radial-sunburst')).toBe(true)
    expect(isPageAnimationPreset('bars')).toBe(true)
    expect(isPageAnimationPreset('nope')).toBe(false)
    expect(isPageAnimationPreset(42)).toBe(false)
    expect(isPageAnimationPreset('<script>')).toBe(false)
  })

  it('accepts only known intensities', () => {
    for (const intensity of PAGE_ANIMATION_INTENSITIES) {
      expect(isPageAnimationIntensity(intensity)).toBe(true)
    }
    expect(isPageAnimationIntensity('extreme')).toBe(false)
  })
})

describe('DEFAULT_PAGE_ANIMATION', () => {
  it('is the shipped gradient-bars hero so existing pages are unchanged', () => {
    expect(DEFAULT_PAGE_ANIMATION).toEqual({ preset: 'bars', enabled: true, intensity: 'standard' })
  })
})

describe('pageAnimationPresetMeta', () => {
  it('returns the matching entry and falls back to the first', () => {
    expect(pageAnimationPresetMeta('diamond-grid').id).toBe('diamond-grid')
    // @ts-expect-error deliberately invalid id falls back to the default entry
    expect(pageAnimationPresetMeta('bogus').id).toBe(PAGE_ANIMATION_PRESETS[0].id)
  })
})
