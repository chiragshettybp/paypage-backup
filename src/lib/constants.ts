export const APP_NAME = 'PayPage'
export const TAGLINE = 'One link to sell Digital Products and 1:1 Sessions.'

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
} as const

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

export const STOREFRONT_IMAGE_MAX_BYTES = 5 * 1024 * 1024

export const SOCIAL_PLATFORMS = [
  { key: 'instagram', label: 'Instagram', placeholder: 'https://instagram.com/yourname', icon: 'instagram' },
  { key: 'youtube', label: 'YouTube', placeholder: 'https://youtube.com/@yourname', icon: 'youtube' },
  { key: 'linkedin', label: 'LinkedIn', placeholder: 'https://linkedin.com/in/yourname', icon: 'linkedin' },
  { key: 'x', label: 'X', placeholder: 'https://x.com/yourname', icon: 'twitter' },
] as const