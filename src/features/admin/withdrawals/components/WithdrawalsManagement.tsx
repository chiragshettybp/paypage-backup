import { useSearchParams } from 'react-router-dom'
import { Banknote, CheckCircle2, Clock3, SearchX } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { SlidingTabs } from '../../../../components/ui/SlidingTabs'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { StatCard } from '../../../dashboard/components/StatCard'
import { Pagination } from '../../../finance/components/Pagination'
import { withdrawalStatusMeta } from '../../../finance/lib/status'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminWithdrawals, useAdminWithdrawalStats } from '../hooks/useAdminWithdrawals'
import {
  parseWithdrawalsListUrl,
  serializeWithdrawalsListUrl,
  setWithdrawalsDateRange,
  setWithdrawalsPage,
  setWithdrawalsSearch,
  setWithdrawalsStatus,
  withdrawalsRangeToIso,
} from '../lib/withdrawalsUrlState'
import type { AdminWithdrawal } from '../../lib/types'

const STATUS_TABS: readonly { key: string; label: string }[] = [
  { key: 'pending', label: 'Pending review' },
  { key: 'approved', label: 'Approved' },
  { key: 'completed', label: 'Completed' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
]

function CreatorCell({ row }: { row: AdminWithdrawal }) {
  const name = row.creator_name ?? (row.creator_username ? `@${row.creator_username}` : 'Creator')
  return (
    <div className="min-w-0 max-w-52">
      <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground" title={name}>
        {name}
      </p>
      <p className="truncate text-xs leading-4 text-muted" title={row.creator_email ?? undefined}>
        {row.creator_email ?? '—'}
      </p>
    </div>
  )
}

export function WithdrawalsManagement() {
  const [searchParams, setSearchParams] = useSearchParams()

  const state = parseWithdrawalsListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const page = state.page
  const iso = withdrawalsRangeToIso(state.from, state.to)

  const list = useAdminWithdrawals(search, status, iso.from, iso.to, page)
  const stats = useAdminWithdrawalStats()

  function apply(next: ReturnType<typeof parseWithdrawalsListUrl>) {
    setSearchParams(serializeWithdrawalsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering =
    Boolean(search) || status !== 'all' || Boolean(state.from) || Boolean(state.to)

  const columns: readonly DataTableColumn<AdminWithdrawal>[] = [
    {
      key: 'creator',
      header: 'Creator',
      render: (row) => <CreatorCell row={row} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="min-w-0 max-w-56">
          <StatusPill tone={withdrawalStatusMeta(row.status).tone} label={withdrawalStatusMeta(row.status).label} />
          {row.status === 'rejected' && row.failure_reason ? (
            <p className="mt-1 line-clamp-1 text-xs leading-4 text-danger" title={row.failure_reason}>
              {row.failure_reason}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'requested',
      header: 'Requested',
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs leading-4 text-muted">{formatDate(row.created_at)}</p>
          {row.reference_id ? (
            <p className="mt-0.5 truncate text-[11px] leading-3 text-muted tabular-nums" title={row.reference_id}>
              UTR {row.reference_id}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] leading-3 text-muted">{row.status === 'approved' ? 'Awaiting payout' : ' '}</p>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <div className="text-right">
          <Amount value={row.amount} />
          <p className="text-[10px] leading-3 text-muted tabular-nums">{row.id.slice(0, 8)}</p>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Withdrawals"
          description="Review creator requests, send the money manually outside PayPage, then record completion with the transaction reference. Review and payout actions require your Admin PIN."
        />
        <PageMetaBar
          sources={[
            { label: 'Ledger truth comes from reservation debits + reversals', kind: 'authoritative' },
            { label: 'Every admin approval/rejection/completion is audited', kind: 'authoritative' },
          ]}
        />
      </div>

      {stats.isLoading ? (
        <StatGrid className="sm:grid-cols-2" aria-live="polite">
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
      ) : stats.isError || !stats.data ? (
        <ErrorState
          title="We couldn’t load withdrawal stats"
          description="Something went wrong while fetching the queue summary. Please try again."
          isRetrying={stats.isFetching}
          onRetry={() => void stats.refetch()}
        />
      ) : (
        <StatGrid className="sm:grid-cols-2">
          <StatCard
            icon={Clock3}
            label="Pending review"
            value={stats.data.pending.count}
            hint={<Amount value={stats.data.pending.amount} />}
          />
          <StatCard
            icon={CheckCircle2}
            label="Approved — awaiting payout"
            value={stats.data.approved.count}
            hint={<Amount value={stats.data.approved.amount} />}
          />
        </StatGrid>
      )}

      <SlidingTabs
        scrollable
        aria-label="Filter withdrawals by status"
        selectedKey={status}
        onSelectionChange={(key) => apply(setWithdrawalsStatus(state, key))}
        items={STATUS_TABS}
      />

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setWithdrawalsSearch(state, value))}
          placeholder="Search creator, email or UTR reference…"
          label="Search withdrawals"
        />
        <FilterBar
          filters={[]}
          from={state.from}
          to={state.to}
          onFilterChange={() => undefined}
          onDateRangeChange={(from, to) => apply(setWithdrawalsDateRange(state, from, to))}
        />
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load withdrawals"
          description="Something went wrong while fetching withdrawal requests. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={filtering ? SearchX : Banknote}
          title={filtering ? 'No withdrawals match your filters' : 'No withdrawal requests yet'}
          description={
            filtering
              ? 'Try a different search, status or date window.'
              : 'Creator withdrawal requests will appear here for review.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'request' : 'requests'}
          </p>
          <DataTable
            ariaLabel="Withdrawal requests"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/withdrawals/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setWithdrawalsPage(state, next))}
            itemLabel="requests"
          />
        </>
      )}
    </div>
  )
}