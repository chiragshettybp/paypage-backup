/**
 * Frontend observability (Workstream A).
 *
 * A deliberately dependency-free pipeline for:
 *   - a per-session correlation id + per-operation ids, so a buyer report can be
 *     tied to one request (`x-request-id`) and one UI operation;
 *   - structured, single-line JSON log events;
 *   - capturing unhandled errors / rejected promises / React render crashes;
 *   - redacting secrets and personal/financial data before anything leaves the
 *     browser;
 *   - optionally POSTing a batch to a telemetry endpoint.
 *
 * Nothing here ever throws, and nothing is sent anywhere unless the operator
 * opts in with `VITE_TELEMETRY_ENDPOINT`. With no endpoint configured the
 * module still buffers and logs in development, so local debugging works and
 * production stays silent rather than firing doomed requests.
 *
 * We deliberately do NOT ship an analytics SDK: the platform records no
 * behavioural analytics, and this module is an error/health channel only
 * (see docs/privacy.md).
 */

/** Fields allowed on a log line. Keep this list closed and non-sensitive. */
export interface LogFields {
  /** Correlation id for the surrounding operation (checkout, withdraw, …). */
  op?: string
  /** Payment / order / booking id, when known. */
  ref?: string
  /** Route path the event happened on. */
  path?: string
  /** HTTP-ish status, when known. */
  status?: number
  /** Safe, already-redacted message. */
  error?: string
  [key: string]: string | number | boolean | null | undefined
}

type Level = 'debug' | 'info' | 'warn' | 'error'

/** The endpoint telemetry is flushed to. Set only via build-time env. */
const ENDPOINT: string | undefined = import.meta.env.VITE_TELEMETRY_ENDPOINT as string | undefined

/** Session correlation id. Stable for the lifetime of the tab. */
const sessionId = randomId()

/** Pending events awaiting a flush. */
let buffer: Array<Record<string, unknown>> = []
/** Guard rails so a hot loop can never spam the endpoint. */
const MAX_BUFFER = 50
const MAX_CAPTURES_PER_SESSION = 100
/** Distinct errors already reported this session, used for de-duplication. */
const seenErrors = new Set<string>()
let captures = 0
let flushTimer: ReturnType<typeof setTimeout> | null = null

function randomId(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Stable session correlation id (never a user id, never persisted). */
export function getSessionId(): string {
  return sessionId
}

/**
 * Mint a correlation id for one logical operation (e.g. one checkout attempt).
 * Callers pass it to the edge function as `x-request-id` so the server log line
 * and the client line share a key.
 */
export function newOperationId(prefix: string): string {
  const safe = prefix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'op'
  return `${safe}-${randomId().replace(/-/g, '').slice(0, 12)}`
}

// ---------------------------------------------------------------------------
// Redaction — every field passes through here before it is stored or sent.
// ---------------------------------------------------------------------------

const EMAIL_RE = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g
/** Long digit runs: card numbers, account numbers, phone numbers. */
const LONG_DIGITS_RE = /\b(?:\d[ -]?){11,19}\b/g
/** JWT-ish and Supabase key shapes. */
const TOKEN_RE = /\b(?:eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|sb_(?:publishable|secret|internal)_\w+)\b/g
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi
/** `key_secret:…` / `password=…` style pairs. */
const KV_SECRET_RE = /\b((?:key_secret|secret|password|pin|token|api_key|apikey)\s*[=:]\s*)[^\s"',;&]+/gi

/** Replace secrets and personal data in free text. Idempotent. */
export function redact(input: unknown): string {
  let text = typeof input === 'string' ? input : safeStringify(input)
  text = text.replace(KV_SECRET_RE, '$1[redacted]')
  text = text.replace(BEARER_RE, 'Bearer [redacted]')
  text = text.replace(TOKEN_RE, '[redacted-token]')
  text = text.replace(EMAIL_RE, '[redacted-email]')
  text = text.replace(LONG_DIGITS_RE, (match) => {
    // Keep the last 4 digits so support can still match a reference.
    const tail = match.replace(/\D/g, '').slice(-4)
    return `[redacted-number:${tail}]`
  })
  return text
}

/** JSON.stringify that never throws (circular-safe). */
export function safeStringify(value: unknown): string {
  const seen = new WeakSet<object>()
  try {
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[circular]'
        seen.add(val)
      }
      if (typeof val === 'bigint') return val.toString()
      return val
    }) ?? String(value)
  } catch {
    return '[unserializable]'
  }
}

