export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-razorpay-signature, x-razorpay-event-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, ...(extraHeaders ?? {}), 'Content-Type': 'application/json' },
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
