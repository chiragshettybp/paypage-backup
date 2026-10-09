/**
 * Creator-side clipping errors. Deliberately separate from the Admin mapper:
 * the Admin copy speaks to an operator, the copy here speaks to a creator, and
 * docs §15 fixes the wording ("This campaign is full", not "something went
 * wrong"). Codes come from clip_browse_campaigns / clip_join_campaign.
 */
/**
 * Copy per RPC refusal code (docs §15). The creator never sees the code, a
 * PostgREST name or a SQL fragment - only one of these sentences.
 */
export const CLIP_JOIN_ERROR_COPY: Record<string, string> = {
  not_authorized: "You can't join campaigns right now.",
  campaign_not_found: 'That campaign is no longer available.',
  campaign_not_open: 'This campaign is not accepting new participants right now.',
  campaign_full: 'This campaign is full',
  code_generation_failed: 'We could not generate a unique code. Please try again.',
  invalid_payload: "We couldn't read that campaign. Refresh the page and try again.",
}

const CLIP_JOIN_ERROR_MESSAGES = CLIP_JOIN_ERROR_COPY

/**
 * Postgres `unique_violation`, which PostgREST surfaces as the error `code`.
 *
 * `clip_join_campaign` retries a code collision up to 20 times inside the
 * transaction, so this should never reach a creator - but "should never" is not
 * "cannot", and the difference between a named constraint and a sentence is the
 * difference between a creator reporting a bug and a creator trying again.
 */
const UNIQUE_VIOLATION = '23505'

export const CLIP_DUPLICATE_CODE_ERROR_COPY =
  'We could not issue a unique code for this campaign. Please try again.'

export function isDuplicateCodeError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  return (error as { code?: unknown }).code === UNIQUE_VIOLATION
}

/** Copy for a failure we cannot attribute to any known cause. */
export const creatorActionError = 'We could not load this right now. Please try again.'
const GENERIC = creatorActionError
const MUTATION_FAILED = "We couldn't join this campaign. Please try again."

/**
 * Keys a raised exception can carry, which arrive as the message text rather
 * than as a PostgREST `code`. Kept as a set so an unmapped code can never fall
 * through to the raw string.
 */
const RAISED_CODES = new Set(Object.keys(CLIP_JOIN_ERROR_MESSAGES))

interface ErrorLike {
  code?: string | null
  message?: string | null
  details?: string | null
}

function errorParts(error: ErrorLike): ErrorLike {
  return {
    code: error.code ?? null,
    message: error.message ?? '',
    details: error.details ?? '',
  }
}

/**
 * Maps a failed clipping RPC to a creator-facing Error. `{ok:false}` payloads
 * arrive as a bare string, PostgREST failures as a message that may embed the
 * raised code, so both are probed for a known key.
 */
export function clipRpcError(error: unknown, fallback = GENERIC): Error {
  if (typeof error === 'string') {
    const known = CLIP_JOIN_ERROR_MESSAGES[error.trim()]
    return new Error(known ?? fallback)
  }

  const { code, message, details } = errorParts((error ?? {}) as ErrorLike)
  const text = (message ?? '').trim()
  const known = CLIP_JOIN_ERROR_MESSAGES[code ?? ''] ?? CLIP_JOIN_ERROR_MESSAGES[text]

  if (known) {
    const detail = (details ?? '').trim()
    return new Error(detail && !/PGRST/.test(code ?? '') ? `${known} (${detail})` : known)
  }

  // A raised exception arrives as the message itself, e.g. "campaign_full".
  if (RAISED_CODES.has(text)) {
    return new Error(CLIP_JOIN_ERROR_MESSAGES[text])
  }

  // A code collision that escaped the retry budget reads as a retryable miss,
  // never as a constraint name.
  if (isDuplicateCodeError(error)) {
    return new Error(CLIP_DUPLICATE_CODE_ERROR_COPY)
  }

  return new Error(fallback)
}

export function clipJoinFailed(): Error {
  return new Error(MUTATION_FAILED)
}

/**
 * Phase 4 submission copy (docs §15, second table).
 *
 * Separate from the join map because these are different refusals with different
 * remedies: `clip_limit_reached` has to name the cap, and `duplicate_clip` has
 * to point at the clip that already exists. A creator who hits a limit needs a
 * number to act on, not a sentence about being busy.
 *
 * Two of these are placeholders that the submit form fills with real values
 * (`{platforms}`, `{cap}`, `{count}`) so the message names the actual campaign
 * rather than speaking in the abstract.
 */
export const CLIP_SUBMIT_ERROR_COPY: Record<string, string> = {
  not_authorized: "You can't submit videos right now.",
  not_participant: 'Join an active campaign before submitting a video.',
  campaign_not_open: "This campaign isn't accepting videos right now.",
  invalid_platform: 'Choose one of the platforms this campaign accepts.',
  platform_not_in_campaign: 'This campaign does not accept {platforms}.',
  invalid_url: 'That link is not a reel, Short or video of the kind this campaign accepts.',
  clip_limit_reached: 'This campaign allows {cap} clip(s) per creator - you have submitted {count}.',
  duplicate_clip: "You've already submitted this video to this campaign.",
  clip_not_found: 'That video submission could not be found.',
  invalid_payload: "We couldn't read that submission. Refresh the page and try again.",
}

/** Generic copy when the submission RPC fails for an unattributable reason. */
export const CLIP_SUBMIT_FAILED = "We couldn't submit this video. Please try again."

/** Transport-level failure that kept the creator's input (docs §15 last row). */
export const CLIP_SUBMIT_RETRY_COPY =
  "We couldn't submit this video. Your link is still here - please try again."

