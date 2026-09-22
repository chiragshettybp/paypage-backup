import { useSearchParams } from 'react-router-dom'
import { Users } from 'lucide-react'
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
import { useAdminCreators } from '../hooks/useAdminCreators'
import {
  creatorRoleMeta,
  creatorSuspensionMeta,
  storefrontVisibilityMeta,
} from '../lib/creatorMeta'
import type { AdminCreator } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
]

const ROLE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'creator', label: 'Creator' },
  { value: 'admin', label: 'Admin' },
]

function isStatus(value: string | null): value is 'active' | 'suspended' {
  return value === 'active' || value === 'suspended'
}

function isRole(value: string | null): value is 'creator' | 'admin' {
  return value === 'creator' || value === 'admin'
}

export function CreatorsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const search = searchParams.get('q') ?? ''
  const statusParam = searchParams.get('status')
  const roleParam = searchParams.get('role')
  const status = isStatus(statusParam) ? statusParam : 'all'
  const role = isRole(roleParam) ? roleParam : ''
  const page = Math.max(0, Number(searchParams.get('page') ?? '0') || 0)

  const list = useAdminCreators(search, status, role, page)

  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || status !== 'all' || role !== ''

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status === 'all' ? '' : status,
    },
    {
      key: 'role',
      label: 'Role',
      options: ROLE_OPTIONS,
      value: role,
    },
  ]

  const columns: readonly DataTableColumn<AdminCreator>[] = [
    {
      key: 'creator',
      header: 'Creator',
      render: (row) => (
        <div className="flex items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-secondary text-xs font-semibold uppercase text-muted">
            {(row.name || row.email || '?').slice(0, 2)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
              {row.name || 'Unnamed creator'}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.username ? `@${row.username}` : row.email}
              {row.username && row.email ? ` · ${row.email}` : ''}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusPill tone={creatorSuspensionMeta(row.is_suspended).tone} label={creatorSuspensionMeta(row.is_suspended).label} />,
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <StatusPill tone={creatorRoleMeta(row.role).tone} label={creatorRoleMeta(row.role).label} />,
    },
    {
      key: 'storefront',
      header: 'Storefront',
      render: (row) => (
        <StatusPill tone={storefrontVisibilityMeta(row.storefront_visible).tone} label={storefrontVisibilityMeta(row.storefront_visible).label} />
      ),
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      render: (row) => <Amount value={row.balance} />,
    },
    {
      key: 'gtv',
      header: 'GTV',
      align: 'right',
      render: (row) => <Amount value={row.gtv} />,
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      render: (row) => <span className="tabular-nums text-foreground">{row.orders_count}</span>,
    },
    {
      key: 'joined',
      header: 'Joined',
      render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.created_at)}</span>,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Creators"
          description="Directory of every PayPage account. Suspension hides a creator’s activity from the platform; their balance and audit trail remain visible here."
        />
        <PageMetaBar
          sources={[
            { label: 'Balance = ledger available', kind: 'derived' },
            { label: 'GTV = paid orders + confirmed bookings', kind: 'derived' },
            { label: 'Orders = full seller history', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => updateParams({ q: value || null, page: null })}
          placeholder="Search name, username or email…"
          label="Search creators"
        />
        <FilterBar
          filters={filters}
          onFilterChange={(key, value) => updateParams({ [key]: value || null, page: null })}
          className="flex-1"
        />
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load creators"
          description="Something went wrong while fetching the creator directory. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={filtering ? 'No creators match your filters' : 'No creators yet'}
          description={
            filtering
              ? 'Try a different search or clear the status / role filters.'
              : 'Accounts appear here as soon as they finish onboarding.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'creator' : 'creators'}
          </p>
          <DataTable
            ariaLabel="Creator directory"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/admin/creators/${row.id}`}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => updateParams({ page: next === 0 ? null : String(next) })}
            itemLabel="creators"
          />
        </>
      )}
    </div>
  )
}