import { describe, expect, it } from 'vitest'
import {
  CLIP_SORT_KEYS,
  clipCampaignHref,
  clipCampaignPageHref,
  clipReviewHref,
  clipSubmissionPageHref,
  parseClipsUrl,
  serializeClipsUrl,
  setClipPage,
  setClipSearch,
  setClipSort,
  setClipStatus,
} from './clipsUrlState'

const parse = (query: string) => parseClipsUrl(new URLSearchParams(query))
const roundTrip = (state: ReturnType<typeof parse>) => parse(serializeClipsUrl(state).toString())
const CAMPAIGN_ID = '3f1a9c2e-7b4d-4a6e-9c11-2d5e8f0a3b7c'
const CLIP_ID = '9b2c7e14-6f31-4a8d-b0e5-3c7d1a9f2e60'

describe('campaign list filters', () => {
  it('reads search, status and page', () => {
    const state = parse('q=launch&status=published&page=2')
    expect(state.q).toBe('launch')
    expect(state.filters.status).toBe('published')
    expect(state.page).toBe(2)
  })

  it('accepts all four campaign statuses and drops anything else', () => {
    for (const status of ['draft', 'published', 'paused', 'closed']) {
      expect(parse(`status=${status}`).filters.status).toBe(status)
    }
    expect(parse('status=nonsense').filters.status).toBeUndefined()
    expect(parse('status=archived').filters.status).toBeUndefined()
  })

  it('never returns a negative page', () => {
    expect(parse('page=-1').page).toBe(0)
    expect(parse('page=nope').page).toBe(0)
    expect(parse('page=0').page).toBe(0)
  })

  it('resets paging when a filter or a search changes', () => {
    expect(setClipStatus(setClipPage(parse(''), 5), 'draft').page).toBe(0)
    expect(setClipSearch(setClipPage(parse(''), 5), 'launch').page).toBe(0)
  })

  it('round-trips the list filters', () => {
    const state = setClipSearch(setClipStatus(parse(''), 'paused'), 'launch')
    const restored = roundTrip(state)
    expect(restored.q).toBe('launch')
    expect(restored.filters.status).toBe('paused')
  })

  it('ignores retired drawer/queue params instead of trusting them', () => {
    // Old bookmarked drawer links land on the list; nothing here reaches an RPC.
    const state = parse(`surface=queue&screen=campaign&id=${CAMPAIGN_ID}&tab=participants`)
    expect(state.q ?? '').toBe('')
    expect(state.page).toBe(0)
    expect(state.sortKey).toBe('title')
  })
})

describe('sort state', () => {
  it('defaults to title ascending', () => {
    const state = parse('')
    expect(state.sortKey).toBe('title')
    expect(state.sortDir).toBe('asc')
  })

  it('round-trips a column and direction', () => {
    const restored = roundTrip(parse('sort=budget_total:desc'))
    expect(restored.sortKey).toBe('budget_total')
    expect(restored.sortDir).toBe('desc')
  })

  it('falls back to the default for an unknown column and treats a missing direction as ascending', () => {
    expect(parse('sort=dropped_table:desc').sortKey).toBe('title')
    expect(parse('sort=status').sortDir).toBe('asc')
    expect(parse('sort=status:sideways').sortDir).toBe('asc')
  })

  it('accepts every declared sort column', () => {
    for (const key of CLIP_SORT_KEYS) {
      expect(roundTrip(parse(`sort=${key}:desc`)).sortKey).toBe(key)
    }
  })

  it('flips direction when the active column is chosen again', () => {
    const first = setClipSort(parse(''), 'status')
    expect(first.sortKey).toBe('status')
    expect(first.sortDir).toBe('asc')
    expect(setClipSort(first, 'status').sortDir).toBe('desc')
    expect(setClipSort(setClipSort(first, 'status'), 'status').sortDir).toBe('asc')
  })

  it('starts ascending when a different column is chosen', () => {
    const onStatusDesc = setClipSort(setClipSort(parse(''), 'status'), 'status')
    expect(setClipSort(onStatusDesc, 'budget_total').sortDir).toBe('asc')
  })

  it('ignores an unknown column rather than clearing the sort', () => {
    const current = setClipSort(parse(''), 'status')
    expect(setClipSort(current, 'not_a_column').sortKey).toBe('status')
  })

  it('resets to page 0 so the admin never lands on an empty page', () => {
    expect(setClipSort(setClipPage(parse(''), 4), 'status').page).toBe(0)
  })
})

describe('detail hrefs', () => {
  it('links a campaign row to its detail page', () => {
    expect(clipCampaignPageHref(CAMPAIGN_ID)).toBe(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
    // Back-compat alias used by the table.
    expect(clipCampaignHref(CAMPAIGN_ID)).toBe(`/admin/clips/campaigns/${CAMPAIGN_ID}`)
  })

  it('links a clip row to its submission page', () => {
    expect(clipSubmissionPageHref(CLIP_ID)).toBe(`/admin/clips/submissions/${CLIP_ID}`)
    // Back-compat alias used by older callers.
    expect(clipReviewHref(CLIP_ID)).toBe(`/admin/clips/submissions/${CLIP_ID}`)
  })
})

describe('serializeClipsUrl', () => {
  it('always pins view=clips so the admin route restores from a link', () => {
    expect(serializeClipsUrl(parse('')).get('view')).toBe('clips')
  })

  it('always emits a sort so the URL is self-describing', () => {
    expect(serializeClipsUrl(parse('')).get('sort')).toBe('title:asc')
  })

  it('never emits retired drawer/queue params', () => {
    const params = serializeClipsUrl(parse(''))
    expect(params.get('surface')).toBeNull()
    expect(params.get('screen')).toBeNull()
    expect(params.get('tab')).toBeNull()
    expect(params.get('cq')).toBeNull()
    expect(params.get('cstatus')).toBeNull()
  })
})

describe('the helpers do not mutate the state they are given', () => {
  it('leaves the input object untouched', () => {
    const before = setClipStatus(parse('q=launch'), 'stopped')
    const snapshot = { ...before }
    setClipPage(before, 7)
    setClipStatus(before, 'active')
    setClipSearch(before, 'other')
    setClipSort(before, 'budget_total')
    expect(before).toEqual(snapshot)
  })
})
