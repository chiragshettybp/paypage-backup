import { useSearchParams } from 'react-router-dom'
import { Receipt } from 'lucide-react'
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
import { useAdminPayments } from '../hooks/useAdminPayments'
import { paymentStatusMeta } from '../lib/commerceMeta'
import { paymentReferenceTypeMeta } from '../lib/paymentsMeta'
import {
  parsePaymentsListUrl,
  paymentsRangeToIso,
  serializePaymentsListUrl,
  setPaymentsDateRange,
  setPaymentsPage,
  setPaymentsSearch,
  setPaymentsStatus,
  setPaymentsType,
} from '../lib/paymentsUrlState'
import type { AdminPaymentRow } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'created', label: 'Created' },
  { value: 'pending', label: 'Pending' },
  { value: 'authorized', label: 'Authorized' },
  { value: 'captured', label: 'Captured' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]

const TYPE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'order', label: 'Order' },
  { value: 'booking', label: 'Booking' },
]

export function PaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const state = parsePaymentsListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const type = state.type
  const page = state.page
  const iso = paymentsRangeToIso(state.from, state.to)

  const list = useAdminPayments(search, status, type, iso.from, iso.to, page)

  function apply(next: ReturnType<typeof parsePaymentsListUrl>) {
    setSearchParams(serializePaymentsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all' || Boolean(type) || Boolean(state.from) || Boolean(state.to)

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
    {
      key: 'type',
      label: 'Type',
      options: TYPE_OPTIONS,
      value: type,
    },
  ]

  const columns: readonly DataTableColumn<AdminPaymentRow>[] = [
    {
      key: 'payment',
      header: 'Payment',
      render: (row) => {
        const typeMeta = paymentReferenceTypeMeta(row.reference_type)
        return (
          <div className="min-w-0 max-w-56">
            <div className="flex items-center gap-2">
              <StatusPill tone={typeMeta.tone} label={typeMeta.label} />
              {row.razorpay_payment_id ? (
                <span className="truncate text-xs text-muted tabular-nums" title={row.razorpay_payment_id}>
                  {row.razorpay_payment_id}
                </span>
              ) : (
                <span className="text-xs text-muted tabular-nums">{row.id.slice(0, 8)}</span>
              )}
            </div>
            {row.razorpay_order_id ? (
              <p className="mt-0.5 truncate text-[11px] leading-3 text-muted tabular-nums" title={row.razorpay_order_id}>
                order {row.razorpay_order_id}
              </p>
            ) : null}
          </div>
        )
      },
    },
    {
      key: 'item',
      header: 'Item',
      render: (row) => (
        <div className="min-w-0 max-w-52">
          <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
            {row.item_title ?? '(deleted item)'}
          </p>
          <p className="truncate text-xs leading-4 text-muted">
            {row.seller_name ? row.seller_name : row.seller_username ? `@${row.seller_username}` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        const meta = paymentStatusMeta(row.status)
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone={meta.tone} label={meta.label} />
            {row.slot_unavailable ? <StatusPill tone="red" label="Slot unavailable" /> : null}
            {row.refund_flag && !row.slot_unavailable ? <StatusPill tone="red" label="Refund pending" /> : null}
            {row.aged ? <StatusPill tone="amber" label="Aged" /> : null}
          </div>
        )
      },
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (row) => (
        <div className="text-right">
          <Amount value={row.amount} />
          <p className="text-[10px] leading-3 text-muted tabular-nums">
            {row.verified_at ? `verified ${formatDate(row.verified_at)}` : 'not verified'}
          </p>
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
          title="Payments"
          description="Every payment attempt against Razorpay: gateway ids, capture status and verification. Money only ever enters a creator balance through a captured (and never double-applied) payment."
        />
        <PageMetaBar
          sources={[
            { label: 'Ledger truth comes from captured payments', kind: 'authoritative' },
            { label: 'Flags (refund/slot/aged) derived from payments + references', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setPaymentsSearch(state, value))}
          placeholder="Search payment, gateway or reference id…"
          label="Search payments"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'type') apply(setPaymentsType(state, value))
            else apply(setPaymentsStatus(state, value))
          }}
          onDateRangeChange={(from, to) => apply(setPaymentsDateRange(state, from, to))}
        />
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load payments"
          description={
            list.error
              ? `Something went wrong while fetching the payment ledger. Please try again. (${list.error.message})`
              : 'Something went wrong while fetching the payment ledger. Please try again.'
          }
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filtering ? 'No payments match your filters' : 'No payments yet'}
          description={
            filtering
              ? 'Try a different search, status, type or date window.'
              : 'Payments appear here as soon as buyers start a checkout.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'payment' : 'payments'}
          </p>
          <DataTable
            ariaLabel="Payment ledger"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/payments/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setPaymentsPage(state, next))}
            itemLabel="payments"
          />
        </>
      )}
    </div>
  )
}