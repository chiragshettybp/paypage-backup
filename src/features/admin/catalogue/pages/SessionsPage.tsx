import { useSearchParams } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { PricingLabel } from '../../../../components/ui/PricingLabel'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminSessions } from '../hooks/useAdminCatalogue'
import {
  merchandisingMeta,
  sessionStatusMeta,
} from '../lib/catalogueMeta'
import {
  parseSessionsListUrl,
  serializeSessionsListUrl,
  setSessionsPage,
  setSessionsSearch,
  setSessionsStatus,
} from '../lib/sessionsUrlState'
import type { AdminSession } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'archived', label: 'Archived' },
]

export function SessionsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const state = parseSessionsListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const page = state.page

  const list = useAdminSessions(search, status, page)

  function apply(next: ReturnType<typeof parseSessionsListUrl>) {
    setSearchParams(serializeSessionsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all'

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
  ]

  const columns: readonly DataTableColumn<AdminSession>[] = [
    {
      key: 'session',
      header: 'Session',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-separator bg-surface-secondary text-muted">
            <CalendarClock className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
              {row.title}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.duration_minutes} min ·{' '}
              {row.creator_name || (row.creator_username ? `@${row.creator_username}` : 'Unknown creator')}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = sessionStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'merchandising',
      header: 'Merchandising',
      render: (row) => {
        const meta = merchandisingMeta(row.is_featured, row.is_bestseller)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (row) => <PricingLabel fields={row} size="sm" showSuggestion />,
    },
    {
      key: 'slots',
      header: 'Slots',
      align: 'right',
      render: (row) => (
        <div className="text-right">
          <span className="tabular-nums text-foreground">
            {row.slots_available}/{row.slots_total}
          </span>
          <p className="text-[10px] leading-3 text-muted">available</p>
        </div>
      ),
    },
    {
      key: 'bookings',
      header: 'Bookings',
      align: 'right',
      render: (row) => <span className="tabular-nums text-foreground">{row.bookings_count}</span>,
    },
    {
      key: 'gross',
      header: 'Confirmed gross',
      align: 'right',
      render: (row) => <Amount value={row.confirmed_gross} />,
    },
    {
      key: 'updated',
      header: 'Updated',
      render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.updated_at)}</span>,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Sessions"
          description="Every creator session on PayPage. Archiving a session hides it from storefronts and booking checkout immediately; booking history and revenue are preserved."
        />
        <PageMetaBar
          sources={[
            { label: 'Slots = per-slot status counts', kind: 'derived' },
            { label: 'Confirmed gross = confirmed bookings', kind: 'derived' },
            { label: 'Archive removes from storefront reads', kind: 'authoritative' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setSessionsSearch(state, value))}
          placeholder="Search title or creator…"
          label="Search sessions"
        />
        <FilterBar
          filters={filters}
          onFilterChange={(_key, value) => apply(setSessionsStatus(state, value))}
          className="flex-1"
        />
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load sessions"
          description="Something went wrong while fetching the session catalogue. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={filtering ? 'No sessions match your filters' : 'No sessions yet'}
          description={
            filtering
              ? 'Try a different search or status filter.'
              : 'Sessions appear here as soon as creators publish them.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'session' : 'sessions'}
          </p>
          <DataTable
            ariaLabel="Session catalogue"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/sessions/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setSessionsPage(state, next))}
            itemLabel="sessions"
          />
        </>
      )}
    </div>
  )
}