import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarClock, Eye, EyeOff } from 'lucide-react'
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
import { formatDate, formatDateTime } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminBookings } from '../hooks/useAdminCommerce'
import { bookingStatusMeta, maskEmail, paymentStatusMeta } from '../lib/commerceMeta'
import {
  bookingsRangeToIso,
  parseBookingsListUrl,
  serializeBookingsListUrl,
  setBookingsCreator,
  setBookingsDateRange,
  setBookingsPage,
  setBookingsScope,
  setBookingsSearch,
  setBookingsSlot,
  setBookingsStatus,
} from '../lib/bookingsUrlState'
import type { AdminBookingRow } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Failed' },
]

const SCOPE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
]

const SLOT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'slot_unavailable', label: 'Slot unavailable' },
  { value: 'normal', label: 'Slot OK' },
]

export function BookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [revealBuyer, setRevealBuyer] = useState(false)

  const state = parseBookingsListUrl(searchParams)
  const search = state.q ?? ''
  const status = state.filters.status ?? 'all'
  const scope = state.scope || 'all'
  const slot = state.slot || 'all'
  const creator = state.creator
  const page = state.page
  const iso = bookingsRangeToIso(state.from, state.to)

  const list = useAdminBookings(search, status, scope, iso.from, iso.to, creator.trim() || null, slot, page)

  function apply(next: ReturnType<typeof parseBookingsListUrl>) {
    setSearchParams(serializeBookingsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all' || scope !== 'all' || slot !== 'all' || Boolean(creator) || Boolean(state.from) || Boolean(state.to)

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
    {
      key: 'scope',
      label: 'When',
      options: SCOPE_OPTIONS,
      value: scope === 'all' ? '' : scope,
    },
    {
      key: 'slot',
      label: 'Slot',
      options: SLOT_OPTIONS,
      value: slot === 'all' ? '' : slot,
    },
  ]

  const columns: readonly DataTableColumn<AdminBookingRow>[] = [
    {
      key: 'booking',
      header: 'Booking',
      render: (row) => (
        <div className="min-w-0 max-w-72">
          <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
            {row.session_title ?? '(deleted session)'}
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
        const meta = bookingStatusMeta(row.status)
        return <StatusPill tone={meta.tone} label={meta.label} />
      },
    },
    {
      key: 'slot',
      header: 'Slot',
      render: (row) => (
        <div className="min-w-0 max-w-44">
          <p className="truncate text-xs leading-4 text-foreground">{row.slot_start_time ? formatDateTime(row.slot_start_time) : 'No slot'}</p>
          {row.slot_unavailable ? (
            <StatusPill tone="red" label="Slot unavailable" />
          ) : null}
        </div>
      ),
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
      render: (row) => <Amount value={row.gross_amount} />,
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
          title="Bookings"
          description="Every 1:1 session purchase on the platform. A failed booking with money captured is surfaced as slot_unavailable — the first sign of a reconciliation problem."
        />
        <PageMetaBar
          sources={[
            { label: 'Slot status is the concurrency guard', kind: 'authoritative' },
            { label: 'slot_unavailable = failed + captured = derived', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setBookingsSearch(state, value))}
          placeholder="Search id, session, buyer or seller…"
          label="Search bookings"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'scope') apply(setBookingsScope(state, value))
            else if (key === 'slot') apply(setBookingsSlot(state, value))
            else apply(setBookingsStatus(state, value))
          }}
          onDateRangeChange={(from, to) => apply(setBookingsDateRange(state, from, to))}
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
            onChange={(event) => apply(setBookingsCreator(state, event.target.value))}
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

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load bookings"
          description="Something went wrong while fetching the booking ledger. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={filtering ? 'No bookings match your filters' : 'No bookings yet'}
          description={
            filtering
              ? 'Try a different search, status, scope, slot flag or date window.'
              : 'Bookings appear here as soon as buyers purchase 1:1 sessions.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'booking' : 'bookings'}
          </p>
          <DataTable
            ariaLabel="Booking ledger"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/bookings/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setBookingsPage(state, next))}
            itemLabel="bookings"
          />
        </>
      )}
    </div>
  )
}