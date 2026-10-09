import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLIP_TABS,
  closeClipDetail,
  openClipCampaignDetail,
  openClipSubmissionDetail,
  parseClipsUrl,
  serializeClipsUrl,
  setClipPage,
  setClipSearch,
  setClipStatus,
  setClipTab,
} from './clipsUrlState'

const parse = (query: string) => parseClipsUrl(new URLSearchParams(query))

const CAMPAIGN_ID = '11111111-2222-4333-8444-555555555555'
const CLIP_ID = '99999999-8888-4777-8666-555555555555'

describe('parseClipsUrl', () => {
  it('defaults to the browse tab so /dashboard?view=clips works with no tab', () => {
    expect(parse('').tab).toBe('browse')
  })

  it('accepts each of the three documented tabs', () => {
    expect(parse('tab=browse').tab).toBe('browse')
    expect(parse('tab=mine').tab).toBe('mine')
    expect(parse('tab=clips').tab).toBe('clips')
  })

  it('falls back to browse for an unknown or blank tab instead of trusting it', () => {
    expect(parse('tab=payments').tab).toBe('browse')
    expect(parse('tab=%20%20').tab).toBe('browse')
    expect(parse('tab=').tab).toBe('browse')
  })

  it('reads a participation status filter and drops an unrecognised one', () => {
    expect(parse('tab=mine&status=stopped').filters.status).toBe('stopped')
    expect(parse('tab=mine&status=removed_by_admin').filters.status).toBe('removed_by_admin')
    expect(parse('tab=mine&status=completed').filters.status).toBe('completed')
    expect(parse('tab=mine&status=active').filters.status).toBe('active')
    expect(parse('tab=mine&status=pending').filters.status).toBeUndefined()
    expect(parse('tab=mine&status=').filters.status).toBeUndefined()
  })

  it('never returns a negative page', () => {
    expect(parse('page=-4').page).toBe(0)
    expect(parse('page=2').page).toBe(2)
    expect(parse('page=abc').page).toBe(0)
  })
})

describe('serializeClipsUrl', () => {
  it('round-trips the tab through parse', () => {
    for (const tab of CLIP_TABS) {
      const state = setClipTab(parse(''), tab.value)
      expect(parse(serializeClipsUrl(state).toString()).tab).toBe(tab.value)
    }
  })

  it('always pins view=clips so the route can be restored from a link', () => {
    expect(serializeClipsUrl(parse('')).get('view')).toBe('clips')
  })

  it('always emits the tab so the URL is self-describing', () => {
    expect(serializeClipsUrl(parse('')).get('tab')).toBe('browse')
  })

  it('round-trips the status filter and the page', () => {
    const state = setClipPage(setClipStatus(parse(''), 'stopped'), 3)
    const restored = parse(serializeClipsUrl(state).toString())
    expect(restored.filters.status).toBe('stopped')
    expect(restored.page).toBe(3)
  })
})

describe('setClipTab', () => {
  it('resets paging so switching tabs never lands on an empty page', () => {
    expect(setClipTab(setClipPage(parse(''), 4), 'mine').page).toBe(0)
  })

  it('keeps the status filter so the tab switch is not destructive', () => {
    const next = setClipTab(setClipStatus(parse(''), 'stopped'), 'mine')
    expect(next.tab).toBe('mine')
    expect(next.filters.status).toBe('stopped')
  })

  it('keeps a search term so the tab switch is not destructive', () => {
    const next = setClipTab(setClipSearch(parse(''), 'launch'), 'mine')
    expect(next.q).toBe('launch')
  })
})

describe('setClipStatus', () => {
  it('clears the filter when given a blank value', () => {
    expect(setClipStatus(setClipStatus(parse(''), 'stopped'), '').filters.status).toBeUndefined()
  })
})

describe('CLIP_TABS', () => {
  it('exposes exactly the three tabs in the documented order', () => {
    expect(CLIP_TABS.map((t) => t.value)).toEqual(['browse', 'mine', 'clips'])
    expect(CLIP_TABS.map((t) => t.label)).toEqual(['Browse', 'My campaigns', 'My clips'])
  })
})

describe('no side effects on the URL helpers', () => {
  beforeEach(() => vi.restoreAllMocks())
  afterEach(() => vi.restoreAllMocks())

  it('never mutates the state it is given', () => {
    const before = setClipStatus(parse('q=launch'), 'stopped')
    const snapshot = { ...before }
    setClipTab(before, 'mine')
    setClipPage(before, 7)
    setClipStatus(before, 'active')
    expect(before).toEqual(snapshot)
  })
})

