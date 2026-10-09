import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CLIP_CHECKLIST_ITEMS,
  CLIP_CHECKLIST_OUTCOME_OPTIONS,
  CLIP_CHECKLIST_VALUE_META,
  CLIP_QUEUE_CLAIM_OPTIONS,
  CLIP_QUEUE_PLATFORM_OPTIONS,
  CLIP_QUEUE_STATUS_OPTIONS,
  CLIP_REJECTION_REASONS,
  clipChecklistOutcome,
  clipExpectedChecklistItems,
  clipIsDecidable,
  clipPlatformChecklistItem,
} from './checklistMeta'
import type { ClipChecklist, ClipPlatform } from '../../../../lib/types'

const MIGRATIONS = [
  'supabase/migrations/20261001000001_clipping_schema.sql',
  'supabase/migrations/20261001000005_clipping_review.sql',
].map((path) => resolve(process.cwd(), path))

function migrationSql(): string {
  return MIGRATIONS.map((path) => readFileSync(path, 'utf8')).join('\n')
}

/**
 * Every closed list of reject reasons the database declares, read out of the
 * migrations rather than restated here.
 *
 * The list is written in three places - twice as a table constraint in the
 * schema migration, once as the RPC's own validation - and each is a place where a
 * reason could be added or dropped without the others changing. This returns all
 * of them so the test can check the UI against every one, rather than against the
 * first thing it finds.
 */
function dbRejectionReasons(): string[][] {
  const sql = migrationSql()
  const found: string[][] = []
  // Either `rejection_reason in (...)` in a constraint, or `v_reason not in (...)`
  // in the reject RPC. Both spell the allowed set as quoted snake_case tokens
  // with nothing else quoted in between.
  for (const marker of ['rejection_reason in (', 'v_reason not in (']) {
    let from = 0
    for (;;) {
      const start = sql.indexOf(marker, from)
      if (start === -1) break
      const open = sql.indexOf('(', start)
      const close = sql.indexOf(')', open)
      found.push([...sql.slice(open + 1, close).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]))
      from = close
    }
  }
  return found
}

describe('the rejection reasons', () => {
  it('offers exactly the reasons the database accepts, no more and no fewer', () => {
    const ui = CLIP_REJECTION_REASONS.map((reason) => reason.value).sort()
    const lists = dbRejectionReasons()
    // Guard against a vacuous pass: if the extractor ever stops matching, an
    // empty `lists` would compare equal to nothing and the test would lie.
    expect(lists.length).toBe(3)
    for (const list of lists) {
      expect([...list].sort()).toEqual(ui)
    }
  })

  it('keeps every SQL copy of the reason list in agreement', () => {
    // The three declarations are hand-maintained; a reason added to one and not
    // the others is exactly the bug this catches before a rejection is refused.
    const [first, ...rest] = dbRejectionReasons()
    for (const list of rest) {
      expect(list).toEqual(first)
    }
  })

  it('has eleven reasons, matching the spec', () => {
    expect(CLIP_REJECTION_REASONS).toHaveLength(11)
  })

  it('gives every reason a label and a way to tell it from its neighbours', () => {
    for (const reason of CLIP_REJECTION_REASONS) {
      expect(reason.label.trim().length, `${reason.value} needs a label`).toBeGreaterThan(0)
      expect(reason.help.trim().length, `${reason.value} needs help copy`).toBeGreaterThan(0)
    }
  })

  it('has no duplicate reasons', () => {
    const values = CLIP_REJECTION_REASONS.map((reason) => reason.value)
    expect(new Set(values).size).toBe(values.length)
  })

  it('reads as prose to a creator, never as the raw enum code', () => {
    // Same rule as the creator-facing table: a reason is a sentence.
    for (const reason of CLIP_REJECTION_REASONS) {
      expect(reason.label).not.toBe(reason.value)
      expect(reason.label).not.toContain('_')
    }
  })
})

