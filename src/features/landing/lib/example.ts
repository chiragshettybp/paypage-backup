import type {
  PublicStorefront,
  StorefrontConfig,
  StorefrontFaqItem,
  StorefrontProduct,
  StorefrontProfile,
  StorefrontSession,
  StorefrontStats,
  StorefrontTestimonial,
} from '../../../lib/types'
import { DEFAULT_STOREFRONT_THEME, defaultComponents } from '../../storefront/lib/storefront'

export const EXAMPLE_USERNAME = 'aarav'

export const EXAMPLE_PROFILE: StorefrontProfile = {
  id: 'example-creator',
  username: EXAMPLE_USERNAME,
  name: 'Aarav Sharma',
  avatar_url: null,
  bio: 'Design systems educator helping creators ship polished products.',
  social_links: {
    instagram: 'https://instagram.com/',
    x: 'https://x.com/',
  },
  storefront_visible: true,
}

export const EXAMPLE_CONFIG: StorefrontConfig = {
  heroTitle: 'Design kits & 1:1 reviews',
  tagline: 'Practical design resources for indie creators.',
  accentColor: '#145932',
  backgroundUrl: null,
  bannerText: '',
  showProducts: true,
  showSessions: true,
  showTestimonials: true,
  components: defaultComponents().map((c) =>
    c.kind === 'badges'
      ? {
          ...c,
          badges: [
            { label: 'Top 0.1%', icon: 'zap', kind: 'accent' },
            { label: 'Accel 24', icon: 'star', kind: 'gold' },
          ],
        }
      : c,
  ),
  theme: {
    ...DEFAULT_STOREFRONT_THEME,
    headerBackground: '#145932',
    pageBackground: '#f3eee4',
    accent: '#f5a623',
  },
}

export const EXAMPLE_PRODUCTS: StorefrontProduct[] = [
  {
    id: 'example-product-1',
    creator_id: EXAMPLE_PROFILE.id,
    title: 'Design System Starter Kit',
    description: 'Tokens, components and Figma files to launch a consistent product fast.',
    price: 1499,
    pricing_type: 'fixed',
    minimum_price: null,
    suggested_price: null,
    thumbnail_url: null,
    status: 'published',
    is_featured: true,
    is_bestseller: true,
    created_at: '2026-08-10T09:00:00Z',
  },
  {
    id: 'example-product-2',
    creator_id: EXAMPLE_PROFILE.id,
    title: 'Landing Page Playbook',
    description: 'A practical guide to writing and designing pages that convert.',
    price: 699,
    pricing_type: 'fixed',
    minimum_price: null,
    suggested_price: null,
    thumbnail_url: null,
    status: 'published',
    is_featured: false,
    is_bestseller: false,
    created_at: '2026-08-05T09:00:00Z',
  },
]

export const EXAMPLE_SESSIONS: StorefrontSession[] = [
  {
    id: 'example-session-1',
    creator_id: EXAMPLE_PROFILE.id,
    title: '1:1 Portfolio Review',
    description: 'A focused 45-minute review of your portfolio with actionable feedback.',
    duration_minutes: 45,
    price: 2499,
    pricing_type: 'fixed',
    minimum_price: null,
    suggested_price: null,
    status: 'active',
    is_featured: true,
    is_bestseller: false,
    created_at: '2026-08-09T09:00:00Z',
  },
  {
    id: 'example-session-2',
    creator_id: EXAMPLE_PROFILE.id,
    title: '30 Minute Q&A',
    description: 'Quick-fire answers to your design and career questions.',
    duration_minutes: 30,
    price: 0,
    pricing_type: 'fixed',
    minimum_price: null,
    suggested_price: null,
    status: 'active',
    is_featured: false,
    is_bestseller: true,
    created_at: '2026-08-01T09:00:00Z',
  },
]

export const EXAMPLE_TESTIMONIALS: StorefrontTestimonial[] = [
  {
    id: 'example-testimonial-1',
    creator_id: EXAMPLE_PROFILE.id,
    customer_name: 'Meera Iyer',
    customer_designation: 'Product Designer',
    content:
      'The design system kit saved me weeks of setup. Clear documentation and the Figma files are exactly what a small team needs to stay consistent.',
    rating: 5,
    is_pinned: true,
    position: 0,
    created_at: '2026-08-14T10:00:00Z',
  },
  {
    id: 'example-testimonial-2',
    creator_id: EXAMPLE_PROFILE.id,
    customer_name: 'Kabir Rao',
    customer_designation: 'Indie Founder',
    content:
      'The 1:1 review was incredibly focused. Aarav called out exactly the friction points in my landing page and gave me copy edits on the spot.',
    rating: 5,
    is_pinned: false,
    position: 1,
    created_at: '2026-08-02T09:00:00Z',
  },
]

export const EXAMPLE_FAQ: StorefrontFaqItem[] = [
  {
    id: 'example-faq-1',
    question: 'How do I get access to the starter kit?',
    answer: 'Instant access after checkout — you will receive a download link on the confirmation page and by email.',
    position: 0,
  },
]

export const EXAMPLE_STATS: StorefrontStats = {
  rating_avg: 4.9,
  rating_count: 67,
  testimonials_count: EXAMPLE_TESTIMONIALS.length,
  bookings_count: 314,
}

export const EXAMPLE_STOREFRONT: PublicStorefront = {
  profile: EXAMPLE_PROFILE,
  config: EXAMPLE_CONFIG,
  products: EXAMPLE_PRODUCTS,
  sessions: EXAMPLE_SESSIONS,
  testimonials: EXAMPLE_TESTIMONIALS,
  faq: EXAMPLE_FAQ,
  stats: EXAMPLE_STATS,
}
