import {
  AUTODM_HANDLE_ALLOWED,
  AUTODM_HANDLE_MAX,
  AUTODM_HANDLE_MIN,
  AUTODM_NOTE_MAX,
  AUTODM_REJECTION_NOTE_MIN,
} from './constants'
import type { AutoDMSubmitError } from './types'

/** Strip a leading @, trim and lowercase — the same normalisation the RPC
 *  applies, so the preview matches exactly what gets stored. */
export function normalizeAutoDMHandle(value: string): string {
  const trimmed = value.trim().toLowerCase()
  return trimmed.startsWith('@') ? trimmed.slice(1).trim() : trimmed
}

/**
 * Instagram's real username rules: 1–30 characters of lowercase letters,
 * numbers, underscores and periods, no leading or trailing period, and no
 * doubled period. Run against the *normalised* handle, so this is exactly what
 * the database will see.
 *
 * This checks that the string could BE an Instagram username, not that the
 * account exists — Instagram has no public existence check and a request for a
 * handle that turns out not to be theirs is precisely what the admin reviews.
 */
export function isValidInstagramUsername(value: string): boolean {
  const handle = normalizeAutoDMHandle(value)
  if (handle.length < AUTODM_HANDLE_MIN || handle.length > AUTODM_HANDLE_MAX) return false
  if (!AUTODM_HANDLE_ALLOWED.test(handle)) return false
  if (handle.startsWith('.') || handle.endsWith('.')) return false
  if (handle.includes('..')) return false
  return true
}

export interface AutoDMRequestValidation {
  handleError: string | null
  noteError: string | null
  isValid: boolean
}

/** Mirrors the autodm_requests_* check constraints so the creator gets inline
 *  feedback before a round trip. The database remains the authority. */
export function validateAutoDMRequest(handle: string, note: string): AutoDMRequestValidation {
  const normalized = normalizeAutoDMHandle(handle)
  let handleError: string | null = null

  if (normalized === '') {
    handleError = 'Enter your Instagram username.'
  } else if (normalized.length < AUTODM_HANDLE_MIN || normalized.length > AUTODM_HANDLE_MAX) {
    handleError = `Instagram usernames are ${AUTODM_HANDLE_MIN}–${AUTODM_HANDLE_MAX} characters.`
  } else if (!AUTODM_HANDLE_ALLOWED.test(normalized)) {
    handleError = 'Use only lowercase letters, numbers, underscores and periods.'
  } else if (normalized.startsWith('.') || normalized.endsWith('.')) {
    handleError = 'Instagram usernames cannot start or end with a period.'
  } else if (normalized.includes('..')) {
    handleError = 'Instagram usernames cannot contain two periods in a row.'
  }

  const trimmedNote = note.trim()
  const noteError =
    trimmedNote.length > AUTODM_NOTE_MAX ? `Keep your note under ${AUTODM_NOTE_MAX} characters.` : null

  return {
    handleError,
    noteError,
    isValid: handleError === null && noteError === null,
  }
}

/** Validate an admin's rejection reason against the same floor the database
 *  constraint enforces (8 non-space characters). */
export function validateRejectionNote(note: string): string | null {
  const trimmed = note.trim()
  if (trimmed === '') return 'Give the creator a reason so they know what to fix.'
  if (trimmed.length < AUTODM_REJECTION_NOTE_MIN) {
    return `Write at least ${AUTODM_REJECTION_NOTE_MIN} characters so the reason is meaningful.`
  }
  return null
}

/** Map a submit error code to field-level copy. Codes not handled here fall
 *  through to the generic form-level error. */
export function autoDMSubmitErrorMessage(error: AutoDMSubmitError): string | null {
  switch (error) {
    case 'handle_required':
      return 'Enter your Instagram username.'
    case 'handle_length':
      return `Instagram usernames are ${AUTODM_HANDLE_MIN}–${AUTODM_HANDLE_MAX} characters.`
    case 'handle_invalid':
      return 'Use only lowercase letters, numbers, underscores and periods.'
    case 'note_too_long':
      return `Keep your note under ${AUTODM_NOTE_MAX} characters.`
    case 'already_approved':
      return 'Your account already has AutoDM access.'
    case 'request_pending':
      return 'You already have a request under review — we will be in touch.'
    default:
      return null
  }
}