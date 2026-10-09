import { CLIP_LIMITS } from '../../../../lib/constants'

/**
 * The client half of `admin_clip_set_views` (docs/clippingphase.md 8).
 *
 * The server is the authority: every rule below is enforced again in SQL, and
 * the RPC's answer is what actually changes the database. These helpers exist so
 * the admin sees the problem next to the field rather than after a round trip,
 * and so a paste from the insights screen arrives as the number it is.
 *
 * Deliberately NOT shared with a mutation hook: the drawer needs the same rules
 * while the form is still open, before any PIN or mutation is involved.
 */

/** Field vocabulary returned by the RPC's `validation_error` arm. */
export type ClipViewsField = 'valid_views' | 'source_note' | 'checklist'

export interface ClipViewsValidationResult {
  valid: boolean
  /** Whole views, or null when the input cannot be a view count at all. */
  views: number | null
  /** Trimmed note, ready to send. */
  note: string
  errors: Partial<Record<ClipViewsField, string>>
  /** Which field to focus first; null when everything is acceptable. */
  firstInvalid: 'valid_views' | 'source_note' | null
}

/**
 * Turn whatever the admin typed or pasted into a view count, or null.
 *
 * Grouping is stripped rather than rejected - `12,400` and `12 400` both read as
 * twelve thousand four hundred in every insights screen worth copying from, and
 * refusing them would only push the admin into retyping. Everything else is
 * refused outright: a sign, a decimal point, an exponent or a letter means the
 * string is not a count of things, and coercing `1.5` to 1 or `1e5` to 100000
 * would be inventing a number the admin did not see. The refusal arrives as
 * `null` so `validateClipViews` can phrase it once.
 *
 * Length is not checked here: a 12-digit figure parses fine and is then caught
 * by the range rule, which is the true complaint. Only a string that cannot be
 * a number at all, or one so long it overflows to Infinity, comes back null.
 */
export function parseClipViews(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  const text = String(raw).replace(/[\s,_]/g, '')
  if (text === '' || !/^\d+$/.test(text)) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

/**
 * Validate the two inputs the RPC refuses: the figure and the note that says
 * where it came from. Bounds mirror `CLIP_LIMITS.validViewsMax`,
 * `sourceNoteMin` and `sourceNoteMax`, which mirror the SQL.
 */
export function validateClipViews(input: {
  valid_views?: unknown
  source_note?: unknown
}): ClipViewsValidationResult {
  const note = String(input.source_note ?? '').trim()
  const errors: Partial<Record<ClipViewsField, string>> = {}

  const views = parseClipViews(input.valid_views)
  if (views === null) {
    errors.valid_views =
      'Enter a whole number of views — digits only, as the insights screen shows it.'
  } else if (views > CLIP_LIMITS.validViewsMax) {
    errors.valid_views = `Views must be between 0 and ${CLIP_LIMITS.validViewsMax.toLocaleString('en-IN')}.`
  }

  if (note.length < CLIP_LIMITS.sourceNoteMin) {
    errors.source_note = `Write where you saw this number (at least ${CLIP_LIMITS.sourceNoteMin} characters).`
  } else if (note.length > CLIP_LIMITS.sourceNoteMax) {
    errors.source_note = `Keep the source note to ${CLIP_LIMITS.sourceNoteMax} characters or fewer.`
  }

  const firstInvalid =
    errors.valid_views !== undefined
      ? 'valid_views'
      : errors.source_note !== undefined
        ? 'source_note'
        : null

  return {
    valid: firstInvalid === null,
    views,
    note,
    errors,
    firstInvalid,
  }
}

/** The live character count for the note field's counter. */
export function clipSourceNoteLength(raw: unknown): number {
  return String(raw ?? '').trim().length
}

/**
 * Which clips may have their figure corrected.
 *
 * Mirrors `if v_clip.status not in ('pending', 'approved')` in the RPC: a
 * rejected or lapsed clip's history is frozen at the judgement, while an
 * approved one stays editable on purpose - saving recalculates the locked
 * reward server-side, so the creator's locked earnings follow the correction.
 */
export function clipViewsEditable(status: string | null | undefined): boolean {
  return status === 'pending' || status === 'approved'
}

/**
 * What the drawer tells the admin about the checklist gate.
 *
 * The server refuses a positive figure while `checklist_outcome` is not
 * `passed`, and zero is still allowed there because "I watched it and it has no
 * views" is a real observation. Returning the sentence here rather than
 * hard-coding it in the drawer keeps the wording in one place and lets the
 * component show it as a warning while the figure is still being typed instead
 * of after the submit fails.
 */
export function clipViewsChecklistWarning(
  checklistOutcome: string | null | undefined,
  views: number | null,
): string | null {
  if (views === null || views <= 0) return null
  if (checklistOutcome === 'passed') return null
  return 'The verification checklist has not passed yet. Complete it before recording positive views — 0 can be recorded now.'
}
