import { describe, expect, it } from 'vitest'
import { sortRows, toggleSortDirection } from './sort'

interface Row {
  name: string
  balance: number | null
}

const rows: Row[] = [
  { name: 'Charlie', balance: 50 },
  { name: 'alice', balance: 100 },
  { name: 'bob', balance: null },
]

const byName = (row: Row) => row.name
const byBalance = (row: Row) => row.balance

describe('toggleSortDirection', () => {
  it('flips between asc and desc', () => {
    expect(toggleSortDirection('asc')).toBe('desc')
    expect(toggleSortDirection('desc')).toBe('asc')
  })
})

describe('sortRows', () => {
  it('sorts strings ascending case-insensitively with natural ordering', () => {
    expect(sortRows(rows, byName, 'asc').map((row) => row.name)).toEqual(['alice', 'bob', 'Charlie'])
  })

  it('sorts strings descending', () => {
    expect(sortRows(rows, byName, 'desc').map((row) => row.name)).toEqual(['Charlie', 'bob', 'alice'])
  })

  it('sorts numbers ascending and descending', () => {
    expect(sortRows(rows, byBalance, 'asc').map((row) => row.balance)).toEqual([50, 100, null])
    expect(sortRows(rows, byBalance, 'desc').map((row) => row.balance)).toEqual([100, 50, null])
  })

  it('always pushes null and undefined values last', () => {
    const withNullFront = [{ name: 'z', balance: 1 }, { name: 'a', balance: null }, { name: 'm', balance: 3 }]
    expect(sortRows(withNullFront, byBalance, 'asc').map((row) => row.name)).toEqual(['z', 'm', 'a'])
    expect(sortRows(withNullFront, byBalance, 'desc').map((row) => row.name)).toEqual(['m', 'z', 'a'])
  })

  it('does not mutate the input array', () => {
    const input = [...rows]
    sortRows(input, byName, 'asc')
    expect(input.map((row) => row.name)).toEqual(['Charlie', 'alice', 'bob'])
  })
})