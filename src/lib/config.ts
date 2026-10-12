/**
 * Canonical production origin for auth email redirects, e.g.
 * `https://paypageapp.vercel.app`. Set `VITE_SITE_URL` in the Vercel
 * Production environment only. When unset (local development, previews) we
 * fall back to the browser origin, so localhost keeps working untouched.
 */
const configuredSiteUrl = (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '')

export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  razorpayKeyId: import.meta.env.VITE_RAZORPAY_KEY_ID ?? '',
  siteUrl: configuredSiteUrl,
} as const

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey)
export const isRazorpayConfigured = Boolean(env.razorpayKeyId)

/**
 * Absolute URL Supabase should send users to after they act on an auth email.
 * In production this is the deployed origin (`VITE_SITE_URL`) so confirmation
 * and password-reset links never fall back to localhost. In development it is
 * the current origin. The path is always app-internal, never user-supplied.
 */
export const authRedirectUrl = (path = '/auth/callback'): string => {
  const origin =
    configuredSiteUrl || (typeof window !== 'undefined' ? window.location.origin : '')
  return `${origin}${path}`
}
