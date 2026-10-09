import { describe, expect, it } from 'vitest'
import { clipRpcError } from './errors'
import {
  CLIP_CODE_OBLIGATION_COPY,
  CLIP_JOIN_ERROR_COPY,
  CLIP_JOIN_REASON_META,
  CLIP_PLATFORM_LABELS,
  CLIP_PARTICIPATION_STATUS_META,
  PARTICIPATION_STATUS_OPTIONS,
  CLIP_DUPLICATE_CODE_ERROR_COPY,
  clipBudgetRemaining,
  clipBudgetShare,
  clipJoinReasonLabel,
  clipParticipationStatusMeta,
  clipPlatformLabel,
  clipPlatformSummary,
  committedFromRemaining,
  isDuplicateCodeError,
} from './clipMeta'

describe('clipParticipationStatusMeta', () => {
  it('uses the docs labels for every Phase 1 participation status', () => {
    expect(clipParticipationStatusMeta('active').label).toBe('Active')
    expect(clipParticipationStatusMeta('stopped').label).toBe('Stopped')
    expect(clipParticipationStatusMeta('removed_by_admin').label).toBe('Removed')
    expect(clipParticipationStatusMeta('completed').label).toBe('Completed')
  })

  it('reads Paused only while the participation itself is active', () => {
    expect(clipParticipationStatusMeta('active', 'paused').label).toBe('Paused')
    expect(clipParticipationStatusMeta('active', 'closed').label).toBe('Paused')
  })

  it('does not overwrite a settled status because the campaign is also paused', () => {
    expect(clipParticipationStatusMeta('stopped', 'paused').label).toBe('Stopped')
    expect(clipParticipationStatusMeta('removed_by_admin', 'paused').label).toBe('Removed')
    expect(clipParticipationStatusMeta('completed', 'closed').label).toBe('Completed')
  })

  it('leaves an active participation inside a published campaign alone', () => {
    expect(clipParticipationStatusMeta('active', 'published').label).toBe('Active')
    expect(clipParticipationStatusMeta('active', 'draft').label).toBe('Active')
  })

  it('covers every status in the status filter with a label', () => {
    for (const option of PARTICIPATION_STATUS_OPTIONS) {
      if (option.value === '') continue
      expect(CLIP_PARTICIPATION_STATUS_META[option.value as keyof typeof CLIP_PARTICIPATION_STATUS_META]).toBeDefined()
    }
  })
})

describe('clipJoinReasonLabel', () => {
  it('renders a fixed label for every join reason', () => {
    expect(clipJoinReasonLabel('already_joined')).toBe('Already joined')
    expect(clipJoinReasonLabel('ended')).toMatch(/^Ended .*awaiting close$/)
    expect(clipJoinReasonLabel('campaign_full')).toBe('Full')
  })

  it('dates a future start and degrades safely when the date is missing', () => {
    expect(clipJoinReasonLabel('starts_on', '2030-10-12T00:00:00Z')).toMatch(/^Starts on /)
    expect(clipJoinReasonLabel('starts_on', null)).toBe('Starts soon')
    expect(clipJoinReasonLabel('starts_on')).toBe('Starts soon')
  })

  it('keeps a tone for every reason so a badge always has a colour', () => {
    for (const reason of Object.keys(CLIP_JOIN_REASON_META) as (keyof typeof CLIP_JOIN_REASON_META)[]) {
      expect(CLIP_JOIN_REASON_META[reason].tone).toBeTruthy()
    }
  })
})

describe('CLIP_JOIN_ERROR_COPY', () => {
  it('maps every documented RPC refusal to creator-facing copy', () => {
    for (const code of [
      'not_authorized',
      'campaign_not_found',
      'campaign_not_open',
      'campaign_full',
      'code_generation_failed',
    ]) {
      expect(CLIP_JOIN_ERROR_COPY[code]).toBeTruthy()
    }
  })

  it('never leaks a raw SQL or PostgREST code to the creator', () => {
    for (const copy of Object.values(CLIP_JOIN_ERROR_COPY)) {
      expect(copy).not.toMatch(/PGRST|SQLSTATE|relation|pg_/i)
    }
  })
})

describe('duplicate code handling', () => {
  it('only treats an actual unique-violation as a duplicate', () => {
    expect(isDuplicateCodeError({ code: '23505' })).toBe(true)
    expect(isDuplicateCodeError({ code: 'P0001' })).toBe(false)
    expect(isDuplicateCodeError(null)).toBe(false)
    expect(isDuplicateCodeError('23505')).toBe(false)
  })

  it('tells the creator to try again rather than surfacing the constraint name', () => {
    // The mapping lives in clipRpcError, which every join failure goes through,
    // so this is asserted on the real path rather than a side helper.
    expect(clipRpcError({ code: '23505', message: 'duplicate key value' }).message).toBe(
      CLIP_DUPLICATE_CODE_ERROR_COPY,
    )
    expect(clipRpcError({ code: 'P0001', message: 'something else' }).message).not.toBe(
      CLIP_DUPLICATE_CODE_ERROR_COPY,
    )
  })
})

describe('CLIP_CODE_OBLIGATION_COPY', () => {
  it('states the fingerprint obligation and the no-edit guarantee', () => {
    expect(CLIP_CODE_OBLIGATION_COPY).toMatch(/caption or description/i)
    expect(CLIP_CODE_OBLIGATION_COPY).toMatch(/never edits/i)
  })
})

describe('platform labels', () => {
  it('labels every platform the Phase 1 constraint allows', () => {
    expect(Object.keys(CLIP_PLATFORM_LABELS).sort()).toEqual(['instagram', 'tiktok', 'youtube'])
    expect(clipPlatformLabel('youtube')).toBe('YouTube Shorts')
  })

  it('joins up to the limit and collapses the rest', () => {
    expect(clipPlatformSummary(['instagram', 'tiktok'])).toBe('Instagram Reels + TikTok')
    expect(clipPlatformSummary(['instagram', 'youtube', 'tiktok'])).toBe('Instagram Reels + YouTube Shorts +1')
  })

  it('handles an empty or missing list without a stray separator', () => {
    expect(clipPlatformSummary([])).toBe('None selected')
    expect(clipPlatformSummary(null)).toBe('None selected')
    expect(clipPlatformSummary(undefined)).toBe('None selected')
  })
})

describe('budget maths', () => {
  it('reports a share as a clamped percentage', () => {
    expect(clipBudgetShare(50, 100)).toBe(50)
    expect(clipBudgetShare(0, 100)).toBe(0)
    expect(clipBudgetShare(150, 100)).toBe(100)
    expect(clipBudgetShare(0, 0)).toBe(0)
    expect(clipBudgetShare(null, undefined)).toBe(0)
  })

  it('never reports a negative remaining amount', () => {
    expect(clipBudgetRemaining(30, 100)).toBe(70)
    expect(clipBudgetRemaining(120, 100)).toBe(0)
    expect(clipBudgetRemaining(0, 0)).toBe(0)
  })

  it('derives committed from the server total and remaining figures', () => {
    expect(committedFromRemaining(100, 40)).toBe(60)
    expect(committedFromRemaining(100, 100)).toBe(0)
    expect(committedFromRemaining(100, 140)).toBe(0)
    expect(committedFromRemaining(null, null)).toBe(0)
  })

  it('keeps committed + remaining equal to the total', () => {
    const total = 250_000
    const remaining = 187_500
    expect(committedFromRemaining(total, remaining) + remaining).toBe(total)
  })
})
