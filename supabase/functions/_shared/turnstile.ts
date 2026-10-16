// C11 — Cloudflare Turnstile verification for public POST endpoints.
//
// Config-gated: when TURNSTILE_SECRET_KEY is unset the check is a no-op so the
// app keeps working without keys (equivalent protections — layered rate limits
// and email verification — still apply). When the secret is configured, a
// missing or invalid token is rejected.

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export interface TurnstileResult {
  /** false only when a token was required and failed verification. */
  ok: boolean
  /** true when no secret is configured (verification skipped). */
  skipped: boolean
}

export function turnstileSecret(): string {
  return (Deno.env.get('TURNSTILE_SECRET_KEY') ?? '').trim()
}

export async function verifyTurnstile(
  token: string | null | undefined,
  remoteIp?: string,
): Promise<TurnstileResult> {
  const secret = turnstileSecret()
  if (!secret) return { ok: true, skipped: true }
  if (!token || !token.trim()) return { ok: false, skipped: false }

  const form = new URLSearchParams({ secret, response: token.trim() })
  if (remoteIp) form.set('remoteip', remoteIp)

  try {
    const res = await fetch(VERIFY_URL, { method: 'POST', body: form })
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null
    return { ok: data?.success === true, skipped: false }
  } catch {
    // Fail closed when a secret is configured but the verifier is unreachable.
    return { ok: false, skipped: false }
  }
}
