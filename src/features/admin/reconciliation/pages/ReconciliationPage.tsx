import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { PAGE_SIZE } from '../../../../lib/api'
import { Pagination } from '../../../finance/components/Pagination'
import {
  parseReconciliationListUrl,
  serializeReconciliationListUrl,
  setReconciliationPage,
} from '../lib/reconciliationUrlState'
import { useAdminReconciliationFindings, useAdminRunReconciliation } from '../hooks/useAdminReconciliation'
import { HealthPane } from '../components/HealthPane'
import { FindingsTable } from '../components/FindingsTable'
import { ResolutionModal } from '../components/ResolutionModal'
import type { ReconciliationFindingRow } from '../../lib/types'

const STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
]

const KIND_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'ledger_invariant', label: 'Ledger invariant' },
  { value: 'capture_coverage', label: 'Capture coverage' },
  { value: 'order_symmetry', label: 'Order symmetry' },
  { value: 'withdrawal_debits', label: 'Withdrawal debits' },
  { value: 'fee_snapshot', label: 'Fee snapshot' },
  { value: 'dangling_identifier', label: 'Dangling reference' },
  { value: 'revenue_crosscheck', label: 'Revenue cross-check' },
  { value: 'orphan_payments', label: 'Orphan payment' },
]

export function ReconciliationPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [selected, setSelected] = useState<ReconciliationFindingRow | null>(null)

  const state = parseReconciliationListUrl(searchParams)
  const status = state.filters.status ?? 'open'
  const kind = state.filters.kind ?? 'all'
  const page = state.page

  const list = useAdminReconciliationFindings(status, kind, page)
  const sweep = useAdminRunReconciliation()

  function apply(next: ReturnType<typeof parseReconciliationListUrl>) {
    setSearchParams(serializeReconciliationListUrl(next), { replace: true })
  }

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const summary = list.data?.summary ?? null
  const filtering = status !== 'open' || kind !== 'all'

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'status',
      label: 'Status',
      options: STATUS_OPTIONS,
      value: status,
    },
    {
      key: 'kind',
      label: 'Kind',
      options: KIND_OPTIONS,
      value: kind === 'all' ? '' : kind,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <PageHeader
            title="Reconciliation"
            description="Drift against Razorpay surfaced by the sweep: capture coverage, orphan payments, fee snapshots, ledger invariants and operational health. Open findings are the ones to act on."
          />
          <Button
            variant="secondary"
            className="min-h-11"
            isDisabled={sweep.isPending}
            isPending={sweep.isPending}
            onPress={() => sweep.run()}
            aria-label="Run reconciliation sweep"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Run sweep
          </Button>
        </div>
        <PageMetaBar
          sources={[
            {
              label: 'Sweep window caps at 90 days; money movements resolve through the guarded engines',
              kind: 'authoritative',
            },
            {
              label: 'Open count here mirrors the Overview card',
              kind: 'derived',
            },
          ]}
        />
      </div>

      {summary ? <HealthPane summary={summary} /> : null}

      <FilterBar
        filters={filters}
        onFilterChange={(key, value) => {
          const filters = { ...state.filters }
          if (value === 'open' || value === '') delete filters[key]
          else filters[key] = value
          apply(setReconciliationPage({ ...state, q: undefined, filters }, 0))
        }}
      />

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load findings"
          description={
            list.error
              ? `Something went wrong while fetching the reconciliation findings. Please try again. (${list.error.message})`
              : 'Something went wrong while fetching the reconciliation findings. Please try again.'
          }
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title={filtering ? 'No findings match these filters' : 'No drift found'}
          description={
            filtering
              ? 'Try a different status or kind filter.'
              : 'The platform ledger is clean — run a sweep to re-run the checks.'
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2" role="status">
            <p className="text-xs leading-4 text-muted">
              {total} {total === 1 ? 'finding' : 'findings'}
            </p>
            {summary ? (
              <>
                <StatusPill tone="amber" label={`${summary.open_total} open`} />
                <StatusPill tone="green" label={`${summary.resolved_total} resolved`} />
              </>
            ) : null}
          </div>
          <FindingsTable rows={rows} onResolve={setSelected} />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setReconciliationPage(state, next))}
            itemLabel="findings"
          />
        </>
      )}

      <ResolutionModal finding={selected} onClose={() => setSelected(null)} />
    </div>
  )
}