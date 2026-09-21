import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Paged } from '../lib/types'

export interface AdminPagedQueryInput<TRow> {
  queryKey: readonly unknown[]
  queryFn: () => Promise<Paged<TRow>>
  enabled?: boolean
}

export interface AdminPagedQueryResult<TRow> {
  rows: TRow[]
  totalCount: number
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  error: Error | null
  refetch: () => Promise<unknown>
}

export function useAdminPagedQuery<TRow>({
  queryKey,
  queryFn,
  enabled,
}: AdminPagedQueryInput<TRow>): AdminPagedQueryResult<TRow> {
  const query = useQuery({
    queryKey,
    queryFn,
    enabled,
    placeholderData: keepPreviousData,
  })
  const data = query.data as Paged<TRow> | undefined
  return {
    rows: data?.rows ?? [],
    totalCount: data?.total ?? 0,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  }
}