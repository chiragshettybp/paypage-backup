export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  razorpayKeyId: import.meta.env.VITE_RAZORPAY_KEY_ID ?? '',
} as const

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey)
export const isRazorpayConfigured = Boolean(env.razorpayKeyId)

export const authRedirectUrl = (path = '/auth/callback'): string =>
  `${window.location.origin}${path}`
