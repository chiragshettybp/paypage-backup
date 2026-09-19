const PREFIX = 'paypage.checkout'

function scopeKey(scope: string): string {
  return `${PREFIX}:${scope}`
}

/**
 * Stable key per checkout attempt so a retry / double submit reuses the same
 * Razorpay order instead of creating a second one.
 */
export function checkoutIdempotencyKey(scope: string): string {
  const key = scopeKey(scope)
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const created = crypto.randomUUID()
    sessionStorage.setItem(key, created)
    return created
  } catch {
    return crypto.randomUUID()
  }
}

export function clearCheckoutIdempotencyKey(scope: string): void {
  try {
    sessionStorage.removeItem(scopeKey(scope))
  } catch {
    // ignore storage failures
  }
}

export interface PendingVerification {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

const VERIFY_PREFIX = 'paypage.verify'

export function savePendingVerification(paymentId: string, payload: PendingVerification): void {
  try {
    sessionStorage.setItem(`${VERIFY_PREFIX}:${paymentId}`, JSON.stringify(payload))
  } catch {
    // ignore storage failures
  }
}

export function readPendingVerification(paymentId: string): PendingVerification | null {
  try {
    const raw = sessionStorage.getItem(`${VERIFY_PREFIX}:${paymentId}`)
    return raw ? (JSON.parse(raw) as PendingVerification) : null
  } catch {
    return null
  }
}

export function clearPendingVerification(paymentId: string): void {
  try {
    sessionStorage.removeItem(`${VERIFY_PREFIX}:${paymentId}`)
  } catch {
    // ignore storage failures
  }
}
