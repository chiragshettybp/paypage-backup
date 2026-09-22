export interface ListFilterSpec {
  key: string
  values?: readonly string[]
}

export interface ListUrlOptions {
  filters: readonly ListFilterSpec[]
}

export interface ListUrlState {
  q?: string
  from?: string
  to?: string
  page: number
  filters: Record<string, string>
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidDateString(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function parsePage(raw: string | null): number {
  const page = Number(raw)
  if (!Number.isInteger(page) || page < 0) return 0
  return page
}

export function parseListUrl(
  searchParams: URLSearchParams,
  options: ListUrlOptions,
): ListUrlState {
  const q = searchParams.get('q')?.trim()
  let from: string | undefined = searchParams.get('from') ?? undefined
  let to: string | undefined = searchParams.get('to') ?? undefined
  const filters: Record<string, string> = {}

  for (const spec of options.filters) {
    const value = searchParams.get(spec.key)?.trim()
    if (!value) continue
    if (spec.values && !spec.values.includes(value)) continue
    filters[spec.key] = value
  }

  from = from && isValidDateString(from) ? from : undefined
  to = to && isValidDateString(to) ? to : undefined
  if (from && to && from > to) {
    ;[from, to] = [to, from]
  }

  return {
    q: q ? q : undefined,
    from,
    to,
    page: parsePage(searchParams.get('page')),
    filters,
  }
}

export function serializeListUrl(state: ListUrlState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.q) params.set('q', state.q)
  if (state.from) params.set('from', state.from)
  if (state.to) params.set('to', state.to)
  if (state.page > 0) params.set('page', String(state.page))
  for (const [key, value] of Object.entries(state.filters)) {
    params.set(key, value)
  }
  return params
}

function withPageReset(prev: ListUrlState): ListUrlState {
  return { ...prev, page: 0 }
}

export function setListFilter(prev: ListUrlState, key: string, value: string): ListUrlState {
  const next = withPageReset(prev)
  const trimmed = value.trim()
  if (!trimmed) {
    delete next.filters[key]
    return next
  }
  next.filters = { ...next.filters, [key]: trimmed }
  return next
}

export function setListSearch(prev: ListUrlState, q: string): ListUrlState {
  return withPageReset({ ...prev, q: q.trim() ? q.trim() : undefined })
}

export function setListDateRange(prev: ListUrlState, from?: string, to?: string): ListUrlState {
  return withPageReset({
    ...prev,
    from: from && isValidDateString(from) ? from : undefined,
    to: to && isValidDateString(to) ? to : undefined,
  })
}

export function setListPage(prev: ListUrlState, page: number): ListUrlState {
  return { ...prev, page: Math.max(0, Math.floor(page)) }
}