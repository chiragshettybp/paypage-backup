import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Receipt, Users, Eye, EyeOff } from 'lucide-react'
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
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminOrders, useAdminOrderCohorts } from '../hooks/useAdminCommerce'
import { maskEmail, orderStatusMeta, paymentStatusMeta } from '../lib/commerceMeta'
import {
  ordersRangeToIso,
  parseOrdersListUrl,
  serializeOrdersListUrl,
  setOrdersCreator,
  setOrdersDateRange,
  setOrdersPage,
  setOrdersPayment,
  setOrdersSearch,
  setOrdersStatus,
} from '../lib/ordersUrlState'
import type { AdminOrderCohort, AdminOrderRow } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]

const PAYMENT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'created', label: 'Created' },
  { value: 'pending', label: 'Pending' },
  { value: 'authorized', label: 'Authorized' },
  { value: 'captured', label: 'Captured' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]

export function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [revealBuyer, setRevealBuyer] = useState(false)

  const state = parseOrdersListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const payment = state.payment
  const creator = state.creator
  const page = state.page
  const iso = ordersRangeToIso(state.from, state.to)

  const list = useAdminOrders(search, status, payment || null, iso.from, iso.to, creator.trim() || null, page)
  const cohorts = useAdminOrderCohorts(search, iso.from, iso.to, creator.trim() || null)

  function apply(next: ReturnType<typeof parseOrdersListUrl>) {
    setSearchParams(serializeOrdersListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const cohortRows = cohorts.data?.rows ?? []
  const filtering = Boolean(search) || status !== 'all' || Boolean(payment) || Boolean(creator) || Boolean(state.from) || Boolean(state.to)

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
    {
      key: 'payment',
      label: 'Payment',
      options: PAYMENT_OPTIONS,
      value: payment,
    },
  ]

  const columns: readonly DataTableColumn<AdminOrderRow>[] = [
    {
      key: 'order',
      header: 'Order',
      render: (row) => (
        <div className="min-w-0 max-w-72">
          <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
            {row.item_title ?? '(deleted item)'}
          </p>
          <p className="truncate text-xs leading-4 text-muted tabular-nums">
            {row.id.slice(0, 8)}
            {row.seller_name ? ` · ${row.seller_name}` : row.seller_username ? `@${row.seller_username}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'buyer',
      header: 'Buyer',
      render: (row) => (
        <div className="min-w-0 max-w-44">
          <p className="truncate text-sm leading-5 text-foreground">{row.buyer_name}</p>
          <p className="truncate text-xs leading-4 text-muted">
            {revealBuyer ? row.buyer_email : maskEmail(row.buyer_email)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = orderStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'payment',
      header: 'Payment',
      render: (row) => {
        const meta = paymentStatusMeta(row.payment_status)
        return row.payment_status ? <StatusPill tone={meta.tone} label={meta.label} /> : <span className="text-xs text-muted">—</span>
      },
    },
    {
      key: 'gross',
      header: 'Gross',
      align: 'right',
      render: (row) => (
        <div className="text-right">
          <Amount value={row.gross_amount} />
          <p className="text-[10px] leading-3 text-muted tabular-nums">net {formatNet(row)}</p>
        </div>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.created_at)}</span>,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Orders"
          description="Every digital-product purchase on the platform. Money only enters a creator balance through a captured payment, so each order shows its payment and ledger trail."
        />
        <PageMetaBar
          sources={[
            { label: 'Fees = purchase-time snapshots, verified', kind: 'authoritative' },
            { label: 'Buyer cohorts = derived aggregates', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setOrdersSearch(state, value))}
          placeholder="Search id, item, buyer or seller…"
          label="Search orders"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'payment') apply(setOrdersPayment(state, value))
            else apply(setOrdersStatus(state, value))
          }}
          onDateRangeChange={(from, to) => apply(setOrdersDateRange(state, from, to))}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="filter-creator" className="text-sm font-medium leading-5 text-foreground">
            Seller
          </label>
          <input
            id="filter-creator"
            type="search"
            value={creator}
            placeholder="Username or name"
            onChange={(event) => apply(setOrdersCreator(state, event.target.value))}
            className="h-11 w-52 rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </div>
        <button
          type="button"
          onClick={() => setRevealBuyer((value) => !value)}
          aria-pressed={revealBuyer}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium leading-5 text-foreground transition-colors duration-[var(--motion-fast)] hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {revealBuyer ? <EyeOff className="size-4 text-muted" aria-hidden="true" /> : <Eye className="size-4 text-muted" aria-hidden="true" />}
          {revealBuyer ? 'Hide buyer details' : 'Reveal buyer details'}
        </button>
      </div>

      <BuyerCohortPanel cohorts={cohortRows} isLoading={cohorts.isLoading} revealBuyer={revealBuyer} />

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load orders"
          description="Something went wrong while fetching the order ledger. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filtering ? 'No orders match your filters' : 'No orders yet'}
          description={
            filtering
              ? 'Try a different search, status, payment state or date window.'
              : 'Orders appear here as soon as buyers purchase digital products.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'order' : 'orders'}
          </p>
          <DataTable
            ariaLabel="Order ledger"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/orders/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setOrdersPage(state, next))}
            itemLabel="orders"
          />
        </>
      )}
    </div>
  )
}

function formatNet(row: AdminOrderRow): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    row.creator_net_amount ?? 0,
  )
}

function BuyerCohortPanel({
  cohorts,
  isLoading,
  revealBuyer,
}: {
  cohorts: AdminOrderCohort[]
  isLoading: boolean
  revealBuyer: boolean
}) {
  if (isLoading) return null
  if (cohorts.length === 0) return null
  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
          <Users className="size-4 text-muted" aria-hidden="true" />
          Buyer cohorts
        </h2>
        <span className="rounded-md bg-warning/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-warning">
          Derived · gross from fee snapshots
        </span>
      </div>
      <ul className="mt-4 divide-y divide-separator">
        {cohorts.map((cohort) => (
          <li key={cohort.buyer_email} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-5 text-foreground">{cohort.buyer_name || '—'}</p>
              <p className="truncate text-xs leading-4 text-muted">
                {revealBuyer ? cohort.buyer_email : maskEmail(cohort.buyer_email)}
              </p>
            </div>
            <div className="flex items-center gap-4 text-right">
              <div>
                <p className="text-sm font-semibold leading-5 text-foreground tabular-nums">{cohort.orders_count}</p>
                <p className="text-[10px] leading-3 text-muted">orders</p>
              </div>
              <div>
                <p className="text-sm font-semibold leading-5 text-foreground tabular-nums">{cohort.paid_orders_count}</p>
                <p className="text-[10px] leading-3 text-muted">paid</p>
              </div>
              <div>
                <Amount value={cohort.gross_total} />
                <p className="text-[10px] leading-3 text-muted">gross</p>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}