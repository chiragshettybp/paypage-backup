import { clientKey, json } from './http.ts'

type RateLimitClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>
}

/**
 * Enforces a fixed-window rate limit via the shared Postgres counter
 * (public.check_rate_limit). Returns a ready-to-return 429 Response when the
 * caller is over budget, or null to let the handler proceed.
 *
 * Backed by the DB, so the budget is shared across every Edge Function instance
 * — an in-memory counter would be per-instance and trivially bypassed.
 * `key` should be clientKey(req) alone, or `${clientKey(req)}|${userId}` when an
 * authenticated identity is known (per-account layer on top of per-IP).
 */
export async function enforceRateLimit(
  service: RateLimitClient,
  bucket: string,
  key: string,
  max: number,
  windowSeconds: number,
): Promise<Response | null> {
  const { data } = await service.rpc('check_rate_limit', {
    p_bucket: bucket,
    p_key: key,
    p_max: max,
    p_window_seconds: windowSeconds,
  })

  const result = data as { ok?: boolean; retry_after?: number } | null
  if (result && result.ok === false) {
    const retryAfter = Math.max(1, Number(result.retry_after ?? windowSeconds) || windowSeconds)
    return json(
      { ok: false, error: 'Too many requests. Please wait a moment and try again.' },
      429,
      { 'Retry-After': String(retryAfter) },
    )
  }
  return null
}
