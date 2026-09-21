export type SortDirection = 'asc' | 'desc'

export type SortValueAccessor<TRow> = (row: TRow) => string | number | null | undefined

export function toggleSortDirection(current: SortDirection): SortDirection {
  return current === 'asc' ? 'desc' : 'asc'
}

export function sortRows<TRow>(
  rows: readonly TRow[],
  accessor: SortValueAccessor<TRow>,
  direction: SortDirection,
): TRow[] {
  const copy = [...rows]
  const factor = direction === 'asc' ? 1 : -1
  copy.sort((a, b) => {
    const left = accessor(a)
    const right = accessor(b)
    if (left === right) return 0
    if (left === null || left === undefined) return 1
    if (right === null || right === undefined) return -1
    if (typeof left === 'number' && typeof right === 'number') {
      return (left - right) * factor
    }
    return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' }) * factor
  })
  return copy
}