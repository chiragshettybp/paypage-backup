import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileDown, Receipt, SlidersHorizontal } from 'lucide-react'
import { Button } from '@heroui/react'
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
import { csvFilename } from '../../../../lib/csv'
import type { CsvColumn } from '../../../../lib/csv'
import { useAdminCsvExport } from '../../hooks/useAdminCsvExport'
import { useAdminTransactions, useAdminTransactionsTotals } from '../hooks/useAdminFinance'
import { ledgerReferenceHref, ledgerSignTone, ledgerTypeMeta } from '../lib/financeMeta'
import {
  parseTransactionsListUrl,
  serializeTransactionsListUrl,
  setTransactionsDateRange,
  setTransactionsPage,
  setTransactionsSearch,
  setTransactionsType,
  transactionsRangeToIso,
} from '../lib/transactionsUrlState'
import type { AdminTransactionRow } from '../../lib/types'
import { AdjustmentModal } from '../components/AdjustmentModal'

const TYPE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'sale', label: 'Sale' },
  { value: 'withdrawal', label: 'Withdrawal' },
  { value: 'withdrawal_reversal', label: 'Reversal' },
  { value: 'adjustment', label: 'Adjustment' },
  { value: 'clip_reward', label: 'Clip reward' },
]

interface LedgerCsvRow {
  id: string
  type: string
  amount: number
  reference_type: string
  reference_id: string
  manual_reference: string
  creator: string
  balance_before: number
  balance_after: number
  created_at: string
}

const CSV_COLUMNS: readonly CsvColumn<LedgerCsvRow>[] = [
  { key: 'id', label: 'Ledger entry' },
  { key: 'type', label: 'Type' },
  { key: 'amount', label: 'Amount (INR)' },
  { key: 'reference_type', label: 'Reference type' },
  { key: 'reference_id', label: 'Reference id' },
  { key: 'manual_reference', label: 'Manual reference' },
  { key: 'creator', label: 'Creator' },
  { key: 'balance_before', label: 'Balance before (INR)' },
  { key: 'balance_after', label: 'Balance after (INR)' },
  { key: 'created_at', label: 'Created (UTC)' },
]

