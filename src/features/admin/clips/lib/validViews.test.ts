import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIP_LIMITS } from '../../../../lib/constants'
import {
  clipSourceNoteLength,
  clipViewsChecklistWarning,
  parseClipViews,
  validateClipViews,
} from './validViews'

const MIGRATION = resolve(
  process.cwd(),
  'supabase/migrations/20261006000001_clipping_set_views.sql',
)

function migrationSql(): string {
  return readFileSync(MIGRATION, 'utf8')
}

describe('parseClipViews', () => {
  it.each([
    ['12400', 12400],
    ['12,400', 12400],
    ['1,000,000', 1_000_000],
    ['12 400', 12400],
    ['1_000', 1000],
    ['  87  ', 87],
    ['0', 0],
    ['007', 7],
    ['100000000', 100_000_000],
  ])('reads %s as %i', (raw, expected) => {
    expect(parseClipViews(raw)).toBe(expected)
  })

  it.each([
    [''],
    ['   '],
    ['-1'],
    ['1.5'],
    ['abc'],
    ['1e5'],
    ['12.0'],
    ['+8'],
    ['8 views'],
    ['١٢٣'],
  ])('refuses %j', (raw) => {
    expect(parseClipViews(raw)).toBeNull()
  })

  it('treats null, undefined and an empty field as no figure', () => {
    expect(parseClipViews(null)).toBeNull()
    expect(parseClipViews(undefined)).toBeNull()
    expect(parseClipViews('')).toBeNull()
  })

  it('keeps a figure far beyond the ceiling as a number so the range rule fires', () => {
    // Refusing it as "not a number" would tell the admin their digits are
    // unparseable when the real problem is the size.
    expect(parseClipViews('9999999999')).toBe(9_999_999_999)
  })
})

describe('validateClipViews', () => {
  it('accepts a figure at the ceiling with a valid note', () => {
    const result = validateClipViews({
      valid_views: '100000000',
      source_note: 'Creator studio insights, 12 Oct',
    })
    expect(result).toMatchObject({
      valid: true,
      views: 100_000_000,
      firstInvalid: null,
    })
    expect(result.errors).toEqual({})
  })

  it('accepts zero, which is a real observation rather than a missing figure', () => {
    const result = validateClipViews({ valid_views: '0', source_note: 'Watched it - no views yet' })
    expect(result.valid).toBe(true)
    expect(result.views).toBe(0)
  })

  it('rejects a figure past the ceiling', () => {
    const result = validateClipViews({ valid_views: '100000001', source_note: 'Creator studio insights' })
    expect(result.valid).toBe(false)
    expect(result.errors.valid_views).toMatch(/between 0 and/)
    expect(result.firstInvalid).toBe('valid_views')
  })

  it('rejects a figure that cannot be a count', () => {
    for (const raw of ['-1', '1.5', 'abc', '1e5', '']) {
      const result = validateClipViews({ valid_views: raw, source_note: 'Creator studio insights' })
      expect(result.valid, raw).toBe(false)
      expect(result.errors.valid_views, raw).toBeTruthy()
      expect(result.firstInvalid, raw).toBe('valid_views')
    }
  })

  it('requires a source note of at least the minimum length', () => {
    const result = validateClipViews({ valid_views: '12400', source_note: 'ig' })
    expect(result.valid).toBe(false)
    expect(result.errors.source_note).toMatch(/at least/i)
    expect(result.firstInvalid).toBe('source_note')
  })

  it('trims before measuring, so whitespace-only notes are still too short', () => {
    const result = validateClipViews({ valid_views: '12400', source_note: '   ' })
    expect(result.valid).toBe(false)
    expect(result.errors.source_note).toBeTruthy()
  })

  it('refuses a note over the maximum', () => {
    const result = validateClipViews({
      valid_views: '12400',
      source_note: 'x'.repeat(CLIP_LIMITS.sourceNoteMax + 1),
    })
    expect(result.valid).toBe(false)
    expect(result.errors.source_note).toMatch(/500 characters or fewer/)
  })

  it('reports the figure before the note when both are wrong', () => {
    const result = validateClipViews({ valid_views: 'nope', source_note: 'x' })
    expect(result.firstInvalid).toBe('valid_views')
  })

  it('returns the trimmed note, which is what gets sent', () => {
    const result = validateClipViews({ valid_views: '12400', source_note: '  Insights tab  ' })
    expect(result.note).toBe('Insights tab')
  })
})

describe('clipSourceNoteLength', () => {
  it('measures the trimmed value the counter shows', () => {
    expect(clipSourceNoteLength('  abc  ')).toBe(3)
    expect(clipSourceNoteLength('')).toBe(0)
    expect(clipSourceNoteLength(undefined)).toBe(0)
  })
})

describe('clipViewsChecklistWarning', () => {
  it('stays silent once the checklist passed', () => {
    expect(clipViewsChecklistWarning('passed', 12_400)).toBeNull()
  })

  it('warns on a positive figure with no passing checklist', () => {
    expect(clipViewsChecklistWarning(null, 12_400)).toMatch(/checklist/i)
    expect(clipViewsChecklistWarning('incomplete', 12_400)).toBeTruthy()
    expect(clipViewsChecklistWarning('failed', 12_400)).toBeTruthy()
  })

  it('says nothing about zero, which needs no passing checklist', () => {
    expect(clipViewsChecklistWarning(null, 0)).toBeNull()
    expect(clipViewsChecklistWarning('failed', 0)).toBeNull()
  })
})

describe('parity with admin_clip_set_views', () => {
  const sql = migrationSql()

  it('agrees on the figure ceiling', () => {
    expect(CLIP_LIMITS.validViewsMax).toBe(100_000_000)
    expect(sql).toMatch(/p_valid_views < 0 or p_valid_views > 100000000/)
  })

  it('agrees on the note bounds', () => {
    expect(CLIP_LIMITS.sourceNoteMin).toBe(3)
    expect(CLIP_LIMITS.sourceNoteMax).toBe(500)
    expect(sql).toMatch(/char_length\(v_note\) < 3 or char_length\(v_note\) > 500/)
  })

  it('really does refuse a fractional figure server-side', () => {
    // The `numeric` parameter is what makes this reachable: with an `int`
    // parameter PostgreSQL would round 1.5 to 2 during binding and this branch
    // could never fire.
    expect(sql).toMatch(/p_valid_views <> trunc\(p_valid_views\)/)
    expect(sql).toMatch(/p_valid_views numeric/)
  })

  it('allows 0 to be stored, which the column bound had to be relaxed for', () => {
    expect(sql).toMatch(/valid_views between 0 and 2000000000/)
  })

  it('writes the trail row and the audit row in the same statement block as the update', () => {
    expect(sql).toMatch(/'set_views'/)
    expect(sql).toMatch(/admin_audit\(/)
    expect(sql).toMatch(/'admin\.clip\.set_views'/)
  })
})