describe('detail screens (campaign / clip params)', () => {
  it('reads a campaign id and a clip id when both are valid UUIDs', () => {
    expect(parse(`campaign=${CAMPAIGN_ID}`).campaign).toBe(CAMPAIGN_ID)
    expect(parse(`clip=${CLIP_ID}`).clip).toBe(CLIP_ID)
  })

  it('drops a malformed id so it can never reach an RPC', () => {
    expect(parse('campaign=not-a-uuid').campaign).toBeNull()
    expect(parse('clip=camp-1').clip).toBeNull()
    expect(parse('campaign=').campaign).toBeNull()
    // A SQL-ish payload must not survive the UUID shape check either.
    expect(parse("campaign=' or 1=1--").campaign).toBeNull()
  })

  it('normalises case and surrounding whitespace, so a pasted id works', () => {
    expect(parse(`campaign= ${CAMPAIGN_ID.toUpperCase()} `).campaign).toBe(CAMPAIGN_ID)
  })

  it('lets the campaign win when both params validate, dropping the clip id', () => {
    const state = parse(`campaign=${CAMPAIGN_ID}&clip=${CLIP_ID}`)
    expect(state.campaign).toBe(CAMPAIGN_ID)
    expect(state.clip).toBeNull()
    expect(serializeClipsUrl(state).get('clip')).toBeNull()
  })

  it('round-trips each detail param through serialize', () => {
    const opened = openClipCampaignDetail(parse('tab=mine&status=stopped'), CAMPAIGN_ID)
    const restored = parse(serializeClipsUrl(opened).toString())
    expect(restored.campaign).toBe(CAMPAIGN_ID)
    expect(restored.tab).toBe('mine')
    expect(restored.filters.status).toBe('stopped')

    const clipOpened = openClipSubmissionDetail(parse('tab=clips'), CLIP_ID)
    expect(parse(serializeClipsUrl(clipOpened).toString()).clip).toBe(CLIP_ID)
  })

  it('keeps the tab and filters while a detail screen is open, so Back restores them', () => {
    const state = setClipStatus(openClipCampaignDetail(parse('tab=mine'), CAMPAIGN_ID), 'stopped')
    expect(state.campaign).toBe(CAMPAIGN_ID)
    expect(state.tab).toBe('mine')
    expect(state.filters.status).toBe('stopped')
    expect(state.page).toBe(0)
  })

  it('opens one detail screen at a time — opening the clip closes the campaign', () => {
    const both = openClipSubmissionDetail(openClipCampaignDetail(parse(''), CAMPAIGN_ID), CLIP_ID)
    expect(both.campaign).toBeNull()
    expect(both.clip).toBe(CLIP_ID)
  })

  it('treats a malformed id as a no-op rather than clearing the open screen', () => {
    const open = openClipCampaignDetail(parse(''), CAMPAIGN_ID)
    expect(openClipCampaignDetail(open, 'bogus')).toBe(open)
    expect(openClipSubmissionDetail(open, '')).toBe(open)
  })

  it('closes whichever screen is open and is a no-op when none is', () => {
    const open = openClipSubmissionDetail(parse('tab=clips'), CLIP_ID)
    expect(closeClipDetail(open).clip).toBeNull()

    const list = parse('tab=browse')
    expect(closeClipDetail(list)).toBe(list)
  })

  it('drops both params on parse even when they are individually valid', () => {
    // Serialization can never write both, but a hand-edited URL might; the
    // campaign arm must still be the only one that renders.
    const state = parse(`clip=${CLIP_ID}&campaign=${CAMPAIGN_ID}`)
    const reserialized = serializeClipsUrl(state)
    expect(reserialized.getAll('clip')).toEqual([])
    expect(reserialized.getAll('campaign')).toEqual([CAMPAIGN_ID])
  })

  it('keeps searching and paging from closing an open detail screen', () => {
    const open = openClipCampaignDetail(parse('tab=mine'), CAMPAIGN_ID)
    expect(setClipSearch(open, 'diwali').campaign).toBe(CAMPAIGN_ID)
    expect(setClipPage(open, 2).campaign).toBe(CAMPAIGN_ID)
    expect(setClipStatus(open, 'stopped').campaign).toBe(CAMPAIGN_ID)
  })
})
