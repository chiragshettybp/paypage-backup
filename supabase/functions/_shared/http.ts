// Shared HTTP helpers for PayPage Edge Functions.

// ---------------------------------------------------------------------------
// C7 — Lock Down CORS.
//
// These functions were previously served with `Access-Control-Allow-Origin: *`.
// That let any website read the JSON responses cross-origin. We now echo the
// request Origin back only when it is on an explicit allowlist, and never emit
// a wildcard. Requests without an Origin header (server-to-server callers such
// as the Razorpay webhook, and `curl`) are unaffected.
//
// Configure the production origin(s) with the ALLOWED_ORIGINS secret
// (comma-separated), e.g. `supabase secrets set ALLOWED_ORIGINS=https://app.example.com`.
// SITE_URL is also honoured when present. Vercel deployments (production +
// preview `*.vercel.app` hosts) and local dev origins are allowed by default so
// the shipped app keeps working without extra configuration.
// ---------------------------------------------------------------------------

import { defaultOrigins, isOriginAllowed, parseOrigins } from './corsPolicy.ts'
import { logError, logEvent, requestIdFor } from './logging.ts'

export { logError, logEvent, logWarn, redact, requestIdFor, withRequestId } from './logging.ts'

const BASE_CORS: Record<string, string> = {
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-razorpay-signature, x-razorpay-event-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

let cachedOrigins: string[] | null = null

function allowedOrigins(): string[] {
  if (cachedOrigins === null) {
    const raw = `${Deno.env.get('ALLOWED_ORIGINS') ?? ''},${Deno.env.get('SITE_URL') ?? ''}`
    cachedOrigins = [...defaultOrigins(), ...parseOrigins(raw)]
  }
  return cachedOrigins
}

export function isAllowedOrigin(origin: string | null): boolean {
  return isOriginAllowed(origin, allowedOrigins())
}

/** CORS headers for a single request. Emits Access-Control-Allow-Origin only
 *  for allowlisted origins; always varies on Origin so caches stay correct. */
export function corsHeadersFor(req: Request): Record<string, string> {
  const headers: Record<string, string> = { ...BASE_CORS, Vary: 'Origin' }
  const origin = req.headers.get('origin')
  if (isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin as string
  }
  return headers
}

/**
 * Back-compat export. It intentionally carries NO Access-Control-Allow-Origin:
 * the wildcard is gone. Handlers should prefer `serve()`, which applies the
 * correct per-request origin. Keep this only for code that builds its own
 * OPTIONS response; `serve()` still overwrites the CORS headers afterwards.
 */
export const corsHeaders: Record<string, string> = { ...BASE_CORS, Vary: 'Origin' }

export function json(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
  req?: Request,
): Response {
  const cors = req ? corsHeadersFor(req) : corsHeaders
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      ...(extraHeaders ?? {}),
      'Content-Type': 'application/json',
      // These responses are always dynamic and several carry buyer PII; never
      // let a browser or intermediary cache them.
      'Cache-Control': 'no-store',
    },
  })
}

/**
 * Wrapper around Deno.serve that:
 *   - answers CORS preflight and guarantees the per-request CORS headers are
 *     present on every response (200s, errors, 429s), without every handler
 *     having to thread `req` through its `json` calls;
 *   - assigns a correlation id per request (echoed as `x-request-id`) and emits
 *     one structured log line per request with method, path, status, and
 *     duration_ms, so we can trace any buyer report to a single request.
 */
export function serve(
  handler: (req: Request) => Response | Promise<Response>,
): ReturnType<typeof Deno.serve> {
  return Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers: corsHeadersFor(req) })
    }
    const requestId = requestIdFor(req)
    const startedAt = Date.now()
    let response: Response
    try {
      response = await handler(req)
    } catch (error) {
      logError(requestId, 'serve', 'unhandled handler error', {
        error: (error as Error).message,
        path: new URL(req.url).pathname,
        method: req.method,
      })
      response = json({ ok: false, error: 'Internal server error' }, 500)
    }
    const cors = corsHeadersFor(req)
    for (const [key, value] of Object.entries(cors)) {
      response.headers.set(key, value)
    }
    response.headers.set('x-request-id', requestId)
    logEvent(requestId, 'serve', 'request', {
      method: req.method,
      path: new URL(req.url).pathname,
      status: response.status,
      duration_ms: Date.now() - startedAt,
    })
    return response
  })
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Best-effort client identifier for rate limiting. Supabase's edge runtime is
 * behind a managed proxy; the client IP is the first hop of `x-forwarded-for`.
 * This is only ever fed to check_rate_limit(), which stores just a SHA-256 of
 * the value — never a plaintext IP. It is a throttle signal, not an identity or
 * authorization decision, so a spoofed header can at worst mis-bucket a
 * (still-bounded-per-bucket) counter.
 */
export function clientKey(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for') ?? ''
  const firstHop = forwarded.split(',')[0]?.trim()
  if (firstHop) return firstHop
  return req.headers.get('x-real-ip')?.trim() || 'anon'
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value.trim())
}
