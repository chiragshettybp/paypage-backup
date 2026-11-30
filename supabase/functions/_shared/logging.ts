// Structured logging for PayPage Edge Functions (Workstream A).
//
// Every request gets a correlation id (generated, or echoed from an incoming
// `x-request-id` header) that is:
//   - included in each structured log line,
//   - returned on every response as `x-request-id`, so a buyer can quote it to
//     support and we can grep it in the Deno edge logs,
//   - memoised per Request, so `serve()` and the handler it calls agree on the
//     same id (one grep finds the whole request).
//
// Lines are single-line JSON so Supabase's log pipeline can parse them without
// extra configuration. We never log secrets, tokens, signatures, or PII
// (emails, names, addresses) — only ids, statuses, and error messages that are
// safe to surface. Every string field is still passed through `redact()` as a
// belt-and-braces guard in case an upstream error message contains PII.

/** Fields we are willing to put on a log line. Keep this closed. */
export interface LogFields {
  /** Payment / order / booking / clip id, when known. */
  ref?: string
  /** Razorpay order id, when known. */
  rzp_order?: string
  /** Razorpay payment id, when known. */
  rzp_payment?: string
  /** Outcome or sub-step, e.g. 'captured' | 'polling' | 'signature_failed'. */
  step?: string
  /** HTTP-ish status we are about to return. */
  status?: number
  /** Safe error message (never a stack trace with local paths in prod). */
  error?: string
  /** Any extra primitive we have already deemed non-sensitive. */
  [key: string]: string | number | boolean | null | undefined
}

// Per-request memo so serve() and the handler resolve the same id.
const requestIds = new WeakMap<Request, string>()

const EMAIL_RE = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g
const LONG_DIGITS_RE = /\b(?:\d[ -]?){11,19}\b/g
const TOKEN_RE = /\b(?:eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|sb_(?:publishable|secret|internal)_\w+)\b/g
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi

/**
 * Strip secrets and personal/financial data from free text before it reaches
 * the log pipeline. Digit runs keep their last four so support can still match
 * a reference; everything else is replaced wholesale.
 */
export function redact(input: string): string {
  return input
    .replace(BEARER_RE, 'Bearer [redacted]')
    .replace(TOKEN_RE, '[redacted-token]')
    .replace(EMAIL_RE, '[redacted-email]')
    .replace(LONG_DIGITS_RE, (match) => `[redacted-number:${match.replace(/\D/g, '').slice(-4)}]`)
}

/**
 * Read the caller-supplied correlation id, or mint one. We accept a caller id
 * only if it looks like a short opaque token — this stops a client from
 * injecting arbitrary content into our logs via the header value.
 *
 * Memoised per Request instance: the first call (normally `serve()`) decides,
 * later calls from the same handler get the identical id.
 */
export function requestIdFor(req: Request): string {
  const cached = requestIds.get(req)
  if (cached) return cached
  const incoming = req.headers.get('x-request-id')?.trim()
  const id = incoming && /^[\w.-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID()
  requestIds.set(req, id)
  return id
}

function emit(
  level: 'info' | 'warn' | 'error',
  requestId: string,
  fn: string,
  message: string,
  fields?: LogFields,
): void {
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value === undefined) continue
    safe[key] = typeof value === 'string' ? redact(value) : value
  }
  const line: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    fn,
    request_id: requestId,
    msg: redact(message),
    ...safe,
  }
  const serialized = JSON.stringify(line)
  if (level === 'error') console.error(serialized)
  else if (level === 'warn') console.warn(serialized)
  else console.log(serialized)
}

/** Emit one structured log line for a request. */
export function logEvent(
  requestId: string,
  fn: string,
  message: string,
  fields?: LogFields,
): void {
  emit('info', requestId, fn, message, fields)
}

/** Structured warning line (retryable/degraded outcomes that aren't errors). */
export function logWarn(
  requestId: string,
  fn: string,
  message: string,
  fields?: LogFields,
): void {
  emit('warn', requestId, fn, message, fields)
}

/** Emit a structured error line (level=error so it stands out in the log UI). */
export function logError(
  requestId: string,
  fn: string,
  message: string,
  fields?: LogFields,
): void {
  emit('error', requestId, fn, message, fields)
}

/**
 * Convenience: stamp the correlation id onto a response without clobbering the
 * caller's status/headers. `serve()` also sets it, but handlers that build
 * early returns through `json()` should not rely on that.
 */
export function withRequestId(res: Response, requestId: string): Response {
  res.headers.set('x-request-id', requestId)
  return res
}
