// C7 — pure CORS origin policy. Kept dependency-free (no Deno globals) so it can
// be unit-tested from the Vite/Vitest suite.

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
]

/** Origins allowed by default, before env configuration is merged in. */
export function defaultOrigins(): string[] {
  return [...DEV_ORIGINS]
}

/**
 * True when `origin` may receive an Access-Control-Allow-Origin echo.
 * - exact match against the allowlist (trailing slashes normalised), or
 * - a Vercel deployment host (production + preview `*.vercel.app`) when enabled.
 * Never returns true for a missing/empty origin (server-to-server callers send
 * none and are unaffected by CORS).
 */
export function isOriginAllowed(
  origin: string | null | undefined,
  allowlist: readonly string[],
  allowVercelPreviews = true,
): boolean {
  if (!origin) return false
  const normalized = origin.trim().replace(/\/+$/, '')
  if (!normalized) return false
  const normalizedAllowlist = allowlist.map((value) => value.trim().replace(/\/+$/, '')).filter(Boolean)
  if (normalizedAllowlist.includes(normalized)) return true
  try {
    const url = new URL(normalized)
    if (allowVercelPreviews && url.protocol === 'https:' && /\.vercel\.app$/i.test(url.hostname)) {
      return true
    }
  } catch {
    return false
  }
  return false
}

/** Build the allowlist from a comma-separated ALLOWED_ORIGINS/SITE_URL value. */
export function parseOrigins(raw: string | null | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean)
}
