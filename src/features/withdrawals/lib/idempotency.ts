/**
 * Withdrawal attempt keys (Workstream C).
 *
 * The server RPC `create_withdrawal_reservation` is idempotent per
 * idempotency key: the same key returns the original reservation instead of
 * debiting the ledger twice. That only protects the creator if the *client*
 * keeps the key stable across retries of one intent — including a retry after
 * a network timeout where the server may already have committed.
 *
 * Deriving the key from the attempt's shape (`user + amount`) means:
 *   - a double click, a retry after a timeout, or a stale tab all reuse ONE
 *     key and therefore ONE reservation;
 *   - changing the amount is a different intent and gets its own key;
 *   - the key is cleared on a definitive success so the next withdrawal of the
 *     same amount is a genuinely new request.
 */

const PREFIX = 'paypage.withdraw'

function scopeKey(userId: string, amount: number): string {
  return `${PREFIX}:${userId}:${amount}`
}

/** Stable key for one withdrawal intent; created once, reused on retry. */
export function withdrawalIdempotencyKey(userId: string, amount: number): string {
  const key = scopeKey(userId, amount)
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const created = `wd_${userId}_${crypto.randomUUID()}`
    sessionStorage.setItem(key, created)
    return created
  } catch {
    return `wd_${userId}_${crypto.randomUUID()}`
  }
}

/** Called only after the server confirms the reservation (new or replayed). */
export function clearWithdrawalIdempotencyKey(userId: string, amount: number): void {
  try {
    sessionStorage.removeItem(scopeKey(userId, amount))
  } catch {
    // ignore storage failures
  }
}
