import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Wallet } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { useAdminBalances, useAdminBalancesTotals } from '../hooks/useAdminFinance'
import { BALANCE_SORT_KEYS } from '../lib/financeMeta'
import {
  parseBalancesListUrl,
  serializeBalancesListUrl,
  setBalancesPage,
  setBalancesSearch,
  setBalancesSort,
} from '../lib/balancesUrlState'
import type { AdminBalanceRow } from '../../lib/types'

export function BalancesPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const state = parseBalancesListUrl(searchParams)
  const search = state.q ?? ''
  const sort = state.sort
  const page = state.page

  const list = useAdminBalances(sort, search, page)
  const totals = useAdminBalancesTotals()

  function apply(next: ReturnType<typeof parseBalancesListUrl>) {
    setSearchParams(serializeBalancesListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search)

  const columns: readonly DataTableColumn<AdminBalanceRow>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Creator',
        sortable: true,
        sortValue: (row) => row.creator_name,
        render: (row) => (
          <div className="min-w-0 max-w-56">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">{row.creator_name}</p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.creator_username ? `@${row.creator_username}` : row.creator_email}
            </p>
          </div>
        ),
      },
      {
        key: 'balance',
        header: 'Balance',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.current_balance,
        render: (row) => <Amount value={row.current_balance} className="font-semibold" />,
      },
      {
        key: 'pending',
        header: 'Pending holds',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.pending_debits,
        render: (row) => <Amount value={row.pending_debits} tone="muted" />,
      },
      {
        // Already inside Balance — this is the of-which-locked figure Phase 8
        // unwinds, not a further hold.
        key: 'locked_clips',
        header: 'Locked clips',
        align: 'right',
        render: (row) =>
          row.locked_clips > 0 ? <Amount value={row.locked_clips} tone="muted" /> : <span className="text-xs text-muted">—</span>,
      },
      {
        // Display-only derivation of the documented spendable formula
        // (available = ledger balance − locked clipping rewards): both inputs
        // are server figures, computed in integer paise so the display can
        // never drift a paise from the server. Enforcement stays server-side
        // in create_withdrawal_reservation; this column only explains it.
        key: 'available',
        header: 'Available',
        align: 'right',
        render: (row) => (
          <Amount value={(Math.round(row.current_balance * 100) - Math.round(row.locked_clips * 100)) / 100} />
        ),
      },
      {
        key: 'last_activity',
        header: 'Last activity',
        render: (row) => (
          <span className="text-xs leading-4 text-muted">{row.last_activity ? formatDate(row.last_activity) : '—'}</span>
        ),
      },
      {
        key: 'invariant',
        header: 'Balanced?',
        render: (row) =>
          row.invariant_ok ? <StatusPill tone="green" label="OK" /> : <StatusPill tone="red" label="Drift" />,
      },
    ],
    [],
  )

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Balances"
          description="Every creator’s platform balance and held (pending) amounts. Each row is re-derived from the immutable ledger, so it always matches the Transactions view."
        />
        <PageMetaBar
          sources={[
            { label: 'Balances are derived from the immutable ledger', kind: 'authoritative' },
            { label: 'Pending holds and roll-up totals are derived from withdrawals', kind: 'derived' },
          ]}
        />
      </div>

      {totals.data && totals.data.invariant_violations > 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4" role="alert">
          <p className="text-sm leading-5 text-danger">
            Balance drift detected on {totals.data.invariant_violations}{' '}
            {totals.data.invariant_violations === 1 ? 'creator' : 'creators'} — the ledger and the stored balance no
            longer agree. Do not pay out until reconciliation is complete.
          </p>
        </div>
      ) : null}

      <StatGrid as="dl" className="sm:grid-cols-3" aria-label="Platform balance roll-up">
        <TotalsItem label="Total balance" value={<Amount value={totals.data?.total_balance ?? 0} className="font-bold" />} />
        <TotalsItem label="Total pending holds" value={<Amount value={totals.data?.total_pending_debits ?? 0} tone="muted" className="font-bold" />} />
        <TotalsItem label="Creators with activity" value={<span>{totals.data?.creators_with_activity ?? 0}</span>} />
      </StatGrid>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setBalancesSearch(state, value))}
          placeholder="Search username, name, email or id…"
          label="Search balances"
        />
        <div className="flex min-w-40 flex-col gap-1.5">
          <label htmlFor="sort-balances" className="text-sm font-medium leading-5 text-foreground">
            Sort by
          </label>
          <div className="relative">
            <select
              id="sort-balances"
              value={sort}
              onChange={(event) => apply(setBalancesSort(state, event.target.value))}
              className="peer h-11 w-full appearance-none rounded-xl border border-border bg-surface px-3 pr-10 text-sm leading-5 text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {BALANCE_SORT_KEYS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute inset-y-0 right-3 m-auto size-4 text-muted"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load balances"
          description="Something went wrong while fetching the balance sheet. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title={filtering ? 'No creators match your search' : 'No balances yet'}
          description={
            filtering
              ? 'Try a different name, username or email.'
              : 'Creators appear here once they have any ledger activity.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'creator' : 'creators'}
          </p>
          <DataTable
            ariaLabel="Creator balances"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.creator_id}
            rowHref={(row) => `/admin/creators/${row.creator_id}?tab=activity`}
            sortKey={sort}
            sortDir={sort === 'name' ? 'asc' : 'desc'}
            onSortChange={(key) => apply(setBalancesSort(state, key))}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setBalancesPage(state, next))}
            itemLabel="creators"
          />
        </>
      )}
    </div>
  )
}

function TotalsItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-bold leading-7 tracking-tight text-foreground tabular-nums">{value}</dd>
    </div>
  )
}