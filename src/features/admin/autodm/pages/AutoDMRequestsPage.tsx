import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Inbox, MessageCircle, XCircle } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Pagination } from '../../../finance/components/Pagination'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDate, timeAgo } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { autodmStatusMeta } from '../../../../features/autodm/lib/status'
import {
  autoDMRangeToIso,
  parseAutoDMListUrl,
  serializeAutoDMListUrl,
  setAutoDMDateRange,
  setAutoDMPage,
  setAutoDMSearch,
  setAutoDMStatus,
} from '../lib/autoDMUrlState'
import { useAdminAutoDMRequests, useAdminAutoDMStats } from '../hooks/useAdminAutoDMRequests'
import type { AdminAutoDMRequest } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'pending', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

/**
 * The admin AutoDM review queue. Reachable at /admin/autodm and, for
 * consistency with the other admin sections, as /admin?view=autodm — the two
 * render this same component, so filters and links behave identically either
 * way.
 */
export function AutoDMRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = parseAutoDMListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'

  const iso = autoDMRangeToIso(state.from, state.to)
  const list = useAdminAutoDMRequests(search, status, iso.from, iso.to, state.page)
  const stats = useAdminAutoDMStats()

  function update(next: typeof state) {
    setSearchParams(serializeAutoDMListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all' || Boolean(state.from) || Boolean(state.to)

  const filters: readonly FilterSelectSpec[] = [
    { key: 'status', label: 'Status', options: STATUS_OPTIONS, value: status === 'all' ? '' : status },
  ]

  const columns: readonly DataTableColumn<AdminAutoDMRequest>[] = [
    {
      key: 'creator',
      header: 'Creator',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-secondary text-xs font-semibold uppercase text-muted">
            {(row.creator_name || row.creator_email || '?').slice(0, 2)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
              {row.creator_name || 'Unnamed creator'}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.creator_username ? `@${row.creator_username}` : row.creator_email}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'handle',
      header: 'Instagram',
      render: (row) => (
        <span className="text-sm leading-5 text-foreground">@{row.instagram_handle}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusPill
          tone={autodmStatusMeta(row.status).tone}
          label={autodmStatusMeta(row.status).label}
        />
      ),
    },
    {
      key: 'attempt',
      header: 'Attempt',
      align: 'right',
      render: (row) => <span className="tabular-nums text-foreground">{row.attempt_no}</span>,
    },
    {
      key: 'submitted',
      header: 'Submitted',
      render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.created_at)}</span>,
    },
    {
      key: 'reviewed',
      header: 'Reviewed',
      render: (row) => (
        <span className="text-xs leading-4 text-muted">
          {row.reviewed_at
            ? `${formatDate(row.reviewed_at)}${row.reviewer_username ? ` · @${row.reviewer_username}` : ''}`
            : '—'}
        </span>
      ),
    },
  ]

  const pending = stats.data?.pending ?? 0
  const oldestPending = stats.data?.oldest_pending_at ?? null

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="AutoDM access"
          description="Creators ask for AutoDM access here. Approving unlocks the external AutoDM link on their own AutoDM page — PayPage never hosts AutoDM itself."
        />
        <PageMetaBar
          sources={[{ label: 'Pending requests need a human decision', kind: 'authoritative' }]}
          updatedAt={oldestPending ?? undefined}
        />
      </div>

      {stats.isError ? null : stats.isLoading ? (
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <StatCardSkeleton key={index} />
          ))}
        </StatGrid>
      ) : (
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={MessageCircle}
            label="Pending review"
            value={pending}
            hint={
              pending > 0 && oldestPending
                ? `Oldest waiting ${timeAgo(oldestPending)}`
                : pending > 0
                  ? 'Waiting on a decision'
                  : 'Nothing waiting'
            }
            source={{ label: 'Live queue', kind: 'authoritative' }}
          />
          <StatCard
            icon={CheckCircle2}
            label="Approved"
            value={stats.data?.approved ?? 0}
            hint="Creators with access unlocked"
            source={{ label: 'Live queue', kind: 'authoritative' }}
          />
          <StatCard
            icon={XCircle}
            label="Rejected"
            value={stats.data?.rejected ?? 0}
            hint="Each carries a reason for the creator"
            source={{ label: 'Live queue', kind: 'authoritative' }}
          />
          <StatCard
            icon={Inbox}
            label="All requests"
            value={stats.data?.total ?? 0}
            hint="Every attempt ever submitted"
            source={{ label: 'Live queue', kind: 'authoritative' }}
          />
        </StatGrid>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => update(setAutoDMSearch(state, value))}
          placeholder="Search handle, name, username or email…"
          label="Search AutoDM requests"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'status') update(setAutoDMStatus(state, value))
          }}
          onDateRangeChange={(from, to) => update(setAutoDMDateRange(state, from, to))}
          className="flex-1"
        />
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load AutoDM requests"
          description="Something went wrong while fetching the review queue. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={filtering ? 'No requests match your filters' : 'No AutoDM requests yet'}
          description={
            filtering
              ? 'Try a different search, or clear the status and date filters.'
              : 'Creator requests land here the moment they are submitted.'
          }
          action={
            filtering ? (
              <Link
                to="/admin/autodm"
                className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Clear filters
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'request' : 'requests'}
          </p>
          <DataTable
            ariaLabel="AutoDM access requests"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/autodm/${row.id}`}
          />
          <Pagination
            page={state.page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => update(setAutoDMPage(state, next))}
            itemLabel="requests"
          />
        </>
      )}
    </div>
  )
}