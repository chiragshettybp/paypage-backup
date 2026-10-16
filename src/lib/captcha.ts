// C11 — config-gated Cloudflare Turnstile.
//
// The widget only renders (and the token is only required) when a site key is
// configured. With no key the helper is inert, so the app behaves exactly as
// before and the equivalent protections (Supabase Auth limits + endpoint rate
// limits + email verification) remain in force.

export function isCaptchaEnabled(siteKey: string | null | undefined): boolean {
  return typeof siteKey === 'string' && siteKey.trim().length > 0
}

export const TURNSTILE_SITE_KEY = (
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? ''
).trim()

export function captchaEnabled(): boolean {
  return isCaptchaEnabled(TURNSTILE_SITE_KEY)
}

export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptPromise: Promise<void> | null = null

/** Loads the Turnstile script once; resolves immediately if disabled/loaded. */
export function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve()
  if ((window as unknown as { turnstile?: unknown }).turnstile) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-turnstile]')
    const onLoad = () => resolve()
    const onError = () => reject(new Error('Failed to load CAPTCHA.'))
    if (existing) {
      existing.addEventListener('load', onLoad)
      existing.addEventListener('error', onError)
      return
    }
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_URL
    script.async = true
    script.defer = true
    script.dataset.turnstile = 'true'
    script.addEventListener('load', onLoad)
    script.addEventListener('error', onError)
    document.head.appendChild(script)
  })

  return scriptPromise
}
