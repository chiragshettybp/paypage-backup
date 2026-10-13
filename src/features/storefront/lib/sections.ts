import {
  Award,
  CircleHelp,
  LayoutGrid,
  LayoutTemplate,
  Megaphone,
  MessageSquareQuote,
  MousePointerClick,
  Package,
  SquarePen,
  Star,
  Type,
  User,
  Video,
  type LucideIcon,
} from 'lucide-react'
import type { StorefrontComponent, StorefrontComponentType } from '../../../lib/types'

export type ComponentKind = StorefrontComponent['kind']

export interface SectionMeta {
  kind: ComponentKind
  label: string
  shortLabel: string
  description: string
  icon: LucideIcon
  removable: boolean
  /** Preview anchor: header kinds all resolve to the header block. */
  anchor: string
}

/**
 * Single source of section identity for the visual builder: structure
 * navigator, preview selection frames, inspector headers and the
 * add-section picker all read from here. Labels stay short so rows
 * never truncate at panel width.
 */
export const SECTION_META: Record<ComponentKind, SectionMeta> = {
  profile: {
    kind: 'profile',
    label: 'Profile',
    shortLabel: 'Profile',
    description: 'Photo, name, bio and social links.',
    icon: User,
    removable: false,
    anchor: 'profile',
  },
  stats: {
    kind: 'stats',
    label: 'Stats',
    shortLabel: 'Stats',
    description: 'Rating, bookings and counts.',
    icon: Star,
    removable: false,
    anchor: 'profile',
  },
  badges: {
    kind: 'badges',
    label: 'Badges',
    shortLabel: 'Badges',
    description: 'Badges shown beside your name.',
    icon: Award,
    removable: false,
    anchor: 'profile',
  },
  testimonials: {
    kind: 'testimonials',
    label: 'Testimonials',
    shortLabel: 'Testimonials',
    description: 'Customer stories carousel.',
    icon: MessageSquareQuote,
    removable: true,
    anchor: 'testimonials',
  },
  categories: {
    kind: 'categories',
    label: 'Categories',
    shortLabel: 'Categories',
    description: 'Filter tabs for offerings.',
    icon: LayoutGrid,
    removable: true,
    anchor: 'categories',
  },
  products: {
    kind: 'products',
    label: 'Digital Products',
    shortLabel: 'Products',
    description: 'Your downloadable products.',
    icon: Package,
    removable: true,
    anchor: 'products',
  },
  sessions: {
    kind: 'sessions',
    label: '1:1 Calls',
    shortLabel: 'Sessions',
    description: 'Bookable session time.',
    icon: Video,
    removable: true,
    anchor: 'sessions',
  },
  custom_card: {
    kind: 'custom_card',
    label: 'Custom card',
    shortLabel: 'Custom card',
    description: 'Highlight card with an optional link.',
    icon: SquarePen,
    removable: true,
    anchor: 'custom_card',
  },
  text: {
    kind: 'text',
    label: 'Text block',
    shortLabel: 'Text',
    description: 'A short paragraph.',
    icon: Type,
    removable: true,
    anchor: 'text',
  },
  button: {
    kind: 'button',
    label: 'Button',
    shortLabel: 'Button',
    description: 'A call to action linking anywhere.',
    icon: MousePointerClick,
    removable: true,
    anchor: 'button',
  },
  testimonial_cta: {
    kind: 'testimonial_cta',
    label: 'CTA banner',
    shortLabel: 'CTA banner',
    description: 'Highlighted testimonial-style banner.',
    icon: Megaphone,
    removable: true,
    anchor: 'testimonial_cta',
  },
  faq: {
    kind: 'faq',
    label: 'FAQ',
    shortLabel: 'FAQ',
    description: 'Questions and answers.',
    icon: CircleHelp,
    removable: true,
    anchor: 'faq',
  },
  footer: {
    kind: 'footer',
    label: 'Footer',
    shortLabel: 'Footer',
    description: 'Trust line and PayPage credit.',
    icon: LayoutTemplate,
    removable: false,
    anchor: 'footer',
  },
}

export interface AddSectionCategory {
  title: string
  kinds: StorefrontComponentType[]
}

/**
 * Add-section picker groups. Only capabilities that already exist in the
 * product appear here — no invented section types.
 */
export const ADD_SECTION_CATEGORIES: AddSectionCategory[] = [
  { title: 'Offerings', kinds: ['products', 'sessions'] },
  { title: 'Content', kinds: ['text', 'button', 'testimonial_cta', 'custom_card'] },
  { title: 'Discovery', kinds: ['categories', 'faq'] },
  { title: 'Social proof', kinds: ['testimonials'] },
]

export type CanvasDevice = 'mobile' | 'tablet' | 'desktop'

export const CANVAS_DEVICES: { id: CanvasDevice; label: string; width: string }[] = [
  { id: 'mobile', label: 'Mobile', width: '390px' },
  { id: 'tablet', label: 'Tablet', width: '768px' },
  { id: 'desktop', label: 'Desktop', width: '1024px' },
]