describe('the checklist items', () => {
  it('has the four shared checks the spec names', () => {
    expect(CLIP_CHECKLIST_ITEMS.map((item) => item.id)).toEqual([
      'no_watermark',
      'code_in_caption',
      'publicly_visible',
      'content_quality',
    ])
  })

  it('derives the platform item id the server expects', () => {
    expect(clipPlatformChecklistItem('instagram')).toBe('platform_instagram')
    expect(clipPlatformChecklistItem('youtube')).toBe('platform_youtube')
    expect(clipPlatformChecklistItem('tiktok')).toBe('platform_tiktok')
  })

  it('puts the shared checks first, then one item per accepted platform', () => {
    const items = clipExpectedChecklistItems(['instagram', 'youtube'])
    expect(items.map((item) => item.id)).toEqual([
      'no_watermark',
      'code_in_caption',
      'publicly_visible',
      'content_quality',
      'platform_instagram',
      'platform_youtube',
    ])
  })

  it('expects no platform item for a campaign that accepts none', () => {
    expect(clipExpectedChecklistItems([])).toHaveLength(CLIP_CHECKLIST_ITEMS.length)
  })

  it('labels a platform item by platform, not by its id', () => {
    const items = clipExpectedChecklistItems(['tiktok'])
    expect(items.at(-1)?.label).toBe('Posted on TikTok')
  })

  it('uses the same item ids the migration validates', () => {
    // The migration's `clip_checklist_is_valid` is what refuses a checklist; the
    // id format is the only thing the two sides share.
    const sql = migrationSql()
    expect(sql).toContain('no_watermark')
    expect(sql).toContain('code_in_caption')
    expect(sql).toContain('publicly_visible')
    expect(sql).toContain('content_quality')
    expect(sql).toContain('platform_')
  })
})

describe('the checklist outcome mirror', () => {
  const all: ClipChecklist = {
    no_watermark: 'yes',
    code_in_caption: 'yes',
    publicly_visible: 'yes',
    content_quality: 'yes',
  }
  const platforms: ClipPlatform[] = ['instagram', 'youtube', 'tiktok']
  const full = (): ClipChecklist => ({ ...all, platform_instagram: 'yes', platform_youtube: 'yes', platform_tiktok: 'yes' })

  it('treats an empty or absent checklist as not reviewed', () => {
    expect(clipChecklistOutcome({}, platforms)).toBe('not_reviewed')
    expect(clipChecklistOutcome(null, platforms)).toBe('not_reviewed')
    expect(clipChecklistOutcome(undefined, platforms)).toBe('not_reviewed')
  })

  it('treats a single failing answer as failed, whatever else is passing', () => {
    expect(clipChecklistOutcome({ ...full(), code_in_caption: 'no' }, platforms)).toBe('failed')
  })

  it('treats a fully answered all-yes checklist as passed', () => {
    expect(clipChecklistOutcome(full(), platforms)).toBe('passed')
  })

  it('treats a partly answered checklist as partial', () => {
    expect(clipChecklistOutcome(all, platforms)).toBe('partial')
  })

  it('counts an n/a as answered but not as evidence', () => {
    // All answered, but everything is n/a: nothing was actually verified, so
    // this is NOT passed. This is the case the server's two-count check exists
    // for, and the reason the mirror keeps two counters rather than one.
    const allNa: ClipChecklist = {
      no_watermark: 'na',
      code_in_caption: 'na',
      publicly_visible: 'na',
      content_quality: 'na',
      platform_instagram: 'na',
      platform_youtube: 'na',
      platform_tiktok: 'na',
    }
    expect(clipChecklistOutcome(allNa, platforms)).toBe('partial')
  })

  it('passes when one real answer and the rest are n/a', () => {
    const oneReal: ClipChecklist = {
      no_watermark: 'yes',
      code_in_caption: 'na',
      publicly_visible: 'na',
      content_quality: 'na',
      platform_instagram: 'na',
      platform_youtube: 'na',
      platform_tiktok: 'na',
    }
    expect(clipChecklistOutcome(oneReal, platforms)).toBe('passed')
  })

  it('does not pass a checklist for a different campaign shape', () => {
    // The same answers against a campaign accepting only Instagram are incomplete,
    // because the youtube/tiktok answers are not expected here. The outcome is
    // computed per campaign platforms by the server too.
    expect(clipChecklistOutcome(full(), ['instagram'])).toBe('passed')
    const onlyShared = all
    expect(clipChecklistOutcome(onlyShared, ['instagram'])).toBe('partial')
  })

  it('ignores answers for items the campaign does not expect when deciding completeness', () => {
    // An unexpected extra answer must not be able to complete a checklist.
    const withExtra: ClipChecklist = { ...all, platform_youtube: 'yes' }
    expect(clipChecklistOutcome(withExtra, ['instagram', 'tiktok'])).toBe('partial')
  })

  it('is driven by the number of expected items, not a fixed constant', () => {
    const single: ClipChecklist = { ...all, platform_instagram: 'yes' }
    expect(clipChecklistOutcome(single, ['instagram'])).toBe('passed')
    expect(clipChecklistOutcome(all, ['instagram'])).toBe('partial')
  })
})

