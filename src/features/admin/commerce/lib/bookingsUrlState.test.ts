import { describe, expect, it } from 'vitest'
import {
  bookingsRangeToIso,
  parseBookingsListUrl,
  serializeBookingsListUrl,
  setBookingsCreator,
  setBookingsPage,
  setBookingsScope,
  setBookingsSearch,
  setBookingsSlot,
  setBookingsStatus,
} from './bookingsUrlState'

function params(qs: string): URLSearchParams {
  return new URLSearchParams(qs)
}

describe('bookings ledger URL state', () => {
  it('parses defaults for an empty query string', () => {
    expect(parseBookingsListUrl(params(''))).toEqual({
      q: undefined,
      page: 0,
      filters: {},
      scope: '',
      slot: '',
      creator: '',
    })
  })

  it('parses search, status, scope, slot, creator and page', () => {
    const state = parseBookingsListUrl(
      params('q=bk_456&status=confirmed&scope=upcoming&slot=slot_unavailable&creator=priya&page=1'),
    )
    expect(state).toEqual({
      q: 'bk_456',
      page: 1,
      filters: { status: 'confirmed', scope: 'upcoming', slot: 'slot_unavailable' },
      scope: 'upcoming',
      slot: 'slot_unavailable',
      creator: 'priya',
    })
  })

  it('drops unknown scope and slot values so stale links stay safe', () => {
    const state = parseBookingsListUrl(params('scope=soon&slot=bogus&status=cancelled'))
    expect(state.filters).toEqual({ status: 'cancelled' })
    expect(state.scope).toBe('')
    expect(state.slot).toBe('')
  })

  it('round-trips parse(serialize(state)) === state', () => {
    const state = {
      q: 'bk_9',
      page: 2,
      filters: { status: 'completed', scope: 'past', slot: 'normal' },
      scope: 'past',
      slot: 'normal',
      creator: 'sana',
    } as const
    expect(parseBookingsListUrl(serializeBookingsListUrl(state))).toEqual(state)
  })

  it('round-trips an empty state', () => {
    expect(
      parseBookingsListUrl(serializeBookingsListUrl({ q: '', page: 0, filters: {}, scope: '', slot: '', creator: '' })),
    ).toEqual({ q: undefined, page: 0, filters: {}, scope: '', slot: '', creator: '' })
  })

  it('resets the page when filters or search change, keeps other filters', () => {
    const prev = { q: 'a', page: 4, filters: { status: 'confirmed' }, scope: 'upcoming', slot: 'normal', creator: 'priya' }
    expect(setBookingsSearch(prev, 'b').page).toBe(0)
    expect(setBookingsStatus(prev, 'cancelled').page).toBe(0)
    expect(setBookingsStatus(prev, 'cancelled').filters.status).toBe('cancelled')
    expect(setBookingsScope(prev, 'past').page).toBe(0)
    expect(setBookingsScope(prev, 'past').scope).toBe('past')
    expect(setBookingsScope(prev, 'nonsense').scope).toBe('')
    expect(setBookingsSlot(prev, 'slot_unavailable').slot).toBe('slot_unavailable')
    expect(setBookingsSlot(prev, 'bogus').slot).toBe('')
    expect(setBookingsCreator(prev, 'kuan').page).toBe(0)
    expect(setBookingsCreator(prev, 'kuan').creator).toBe('kuan')
    expect(setBookingsPage(prev, 1).page).toBe(1)
    expect(setBookingsPage(prev, 1).scope).toBe('upcoming')
  })

  it('converts yyyy-mm-dd bounds to ISO timestamptz edges', () => {
    expect(bookingsRangeToIso('2026-09-10', '2026-09-12')).toEqual({
      from: '2026-09-10T00:00:00.000Z',
      to: '2026-09-12T23:59:59.999Z',
    })
    expect(bookingsRangeToIso(undefined, undefined)).toEqual({ from: null, to: null })
  })
})