// ---------------------------------------------------------------------------
// Routing out of the noise: React Router emits benign cancellations.
// ---------------------------------------------------------------------------

const NOISE = [
  'Transition was cancelled',
  'Avoided redundant navigation',
  'CancelledError',
  'AbortError: The user aborted a request',
]

/** True for errors we should never report (expected control flow). */
export function isNoise(error: unknown): boolean {
  const message = error instanceof Error ? error.message : safeStringify(error)
  return NOISE.some((n) => message.includes(n))
}

// ---------------------------------------------------------------------------
// Emitting
// ---------------------------------------------------------------------------

/** Redact a value, drop it on the buffer, mirror to the console in dev. */
function emit(level: Level, message: string, fields?: LogFields): void {
  const line: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    sid: sessionId,
    msg: redact(message),
  }
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (value === undefined) continue
    line[key] = typeof value === 'string' ? redact(value) : value
  }

  if (import.meta.env.DEV) {
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
    fn(`[paypage:${level}]`, line)
  }

  buffer.push(line)
  if (buffer.length > MAX_BUFFER) buffer.splice(0, buffer.length - MAX_BUFFER)
  scheduleFlush()
}

function scheduleFlush(): void {
  if (!ENDPOINT || flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flush()
  }, 2000)
}

/** Send buffered events to the configured endpoint. Never throws. */
export async function flush(): Promise<void> {
  if (!ENDPOINT || buffer.length === 0) return
  const batch = buffer
  buffer = []
  try {
    const body = safeStringify({ sid: sessionId, events: batch })
    // keepalive lets the batch survive a page unload/navigation.
    await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      mode: 'cors',
      credentials: 'omit',
    })
  } catch {
    // Telemetry is best-effort: drop silently rather than break the product.
  }
}

/** Structured log event. Safe to call anywhere; never throws. */
export function logEvent(message: string, fields?: LogFields): void {
  emit('info', message, fields)
}

export function logWarn(message: string, fields?: LogFields): void {
  emit('warn', message, fields)
}

/**
 * Capture an error. De-duplicated by a stable key so a re-rendering component
 * cannot flood the channel, capped per session, and always redacted.
 *
 * Returns a short support reference (`e-…`) that is stamped onto the log line
 * so a user can quote one string to support and we can grep it, or `null` when
 * the error was noise, a duplicate, or over the session cap.
 */
export function captureError(
  error: unknown,
  context?: LogFields & { source?: 'global' | 'react' | 'query' | 'manual' },
): string | null {
  if (isNoise(error)) return null

  const raw = error instanceof Error ? `${error.name}: ${error.message}` : safeStringify(error)
  const key = redact(raw)
  if (seenErrors.has(key)) return null
  if (captures >= MAX_CAPTURES_PER_SESSION) return null
  seenErrors.add(key)
  captures += 1

  const ref = `e-${randomId().replace(/-/g, '').slice(0, 8)}`
  const fields: LogFields = { ...context, err_ref: ref, error: key }
  if (error instanceof Error && error.stack) fields.stack = redact(error.stack).slice(0, 4000)
  emit('error', context?.source ? `unhandled_${context.source}` : 'unhandled_error', fields)
  return ref
}

/**
 * Install the global error hooks. Called once from `main.tsx`.
 * Returns an uninstall function so tests can clean up.
 */
export function installGlobalHandlers(): () => void {
  const onError = (event: ErrorEvent): void => {
    if (isNoise(event.message)) {
      event.preventDefault()
      return
    }
    captureError(event.error ?? event.message, {
      source: 'global',
      path: typeof location !== 'undefined' ? location.pathname : undefined,
    })
  }

  const onRejection = (event: PromiseRejectionEvent): void => {
    if (isNoise(event.reason)) {
      event.preventDefault()
      return
    }
    captureError(event.reason, {
      source: 'global',
      path: typeof location !== 'undefined' ? location.pathname : undefined,
    })
  }

  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  // Flush whatever is pending before the tab goes away.
  window.addEventListener('pagehide', () => void flush())

  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    if (flushTimer) clearTimeout(flushTimer)
    flushTimer = null
  }
}

/** Test-only: reset de-duplication and the buffer between cases. */
export function __resetObservabilityForTests(): void {
  buffer = []
  seenErrors.clear()
  captures = 0
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
}

/** Test-only: current buffered event count. */
export function __bufferLength(): number {
  return buffer.length
}
