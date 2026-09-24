import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { fetchAdminCreators, fetchAdminProducts, fetchAdminSessions } from '../../lib/api'
import type { AdminCreator } from '../../lib/types'

const FILTER_PAGE_SIZE = 500

export interface ReportFilterOptions {
  creators: readonly { id: string; label: string }[]
  products: readonly { id: string; label: string }[]
  sessions: readonly { id: string; label: string }[]
}

function creatorLabel(c: AdminCreator): string {
  return c.name || c.username || c.email
}

function useCreatorOptions(): UseQueryResult<{ id: string; label: string }[], Error> {
  return useQuery({
    queryKey: ['report-filters', 'creators'] as const,
    queryFn: async () => {
      const { rows } = await fetchAdminCreators({ status: 'all', pageSize: FILTER_PAGE_SIZE })
      return rows.map((c) => ({ id: c.id, label: creatorLabel(c) }))
    },
    staleTime: 60_000,
  })
}

function useProductOptions(): UseQueryResult<{ id: string; label: string }[], Error> {
  return useQuery({
    queryKey: ['report-filters', 'products'] as const,
    queryFn: async () => {
      const { rows } = await fetchAdminProducts({ status: 'all', pageSize: FILTER_PAGE_SIZE })
      return rows.map((p) => ({ id: p.id, label: p.title }))
    },
    staleTime: 60_000,
  })
}

function useSessionOptions(): UseQueryResult<{ id: string; label: string }[], Error> {
  return useQuery({
    queryKey: ['report-filters', 'sessions'] as const,
    queryFn: async () => {
      const { rows } = await fetchAdminSessions({ status: 'all', pageSize: FILTER_PAGE_SIZE })
      return rows.map((s) => ({ id: s.id, label: s.title }))
    },
    staleTime: 60_000,
  })
}

export interface ReportFilterControls {
  creator: string | null
  product: string | null
  session: string | null
  options: {
    creators: ReportFilterOptions['creators']
    products: ReportFilterOptions['products']
    sessions: ReportFilterOptions['sessions']
  }
  setFilter: (key: 'creator' | 'product' | 'session', value: string) => void
}

export function useReportFilters(): ReportFilterControls {
  const [searchParams, setSearchParams] = useSearchParams()
  const creator = searchParams.get('creator') || null
  const product = searchParams.get('product') || null
  const session = searchParams.get('session') || null

  const creators = useCreatorOptions()
  const products = useProductOptions()
  const sessions = useSessionOptions()

  const setFilter = (key: 'creator' | 'product' | 'session', value: string): void => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next)
  }

  return {
    creator,
    product,
    session,
    options: {
      creators: creators.data ?? [],
      products: products.data ?? [],
      sessions: sessions.data ?? [],
    },
    setFilter,
  }
}