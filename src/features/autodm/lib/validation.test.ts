import { describe, expect, it } from 'vitest'
import { AUTODM_HANDLE_MAX, AUTODM_NOTE_MAX } from './constants'
import {
  autoDMSubmitErrorMessage,
  isValidInstagramUsername,
  normalizeAutoDMHandle,
  validateAutoDMRequest,
  validateRejectionNote,
} from './validation'

describe('normalizeAutoDMHandle', () => {
  it('mirrors the RPC normalisation: trim, lowercase, strip one leading @', () => {
    expect(normalizeAutoDMHandle('  @Creator  ')).toBe('creator')
    expect(normalizeAutoDMHandle('CREATOR')).toBe('creator')
    expect(normalizeAutoDMHandle('@@creator')).toBe('@creator')
    expect(normalizeAutoDMHandle('')).toBe('')
  })
})

describe('isValidInstagramUsername', () => {
  it('accepts what Instagram allows', () => {
    for (const handle of [
      'bo',
      'bo.thomas',
      'bo_thomas',
      'bo99',
      '_bo',
      '9',
      'b'.repeat(AUTODM_HANDLE_MAX),
    ]) {
      expect(isValidInstagramUsername(handle)).toBe(true)
    }
  })

  it('is case-insensitive and tolerates a leading @, like the RPC', () => {
    expect(isValidInstagramUsername('@Creator_Name')).toBe(true)
    expect(isValidInstagramUsername('  @Creator_Name ')).toBe(true)
  })

  it('rejects characters Instagram never allows', () => {
    for (const handle of ['bo thomas', 'bo-thomas', 'bo@thomas', 'bo/thomas', 'café', 'bo+1', '🙂']) {
      expect(isValidInstagramUsername(handle)).toBe(false)
    }
  })

  it('enforces the 1-30 character bound', () => {
    expect(isValidInstagramUsername('')).toBe(false)
    expect(isValidInstagramUsername('b'.repeat(AUTODM_HANDLE_MAX))).toBe(true)
    expect(isValidInstagramUsername('b'.repeat(AUTODM_HANDLE_MAX + 1))).toBe(false)
  })

  it('enforces the period placement rules', () => {
    expect(isValidInstagramUsername('.bo')).toBe(false)
    expect(isValidInstagramUsername('bo.')).toBe(false)
    expect(isValidInstagramUsername('bo..thomas')).toBe(false)
    expect(isValidInstagramUsername('bo.thomas')).toBe(true)
  })

  it('does not try to verify the account exists — that is the admin review', () => {
    // Shape-valid, almost certainly not a real account. It still passes
    // validation; a human decides at review time.
    expect(isValidInstagramUsername('thisaccountdoesnotexist99')).toBe(true)
  })
})

describe('validateAutoDMRequest', () => {
  it('accepts a plain handle with an optional note', () => {
    expect(validateAutoDMRequest('creator', '')).toEqual({
      handleError: null,
      noteError: null,
      isValid: true,
    })
  })

  it('validates the normalised handle, so a leading @ does not break length', () => {
    expect(validateAutoDMRequest('@ab', '').isValid).toBe(true)
    expect(validateAutoDMRequest('@' + 'a'.repeat(AUTODM_HANDLE_MAX), '').isValid).toBe(true)
    expect(validateAutoDMRequest('@' + 'a'.repeat(AUTODM_HANDLE_MAX + 1), '').handleError).toMatch(
      /1–30 characters/,
    )
  })

  it('requires a handle', () => {
    expect(validateAutoDMRequest('@', '').handleError).toBe('Enter your Instagram username.')
  })

  it('names the actual rule that failed', () => {
    expect(validateAutoDMRequest('my handle', '').handleError).toMatch(/lowercase letters, numbers/)
    expect(validateAutoDMRequest('my-handle', '').handleError).toMatch(/lowercase letters, numbers/)
    expect(validateAutoDMRequest('.handle', '').handleError).toMatch(/start or end with a period/)
    expect(validateAutoDMRequest('a..b', '').handleError).toMatch(/two periods in a row/)
  })

  it('bounds the note and ignores surrounding whitespace', () => {
    expect(validateAutoDMRequest('creator', 'x'.repeat(AUTODM_NOTE_MAX + 1)).isValid).toBe(false)
    expect(validateAutoDMRequest('creator', `  ${'x'.repeat(AUTODM_NOTE_MAX)}  `).isValid).toBe(true)
  })
})

describe('validateRejectionNote', () => {
  it('matches the database floor of 8 non-space characters', () => {
    expect(validateRejectionNote('   ')).toMatch(/Give the creator a reason/)
    expect(validateRejectionNote('short')).toMatch(/at least 8 characters/)
    expect(validateRejectionNote('   short   ')).toMatch(/at least 8 characters/)
    expect(validateRejectionNote('verify your account')).toBeNull()
  })
})

describe('autoDMSubmitErrorMessage', () => {
  it('maps every RPC code the UI understands', () => {
    expect(autoDMSubmitErrorMessage('handle_required')).toBe('Enter your Instagram username.')
    expect(autoDMSubmitErrorMessage('handle_length')).toMatch(/1–30 characters/)
    expect(autoDMSubmitErrorMessage('handle_invalid')).toMatch(/lowercase letters, numbers/)
    expect(autoDMSubmitErrorMessage('note_too_long')).toMatch(/under 500 characters/)
    expect(autoDMSubmitErrorMessage('already_approved')).toMatch(/already has AutoDM access/)
    expect(autoDMSubmitErrorMessage('request_pending')).toMatch(/under review/)
  })

  it('returns null for unknown codes so the form can show generic copy', () => {
    expect(autoDMSubmitErrorMessage('future_code' as never)).toBeNull()
  })
})