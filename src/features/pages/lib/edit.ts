import type {
  PageAnimationSetting,
  PageCustomizationConfig,
  PageDesignTokens,
  PageEntityType,
  PageSection,
  PageSectionSettings,
  PageSectionType,
} from '../../../lib/types'
import { PAGE_LIMITS } from '../../../lib/constants'
import { makeSection, PAGE_SECTION_META } from './sections'

function mapSections(
  config: PageCustomizationConfig,
  fn: (sections: PageSection[]) => PageSection[],
): PageCustomizationConfig {
  return { ...config, sections: fn(config.sections) }
}

export function addSection(config: PageCustomizationConfig, type: PageSectionType): PageCustomizationConfig {
  return mapSections(config, (sections) => [...sections, makeSection(type)])
}

export function removeSection(config: PageCustomizationConfig, id: string): PageCustomizationConfig {
  return mapSections(config, (sections) => {
    const target = sections.find((s) => s.id === id)
    // A required section can be emptied but never dropped: the validator would
    // re-insert it anyway, so hiding is the honest action.
    if (!target || PAGE_SECTION_META[target.type].required) return sections
    return sections.filter((s) => s.id !== id)
  })
}

export function toggleSection(config: PageCustomizationConfig, id: string): PageCustomizationConfig {
  return mapSections(config, (sections) =>
    sections.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
  )
}

export function moveSection(
  config: PageCustomizationConfig,
  id: string,
  direction: -1 | 1,
): PageCustomizationConfig {
  return mapSections(config, (sections) => {
    const index = sections.findIndex((s) => s.id === id)
    const next = index + direction
    if (index === -1 || next < 0 || next >= sections.length) return sections
    const copy = [...sections]
    ;[copy[index], copy[next]] = [copy[next], copy[index]]
    return copy
  })
}

export function duplicateSection(config: PageCustomizationConfig, id: string): PageCustomizationConfig {
  return mapSections(config, (sections) => {
    const index = sections.findIndex((s) => s.id === id)
    if (index === -1) return sections
    const source = sections[index]
    if (!PAGE_SECTION_META[source.type].duplicable) return sections
    if (sections.length >= PAGE_LIMITS.maxSections) return sections
    const clone = makeSection(source.type, source.visible)
    clone.settings = { ...source.settings, items: source.settings.items ? [...source.settings.items] : undefined }
    const copy = [...sections]
    copy.splice(index + 1, 0, clone)
    return copy
  })
}

export function updateSectionSettings(
  config: PageCustomizationConfig,
  id: string,
  patch: Partial<PageSectionSettings>,
): PageCustomizationConfig {
  return mapSections(config, (sections) =>
    sections.map((s) => (s.id === id ? { ...s, settings: { ...s.settings, ...patch } } : s)),
  )
}

export function updateDesign(
  config: PageCustomizationConfig,
  patch: Partial<PageDesignTokens>,
): PageCustomizationConfig {
  return { ...config, design: { ...config.design, ...patch } }
}

export function applyDesignTokens(
  config: PageCustomizationConfig,
  tokens: PageDesignTokens,
): PageCustomizationConfig {
  return { ...config, design: { ...tokens } }
}

export function updateAnimation(
  config: PageCustomizationConfig,
  patch: Partial<PageAnimationSetting>,
): PageCustomizationConfig {
  return { ...config, animation: { ...config.animation, ...patch } }
}

export function setCoverUrl(config: PageCustomizationConfig, url: string | null): PageCustomizationConfig {
  return { ...config, cover: { url } }
}

/** True when a section has no creator content and would render nothing. */
export function sectionHasContent(section: PageSection): boolean {
  const s = section.settings
  switch (section.type) {
    case 'cover':
      return true
    case 'title':
    case 'price':
    case 'description':
    case 'creator':
    case 'schedule':
    case 'related':
      return true
    case 'whats_included':
    case 'what_you_learn':
    case 'audience':
    case 'agenda':
    case 'faq':
      return Boolean(s.items?.some((item) => item.trim()))
    case 'custom_text':
    case 'delivery_format':
      return Boolean(s.content?.trim() || s.note?.trim() || s.label?.trim())
    case 'support':
      return Boolean(s.content?.trim() || s.linkUrl)
    case 'custom_card':
      return Boolean(s.title?.trim() || s.description?.trim() || s.linkUrl)
    case 'cta':
      return true
    default:
      return true
  }
}

export function entityLabel(entityType: PageEntityType): string {
  return entityType === 'product' ? 'Product' : 'Session'
}