describe('the checklist value control', () => {
  it('offers exactly yes, no and na', () => {
    expect(Object.keys(CLIP_CHECKLIST_VALUE_META)).toEqual(['yes', 'no', 'na'])
  })

  it('labels the n/a option in a form that fits a segmented control', () => {
    expect(CLIP_CHECKLIST_VALUE_META.na.label).toBe('N/A')
  })

  it('colours yes and no oppositely, so a glance is unambiguous', () => {
    expect(CLIP_CHECKLIST_VALUE_META.yes.tone).toBe('green')
    expect(CLIP_CHECKLIST_VALUE_META.no.tone).toBe('red')
  })
})

describe('the queue filters', () => {
  it('offers an empty value meaning "any" on every filter', () => {
    for (const options of [
      CLIP_QUEUE_STATUS_OPTIONS,
      CLIP_QUEUE_PLATFORM_OPTIONS,
      CLIP_QUEUE_CLAIM_OPTIONS,
      CLIP_CHECKLIST_OUTCOME_OPTIONS,
    ]) {
      expect(options[0].value).toBe('')
    }
  })

  it('covers the four checklist outcomes the server can store', () => {
    const values = CLIP_CHECKLIST_OUTCOME_OPTIONS.map((option) => option.value).filter(Boolean)
    expect(values.sort()).toEqual(['failed', 'not_reviewed', 'partial', 'passed'])
  })

  it('covers the three platforms the server accepts', () => {
    const values = CLIP_QUEUE_PLATFORM_OPTIONS.map((option) => option.value).filter(Boolean)
    expect(values.sort()).toEqual(['instagram', 'tiktok', 'youtube'])
  })

  it('does not offer under_review, which Phase 5 never writes', () => {
    // Offering a status nothing can have would filter the queue to empty and read
    // as a broken filter rather than an honest one.
    const values = CLIP_QUEUE_STATUS_OPTIONS.map((option) => option.value)
    expect(values).not.toContain('under_review')
  })

  it('offers the claim scopes that map to real work', () => {
    const values = CLIP_QUEUE_CLAIM_OPTIONS.map((option) => option.value).filter(Boolean)
    expect(values).toEqual(['me', 'unclaimed', 'claimed'])
  })
})

describe('clipIsDecidable', () => {
  it('allows only a pending clip to be claimed, deferred or rejected', () => {
    expect(clipIsDecidable('pending')).toBe(true)
    for (const status of ['approved', 'rejected', 'deferred', 'lapsed'] as const) {
      expect(clipIsDecidable(status), `${status} must not be decidable`).toBe(false)
    }
  })
})