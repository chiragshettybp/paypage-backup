import {
  AlignLeft,
  CalendarClock,
  CircleHelp,
  Clock,
  FileText,
  GraduationCap,
  Image,
  IndianRupee,
  LayoutGrid,
  ListChecks,
  MousePointerClick,
  ShieldCheck,
  SquarePen,
  Type,
  User,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react'
import type { PageEntityType, PageSection, PageSectionType } from '../../../lib/types'

/**
 * Section identity for the per-entity page customizer. The structure
 * navigator, preview selection frames, inspector headers, defaults and the
 * add-section picker all read from here so a section can never be listed
 * without a label, or offered on an entity that cannot render it.
 *
 * `entityTypes` is the allow-list: a section is offered on an entity only when
 * it is listed here, which is what keeps a product page from showing a session
 * agenda toggle (and vice versa).
 */
export interface PageSectionMeta {
  type: PageSectionType
  label: string
  shortLabel: string
  description: string
  icon: LucideIcon
  /** Content sections (creator-authored) can be duplicated; data-backed ones cannot. */
  duplicable: boolean
  entityTypes: PageEntityType[]
  /** Preview anchor used to scroll a section into view. */
  anchor: string
  /** Required sections are re-inserted by the validator if a save omits them. */
  required: boolean
}

export const PAGE_SECTION_META: Record<PageSectionType, PageSectionMeta> = {
  cover: {
    type: 'cover',
    label: 'Cover image',
    shortLabel: 'Cover',
    description: 'The 16:9 hero image at the top of the page.',
    icon: Image,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'cover',
    required: false,
  },
  title: {
    type: 'title',
    label: 'Title & subtitle',
    shortLabel: 'Title',
    description: 'The offering name and a short supporting line.',
    icon: Type,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'title',
    required: true,
  },
  price: {
    type: 'price',
    label: 'Price',
    shortLabel: 'Price',
    description: 'The authoritative price, rendered read-only.',
    icon: IndianRupee,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'price',
    required: false,
  },
  description: {
    type: 'description',
    label: 'Description',
    shortLabel: 'About',
    description: 'The full description with a 3-line preview.',
    icon: FileText,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'description',
    required: true,
  },
  whats_included: {
    type: 'whats_included',
    label: "What's included",
    shortLabel: "What's included",
    description: 'A bulleted list of everything the buyer receives.',
    icon: ListChecks,
    duplicable: true,
    entityTypes: ['product'],
    anchor: 'whats_included',
    required: false,
  },
  what_you_learn: {
    type: 'what_you_learn',
    label: "What you'll learn",
    shortLabel: 'Learn',
    description: 'Outcomes the buyer can expect.',
    icon: GraduationCap,
    duplicable: true,
    entityTypes: ['product'],
    anchor: 'what_you_learn',
    required: false,
  },
  audience: {
    type: 'audience',
    label: 'Who it’s for',
    shortLabel: 'Audience',
    description: 'The intended audience for this offering.',
    icon: Users,
    duplicable: true,
    entityTypes: ['product', 'session'],
    anchor: 'audience',
    required: false,
  },
  agenda: {
    type: 'agenda',
    label: 'Agenda / topics',
    shortLabel: 'Agenda',
    description: 'The running order or topics covered in the call.',
    icon: LayoutGrid,
    duplicable: true,
    entityTypes: ['session'],
    anchor: 'agenda',
    required: false,
  },
  schedule: {
    type: 'schedule',
    label: 'Date, time & timezone',
    shortLabel: 'Schedule',
    description: 'Duration and the bookable slots, in local time.',
    icon: CalendarClock,
    duplicable: false,
    entityTypes: ['session'],
    anchor: 'schedule',
    required: false,
  },
  delivery_format: {
    type: 'delivery_format',
    label: 'Delivery format',
    shortLabel: 'Format',
    description: 'How the session runs (video, chat, phone).',
    icon: Video,
    duplicable: false,
    entityTypes: ['session'],
    anchor: 'delivery_format',
    required: false,
  },
  creator: {
    type: 'creator',
    label: 'Creator',
    shortLabel: 'Creator',
    description: 'Your photo, name and bio.',
    icon: User,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'creator',
    required: false,
  },
  faq: {
    type: 'faq',
    label: 'FAQ',
    shortLabel: 'FAQ',
    description: 'Your published questions and answers.',
    icon: CircleHelp,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'faq',
    required: false,
  },
  support: {
    type: 'support',
    label: 'Support & delivery',
    shortLabel: 'Support',
    description: 'Support, delivery and refund information.',
    icon: ShieldCheck,
    duplicable: true,
    entityTypes: ['product', 'session'],
    anchor: 'support',
    required: false,
  },
  related: {
    type: 'related',
    label: 'Related offerings',
    shortLabel: 'Related',
    description: 'Other products or sessions you sell.',
    icon: Clock,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'related',
    required: false,
  },
  cta: {
    type: 'cta',
    label: 'Buy / Book button',
    shortLabel: 'CTA',
    description: 'The purchase or booking call to action.',
    icon: MousePointerClick,
    duplicable: false,
    entityTypes: ['product', 'session'],
    anchor: 'cta',
    required: true,
  },
  custom_text: {
    type: 'custom_text',
    label: 'Text block',
    shortLabel: 'Text',
    description: 'A paragraph you write, with alignment.',
    icon: AlignLeft,
    duplicable: true,
    entityTypes: ['product', 'session'],
    anchor: 'custom_text',
    required: false,
  },
  custom_card: {
    type: 'custom_card',
    label: 'Highlight card',
    shortLabel: 'Card',
    description: 'A card with a heading and optional link.',
    icon: SquarePen,
    duplicable: true,
    entityTypes: ['product', 'session'],
    anchor: 'custom_card',
    required: false,
  },
}

const PRODUCT_DEFAULT_ORDER: PageSectionType[] = [
  'cover',
  'title',
  'price',
  'description',
  'whats_included',
  'what_you_learn',
  'audience',
  'creator',
  'faq',
  'related',
  'cta',
]

const SESSION_DEFAULT_ORDER: PageSectionType[] = [
  'cover',
  'title',
  'price',
  'description',
  'agenda',
  'schedule',
  'delivery_format',
  'audience',
  'creator',
  'faq',
  'related',
  'cta',
]

export function defaultSectionOrder(entityType: PageEntityType): PageSectionType[] {
  return entityType === 'session' ? [...SESSION_DEFAULT_ORDER] : [...PRODUCT_DEFAULT_ORDER]
}

/**
 * The sections a brand-new (never customised) page starts with.
 *
 * Deliberately ONLY the data-backed essentials: they either always have data
 * (title, price, CTA) or hide themselves when the data is missing (cover,
 * description). Every optional/creator-authored section — what's included,
 * what you'll learn, audience, FAQ, support, about-the-creator, related,
 * agenda, cards — is left out so a new page never shows an empty shell, and
 * creators add them explicitly from the Add-section picker when they have
 * content. `defaultSectionOrder` still defines where a section lands when it
 * *is* added or re-inserted.
 */
const DEFAULT_ACTIVE_SECTIONS: Record<PageEntityType, PageSectionType[]> = {
  product: ['cover', 'title', 'price', 'description', 'cta'],
  session: ['cover', 'title', 'price', 'description', 'cta'],
}

export function defaultActiveSectionTypes(entityType: PageEntityType): PageSectionType[] {
  return [...DEFAULT_ACTIVE_SECTIONS[entityType]]
}

export function isSectionAllowed(type: PageSectionType, entityType: PageEntityType): boolean {
  return PAGE_SECTION_META[type].entityTypes.includes(entityType)
}

export function sectionsForEntity(entityType: PageEntityType): PageSectionMeta[] {
  return (Object.values(PAGE_SECTION_META) as PageSectionMeta[]).filter((meta) =>
    meta.entityTypes.includes(entityType),
  )
}

/** Addable sections, i.e. those not already present (single-instance) or empty content. */
export function availableSections(entityType: PageEntityType, present: PageSection[]): PageSectionMeta[] {
  const counts = new Map<PageSectionType, number>()
  for (const section of present) counts.set(section.type, (counts.get(section.type) ?? 0) + 1)
  return sectionsForEntity(entityType).filter((meta) => {
    const count = counts.get(meta.type) ?? 0
    if (meta.duplicable) return true
    return count === 0
  })
}

/** Default settings for a freshly added section. */
export function defaultSectionSettings(type: PageSectionType): PageSection['settings'] {
  switch (type) {
    case 'cover':
      return { height: 'standard', showTitle: false }
    case 'description':
      return { align: 'left' }
    case 'whats_included':
    case 'what_you_learn':
    case 'audience':
    case 'agenda':
      return { heading: '', items: [] }
    case 'custom_text':
      return { content: '', align: 'left' }
    case 'custom_card':
      return { title: '', description: '', linkLabel: null, linkUrl: null }
    case 'delivery_format':
      return { label: 'Video call', note: '' }
    case 'support':
      return { heading: 'Support & delivery', content: '', linkLabel: null, linkUrl: null }
    case 'cta':
      return { label: '', note: '' }
    default:
      return {}
  }
}

let sectionCounter = 0

export function newSectionId(type: PageSectionType): string {
  sectionCounter += 1
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${sectionCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return `${type}-${rand}`
}

export function makeSection(type: PageSectionType, visible = true): PageSection {
  return { id: newSectionId(type), type, visible, settings: defaultSectionSettings(type) }
}

/** Fresh default sections for an entity type — only the data-backed essentials. */
export function defaultPageSections(entityType: PageEntityType): PageSection[] {
  return defaultActiveSectionTypes(entityType).map((type) => makeSection(type))
}
