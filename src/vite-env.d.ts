/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_RAZORPAY_KEY_ID?: string
  /** Absolute site origin used for canonical URLs / Open Graph tags. */
  readonly VITE_SITE_URL?: string
  /**
   * Optional error/health telemetry endpoint (see src/lib/observability.ts).
   * Unset = the browser never posts anything; local logs still work.
   */
  readonly VITE_TELEMETRY_ENDPOINT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}