/** Values a caller can interpolate into the templates above. */
export interface ClipSubmitErrorContext {
  /** The campaign's allowed platform labels, for platform_not_in_campaign. */
  platforms?: readonly string[]
  /** The per-creator cap, for clip_limit_reached. */
  cap?: number | null
  /** How many clips the creator has already submitted, for clip_limit_reached. */
  count?: number | null
}

/**
 * Fills the `{platforms}` / `{cap}` / `{count}` placeholders.
 *
 * The cap and count only exist in the server's message, so when they are absent
 * the templates collapse to a still-truthful sentence rather than leaking a
 * literal `{cap}` at a creator.
 */
export function clipSubmitErrorCopy(code: string, context: ClipSubmitErrorContext = {}): string {
  const template = CLIP_SUBMIT_ERROR_COPY[code] ?? CLIP_SUBMIT_FAILED
  return template
    .replace('{platforms}', context.platforms?.length ? context.platforms.join(', ') : 'that platform')
    .replace('{cap}', context.cap != null ? String(context.cap) : 'a limited number of')
    .replace('{count}', context.count != null ? String(context.count) : 'that many already')
}

const SUBMIT_RAISED_CODES = new Set(Object.keys(CLIP_SUBMIT_ERROR_COPY))

/**
 * Maps a failed submission RPC to a creator-facing Error.
 *
 * `clip_submit_clip` signals refusals two ways, and both have to be understood:
 * the creator guard RAISES 'not_authorized' (which PostgREST delivers as the
 * error message), while the validation chain RETURNS `{ok:false,error:...}`.
 */
export function clipSubmitError(error: unknown, context: ClipSubmitErrorContext = {}): Error {
  if (typeof error === 'string') {
    const code = error.trim()
    return new Error(SUBMIT_RAISED_CODES.has(code) ? clipSubmitErrorCopy(code, context) : CLIP_SUBMIT_FAILED)
  }

  const { code, message } = errorParts((error ?? {}) as ErrorLike)
  const text = (message ?? '').trim()

  // A raised exception arrives as the message itself, e.g. "not_authorized".
  if (SUBMIT_RAISED_CODES.has(text)) {
    return new Error(clipSubmitErrorCopy(text, context))
  }
  if (SUBMIT_RAISED_CODES.has(code ?? '')) {
    return new Error(clipSubmitErrorCopy(code as string, context))
  }

  return new Error(CLIP_SUBMIT_FAILED)
}

/** The refusal code carried by a mapped submission error, for field-level focus. */
export function clipSubmitErrorCode(error: unknown): string | null {
  if (typeof error === 'string') return error.trim()
  const { code, message } = errorParts((error ?? {}) as ErrorLike)
  const text = (message ?? '').trim()
  if (SUBMIT_RAISED_CODES.has(text)) return text
  if (SUBMIT_RAISED_CODES.has(code ?? '')) return (code as string).trim()
  return null
}

/**
 * Phase 8 stop-campaign copy (docs §15, creator rows).
 *
 * `already_stopped` and `already_closed` never reach this map as errors: the RPC
 * answers them as `ok:true, unchanged:true` envelopes, which the hook handles as
 * quiet successes (no second toast). `validation_error` is likewise handled
 * before the map — the RPC carries its own sentence and field, and that message
 * must appear next to the reason field, not as a generic toast.
 */
export const CLIP_STOP_ERROR_COPY: Record<string, string> = {
  not_authorized: "You can't stop this campaign right now.",
  clip_not_found: 'This participation could not be found.',
  campaign_not_found: 'That campaign no longer exists.',
  invalid_payload: "We couldn't read that participation. Refresh the page and try again.",
}

/** Copy when the stop RPC fails for an unattributable reason. */
export const CLIP_STOP_FAILED = "We couldn't stop this campaign. Please try again."

const STOP_RAISED_CODES = new Set(Object.keys(CLIP_STOP_ERROR_COPY))

/** A reason-too-long field error. The dialog must stay open and show
 *  `message` next to the field rather than closing the dialog as a failure. */
export interface ClipStopFieldError extends Error {
  code: 'validation_error'
  field: string
}

export function clipStopFieldError(message: string, field: string): ClipStopFieldError {
  const error = new Error(message) as ClipStopFieldError
  error.code = 'validation_error'
  error.field = field
  return error
}

/** Maps a failed stop RPC to a creator-facing Error. Raised exceptions (e.g.
 *  `not_authorized`) arrive as the message text; `{ok:false}` payloads as a
 *  bare string — both are probed against the map above. */
export function clipStopError(error: unknown, fallback = CLIP_STOP_FAILED): Error {
  if (typeof error === 'string') {
    const code = error.trim()
    return new Error(STOP_RAISED_CODES.has(code) ? CLIP_STOP_ERROR_COPY[code] : fallback)
  }

  const { code, message } = errorParts((error ?? {}) as ErrorLike)
  const text = (message ?? '').trim()
  const known = CLIP_STOP_ERROR_COPY[code ?? ''] ?? CLIP_STOP_ERROR_COPY[text]
  return new Error(known ?? fallback)
}

/** The stop refusal's code, for the dialog's field-level handling. Returns
 *  'validation_error' for a field error and null when the failure is not a
 *  code-bearing refusal (transport errors return null). */
export function clipStopErrorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'validation_error') {
    return 'validation_error'
  }
  if (typeof error === 'string') return STOP_RAISED_CODES.has(error.trim()) ? error.trim() : null
  const { code, message } = errorParts((error ?? {}) as ErrorLike)
  const text = (message ?? '').trim()
  if (STOP_RAISED_CODES.has(text)) return text
  if (STOP_RAISED_CODES.has(code ?? '')) return (code as string).trim()
  return null
}
