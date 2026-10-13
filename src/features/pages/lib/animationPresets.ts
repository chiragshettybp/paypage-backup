import type {
  PageAnimationIntensity,
  PageAnimationPreset,
  PageAnimationSetting,
} from '../../../lib/types'

/**
 * The Animated Background Library registry.
 *
 * The hero of every public product/session page sits behind the "back" link and
 * the creator profile header. This is the list of decorative patterns a creator
 * can pick for that band. `'bars'` is the shipped default (the original
 * gradient-bar hero) so pages that were never customised keep looking exactly
 * as they do today; the other ten are the library proper.
 *
 * The id is the only thing stored — the effect itself is fixed CSS in
 * `src/index.css` (`--pg-anim--<id>`). A creator can therefore never inject
 * arbitrary CSS/HTML/JS through this setting.
 */

export const PAGE_ANIMATION_PRESET_IDS = [
  'bars',
  'diagonal-grid-wipe',
  'radial-halftone',
  'concentric-dot-waves',
  'diagonal-crosshatch',
  'moving-circles',
  'rotating-checker',
  'radial-checker-reveal',
  'diagonal-stripe-flow',
  'radial-sunburst',
  'diamond-grid',
] as const

export const PAGE_ANIMATION_INTENSITIES = ['subtle', 'standard', 'bold'] as const

export interface PageAnimationPresetMeta {
  id: PageAnimationPreset
  label: string
  description: string
}

/** Ordered for the gallery: the default first, then the ten library presets. */
export const PAGE_ANIMATION_PRESETS: PageAnimationPresetMeta[] = [
  { id: 'bars', label: 'Gradient Bars', description: 'The platform default — soft bars that rise and fall.' },
  { id: 'diagonal-grid-wipe', label: 'Diagonal Grid Wipe', description: 'A diagonal grid lit by a sweeping band of light.' },
  { id: 'radial-halftone', label: 'Radial Halftone', description: 'A dot field that blooms outward from the centre.' },
  { id: 'concentric-dot-waves', label: 'Concentric Dot Waves', description: 'Rings of dots rippling out from the base.' },
  { id: 'diagonal-crosshatch', label: 'Diagonal Crosshatch', description: 'Crossed diagonals that drift like woven light.' },
  { id: 'moving-circles', label: 'Moving Circles', description: 'Outlined circles gliding slowly across the band.' },
  { id: 'rotating-checker', label: 'Rotating Checker', description: 'A checker plane turning gently behind the header.' },
  { id: 'radial-checker-reveal', label: 'Radial Checker Reveal', description: 'A checkerboard uncovered by an expanding circle.' },
  { id: 'diagonal-stripe-flow', label: 'Diagonal Stripe Flow', description: 'Parallel stripes flowing along a diagonal.' },
  { id: 'radial-sunburst', label: 'Radial Sunburst', description: 'Soft rays fanning out from below the hero.' },
  { id: 'diamond-grid', label: 'Diamond Grid', description: 'A diamond lattice that breathes and drifts.' },
]

export const DEFAULT_PAGE_ANIMATION: PageAnimationSetting = {
  preset: 'bars',
  enabled: true,
  intensity: 'standard',
}

export function isPageAnimationPreset(value: unknown): value is PageAnimationPreset {
  return typeof value === 'string' && (PAGE_ANIMATION_PRESET_IDS as readonly string[]).includes(value)
}

export function isPageAnimationIntensity(value: unknown): value is PageAnimationIntensity {
  return typeof value === 'string' && (PAGE_ANIMATION_INTENSITIES as readonly string[]).includes(value)
}

export function pageAnimationPresetMeta(id: PageAnimationPreset): PageAnimationPresetMeta {
  return PAGE_ANIMATION_PRESETS.find((preset) => preset.id === id) ?? PAGE_ANIMATION_PRESETS[0]
}
