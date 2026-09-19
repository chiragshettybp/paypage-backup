import type { StorefrontConfig, StorefrontProduct, StorefrontProfile, StorefrontSession } from '../../../lib/types'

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
  accentColor: '#7c3aed',
  backgroundUrl: null,
  bannerText: 'New: Design System Starter Kit is live',
  showProducts: true,
  showSessions: true,
}

export const EXAMPLE_PRODUCTS: StorefrontProduct[] = [
  {
    id: 'example-product-1',
    creator_id: EXAMPLE_PROFILE.id,
    title: 'Design System Starter Kit',
    description: 'Tokens, components and Figma files to launch a consistent product fast.',
    price: 1499,
    thumbnail_url: null,
    status: 'published',
  },
  {
    id: 'example-product-2',
    creator_id: EXAMPLE_PROFILE.id,
    title: 'Landing Page Playbook',
    description: 'A practical guide to writing and designing pages that convert.',
    price: 699,
    thumbnail_url: null,
    status: 'published',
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
    status: 'active',
  },
]