export function TransactionsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [adjustOpen, setAdjustOpen] = useState(false)
  const csv = useAdminCsvExport<LedgerCsvRow>()

  const state = parseTransactionsListUrl(searchParams)
  const search = state.q ?? ''
  const type = state.filters.type ?? 'all'
  const page = state.page
  const iso = transactionsRangeToIso(state.from, state.to)

  const list = useAdminTransactions(type, iso.from, iso.to, search, page)
  const totals = useAdminTransactionsTotals(type, iso.from, iso.to, search)

  function apply(next: ReturnType<typeof parseTransactionsListUrl>) {
    setSearchParams(serializeTransactionsListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || type !== 'all' || Boolean(state.from) || Boolean(state.to)

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'type',
      label: 'Type',
      options: TYPE_OPTIONS,
      value: type === 'all' ? '' : type,
    },
  ]

  const columns: readonly DataTableColumn<AdminTransactionRow>[] = useMemo(
    () => [
      {
        key: 'entry',
        header: 'Entry',
        render: (row) => {
          const meta = ledgerTypeMeta(row.type)
          return (
            <div className="min-w-0 max-w-64">
              <div className="flex items-center gap-2">
                <StatusPill tone={meta.tone} label={meta.label} />
                <span className="truncate text-xs tabular-nums text-muted" title={row.id}>
                  {row.id.slice(0, 12)}
                </span>
              </div>
              {row.item_title ? (
                <p className="mt-0.5 truncate text-[11px] leading-3 text-muted" title={row.item_title}>
                  {row.item_title}
                </p>
              ) : null}
              {row.manual_reference ? (
                <p className="mt-0.5 truncate text-[11px] leading-3 text-muted tabular-nums" title={row.manual_reference}>
                  {row.reference_type === 'withdrawal' ? 'UTR' : ''} {row.manual_reference}
                </p>
              ) : null}
            </div>
          )
        },
      },
      {
        key: 'creator',
        header: 'Creator',
        render: (row) => (
          <div className="min-w-0 max-w-44">
            <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
              {row.creator_name}
            </p>
            <p className="truncate text-xs leading-4 text-muted">
              {row.creator_username ? `@${row.creator_username}` : row.creator_id.slice(0, 12)}
            </p>
          </div>
        ),
      },
      {
        key: 'amount',
        header: 'Amount',
        align: 'right',
        render: (row) => (
          <Amount value={row.amount} signed tone={ledgerSignTone(row.amount)} className="font-medium" />
        ),
      },
      {
        key: 'balance_after',
        header: 'Balance after',
        align: 'right',
        render: (row) => <Amount value={row.balance_after} className="font-semibold" />,
      },
      {
        key: 'created',
        header: 'Created',
        render: (row) => <span className="text-xs leading-4 text-muted">{formatDate(row.created_at)}</span>,
      },
    ],
    [],
  )

  function handleExport() {
    csv.export({
      filename: csvFilename('transactions'),
      rows: rows.map((row) => ({
        id: row.id,
        type: row.type,
        amount: row.amount,
        reference_type: row.reference_type ?? '',
        reference_id: row.reference_id ?? '',
        manual_reference: row.manual_reference ?? '',
        creator: row.creator_name ? row.creator_name : row.creator_username ? `@${row.creator_username}` : row.creator_id,
        balance_before: row.balance_before,
        balance_after: row.balance_after,
        created_at: row.created_at,
      })),
      columns: CSV_COLUMNS,
    })
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Transactions & Ledger"
          description="Every immutable ledger entry: captured sales, clip rewards, withdrawals, reversal corrections and manual adjustments. Each entry carries its balance before and after."
          actions={
            <Button
              variant="primary"
              size="md"
              className="min-h-11"
              onPress={() => setAdjustOpen(true)}
            >
              <SlidersHorizontal className="size-4" aria-hidden="true" />
              New adjustment
            </Button>
          }
        />
        <PageMetaBar
          sources={[
            { label: 'Ledger entries are append-only and never edited', kind: 'authoritative' },
            { label: 'Creator balances are derived from these entries', kind: 'derived' },
            { label: 'Platform totals are derived over the same filter window', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setTransactionsSearch(state, value))}
          placeholder="Search ledger, reference id, creator or UTR…"
          label="Search ledger"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'type') apply(setTransactionsType(state, value))
          }}
          onDateRangeChange={(from, to) => apply(setTransactionsDateRange(state, from, to))}
        />
      </div>

      {totals.data ? (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Derived platform total">
          <TotalsItem label="Net" value={<Amount value={totals.data.net} tone={ledgerSignTone(totals.data.net)} />} />
          <TotalsItem label="Credits" value={<Amount value={totals.data.credits} tone="positive" />} />
          <TotalsItem label="Debits" value={<Amount value={Math.abs(totals.data.debits)} />} />
          <TotalsItem label="Entries" value={<span className="font-semibold tabular-nums text-foreground">{totals.data.count}</span>} />
        </dl>
      ) : null}

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load the ledger"
          description="Something went wrong while fetching transactions. Please try again."
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={filtering ? 'No entries match your filters' : 'No ledger entries yet'}
          description={
            filtering
              ? 'Try a different search, type or date window.'
              : 'Entries appear here once the first payment is captured.'
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-4 text-muted" role="status">
              {total} {total === 1 ? 'entry' : 'entries'}
            </p>
            <Button
              variant="secondary"
              size="md"
              className="min-h-11"
              onPress={handleExport}
            >
              <FileDown className="size-4" aria-hidden="true" />
              Export page as CSV
            </Button>
          </div>
          <DataTable
            ariaLabel="Transactions ledger"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={(row) => ledgerReferenceHref(row.reference_type, row.reference_id) ?? ''}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setTransactionsPage(state, next))}
            itemLabel="entries"
          />
        </>
      )}

      <AdjustmentModal isOpen={adjustOpen} onClose={() => setAdjustOpen(false)} />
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