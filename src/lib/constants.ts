export const APP_NAME = 'PayPage'
export const TAGLINE = 'One link to sell digital products and 1:1 sessions.'

export const CONTACT_EMAIL = 'paypageapp@yahoo.com'

export const RESERVED_USERNAMES = [
  'admin', 'support', 'paypage', 'help', 'dashboard', 'login', 'signup', 'register',
  'forgot-password', 'reset-password', 'onboarding', 'checkout', 'payment', 'payments',
  'terms', 'privacy', 'settings', 'account', 'auth', 'api', 'www', 'app', 'blog', 'docs',
  'status', 'search', 'home', 'creator', 'creators', 'store', 'cart', 'orders', 'bookings',
  'earnings', 'withdraw', 'withdrawals', 'profile', '404', '403', '500',
]

export const MIN_WITHDRAWAL = 100

export const STORAGE_BUCKETS = {
  avatars: 'avatars',
  thumbnails: 'product-thumbnails',
  productFiles: 'product-files',
  storefrontImages: 'storefront-images',
  clipBanners: 'clip-banners',
  pageAssets: 'page-assets',
  supportAttachments: 'support-attachments',
} as const

/**
 * Client-side mirrors for the support ticket composer. The server re-validates
 * everything (support_settings for attachments, CHECK constraints for
 * status/priority, RLS for ownership); these only shape the UI before submit.
 */
export const SUPPORT_LIMITS = {
  subjectMin: 3,
  subjectMax: 120,
  descriptionMin: 10,
  descriptionMax: 4000,
  messageMax: 4000,
  attachmentMaxCount: 5,
  attachmentFallbackMaxBytes: 10 * 1024 * 1024,
  attachmentFallbackTypes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/csv'],
  /** Signed URLs for private support attachments expire after one hour. */
  attachmentUrlSeconds: 3600,
  /** Transient typing broadcasts expire after this long without a refresh. */
  typingExpiryMs: 3500,
} as const

/**
 * Limits for the per-entity page customizer (Digital Product & Session page
 * design). Mirrored server-side in `supabase/functions/save-page-customization`.
 * These clamp creator-authored *presentation* only — never authoritative data.
 */
export const PAGE_LIMITS = {
  maxSections: 40,
  maxListItems: 20,
  content: 1400,
  heading: 80,
  listItem: 200,
  cardTitle: 80,
  cardDescription: 320,
  linkLabel: 60,
  linkUrl: 300,
  ctaLabel: 40,
  ctaNote: 160,
  sectionLabel: 60,
  coverWidth: 190,
  coverHeight: 60,
  accentDefault: '#f5b301',
} as const

/** Cover crop aspect ratio is locked to 16:9 by product requirement. */
export const PAGE_COVER_ASPECT = 16 / 9

export const PAGE_ASSET_MAX_BYTES = 5 * 1024 * 1024

export const PAGE_ASSET_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export const STOREFRONT_LIMITS = {
  heroTitle: 60,
  tagline: 140,
  bannerText: 120,
} as const

export const PROFILE_LIMITS = {
  name: 60,
  bio: 280,
} as const

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024

export const AVATAR_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export const PRODUCT_LIMITS = {
  title: 100,
  titleMin: 3,
  description: 2000,
  maxPrice: 10000000,
} as const

export const SESSION_LIMITS = {
  title: 100,
  titleMin: 3,
  description: 2000,
  durationMin: 5,
  durationMax: 480,
  maxPrice: 10000000,
} as const

export const THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024

export const THUMBNAIL_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export const PRODUCT_FILE_MAX_BYTES = 100 * 1024 * 1024

export const PRODUCT_FILE_EXTENSIONS = [
  'pdf', 'zip', 'rar', '7z', 'tar', 'gz',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'txt', 'csv', 'md', 'rtf',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg',
  'mp3', 'wav', 'm4a', 'mp4', 'mov', 'webm',
  'epub', 'fig', 'sketch', 'psd', 'ai',
] as const

export const ACCENT_COLOR_DEFAULT = '#fef004'

export const CLIP_LIMITS = {
  title: 120,
  titleMin: 3,
  description: 2000,
  instructions: 4000,
  budgetMax: 10000000,
  payoutPer1kViewsMax: 1000,
  platforms: ['instagram', 'youtube', 'tiktok'] as const,
  platformMax: 3,
  /** Mirrors `clip_campaigns_drive_url_check` in 20261001000001. */
  driveUrlPattern: /^https:\/\/drive\.google\.com\//,
  /** Mirrors `clip_campaigns_banner_url_check`: banners are always uploaded to
   *  the public `clip-banners` bucket, so only that bucket's public URL shape is
   *  accepted. A hand-pasted external image URL is refused by the DB.
   *
   *  The path is `/storage/v1/object/public/<bucket>/...` - that is exactly what
   *  `supabase.storage.from(bucket).getPublicUrl(path)` returns, and
   *  `publicPathFromUrl` splits on the same marker. An earlier version of this
   *  pattern omitted `storage/v1`, so every banner this app uploaded was refused
   *  by its own validation and by the RPC. */
  bannerUrlPattern: /^https:\/\/[a-z0-9.-]+\.supabase\.co\/storage\/v1\/object\/public\/clip-banners\//,
  /** Mirrors `admin_clip_set_views` bounds: the platform figure an admin types. */
  validViewsMax: 100_000_000,
  /** Mirrors the `p_source_note` length rule on `admin_clip_set_views`. */
  sourceNoteMin: 3,
  sourceNoteMax: 500,
} as const

export const CLIP_BANNER_MAX_BYTES = 5 * 1024 * 1024

export const CLIP_BANNER_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourname', icon: 'instagram' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourname', icon: 'youtube' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/yourname', icon: 'linkedin' },
  { key: 'x', label: 'X', placeholder: 'https://x.com/yourname', icon: 'twitter' },
] as const