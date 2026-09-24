import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { Card } from '../../../../components/ui/Card'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { adminQueryKeys } from '../../lib/invalidation'
import {
  fetchAdminAudit,
  fetchAdminBalances,
  fetchAdminBookings,
  fetchAdminCreators,
  fetchAdminOrders,
  fetchAdminPayments,
  fetchAdminProducts,
  fetchAdminProfit,
  fetchAdminReconciliationFindings,
  fetchAdminRevenueSummary,
  fetchAdminSessions,
  fetchAdminTransactions,
  fetchAdminTransactionsTotals,
  fetchAdminWithdrawalStats,
  fetchAdminWithdrawals,
  fetchAdminPlatformStats,
} from '../../lib/api'

/**
 * Dev-only benchmark harness (Phase 16). Reachable at ?view=benchmark in a
 * dev build only — the route branch is gated on import.meta.env.DEV, so the
 * page is unreachable in production (its imports still ship with the bundle,
 * but they reuse the shared component pool and api.ts fetch wrappers already
 * loaded by live admin views). Downloads are excluded intentionally
 * (server-bounded first page only).
 *
 * Budgets mirror supabase/tests/admin_performance_regression.sql:
 *   - list RPC page 0 (generous real-project scale is asserted by the SQL
 *     suite with a 10k-order seed; this harness is a fast local probe)
 *   - first stale cache "refetch to updated" round-trip (informational —
 *     includes network latency; the 400 ms budget is the SQL-measured server
 *     side of the first stale page).
 */

const LIST_BUDGET_MS = 2000
const REFETCH_BUDGET_MS = 1200

interface LatencyRow {
  name: string
  ms: number | null
  ok: boolean
  error: string | null
}

interface RefetchRow {
  label: string
  ms: number | null
  ok: boolean
  error: string | null
}

const latencyColumns: readonly DataTableColumn<LatencyRow>[] = [
  {
    key: 'name',
    header: 'RPC (page 0)',
    render: (row) => <span className="font-mono text-foreground">{row.name}</span>,
  },
  {
    key: 'ms',
    header: 'Latency',
    align: 'right',
    render: (row) => (
      <span className="tabular-nums text-muted">{row.ms === null ? '—' : `${row.ms.toFixed(0)} ms`}</span>
    ),
  },
  {
    key: 'budget',
    header: `Budget ${LIST_BUDGET_MS} ms`,
    align: 'right',
    render: (row) => {
      if (row.ms === null) return <StatusPill tone="slate" label="pending" />
      if (!row.ok) return <StatusPill tone="red" label="error" />
      return row.ms <= LIST_BUDGET_MS ? <StatusPill tone="green" label="PASS" /> : <StatusPill tone="red" label="FAIL" />
    },
  },
  {
    key: 'error',
    header: 'Detail',
    render: (row) => (row.error ? <span className="text-danger">{row.error}</span> : <span className="text-muted">ok</span>),
  },
]

const refetchColumns: readonly DataTableColumn<RefetchRow>[] = [
  {
    key: 'label',
    header: 'Surface',
    render: (row) => <span className="font-mono text-foreground">{row.label}</span>,
  },
  {
    key: 'ms',
    header: 'Invalidate → updated',
    align: 'right',
    render: (row) => (
      <span className="tabular-nums text-muted">{row.ms === null ? '—' : `${row.ms.toFixed(0)} ms`}</span>
    ),
  },
  {
    key: 'budget',
    header: `Budget ${REFETCH_BUDGET_MS} ms`,
    align: 'right',
    render: (row) => {
      if (row.ms === null) return <StatusPill tone="slate" label="pending" />
      if (!row.ok) return <StatusPill tone="red" label="error" />
      return row.ms <= REFETCH_BUDGET_MS ? <StatusPill tone="green" label="PASS" /> : <StatusPill tone="amber" label="warn" />
    },
  },
  {
    key: 'error',
    header: 'Detail',
    render: (row) => (row.error ? <span className="text-danger">{row.error}</span> : <span className="text-muted">ok</span>),
  },
]

function rpcWindow(): { from: string; to: string } {
  const to = new Date().toISOString().slice(0, 10)
  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  return { from, to }
}

export function BenchmarkPage() {
  const queryClient = useQueryClient()
  const [latency, setLatency] = useState<LatencyRow[]>([])
  const [refetches, setRefetches] = useState<RefetchRow[]>([])
  const [isRunning, setIsRunning] = useState(false)

  const run = useCallback(async () => {
    setIsRunning(true)
    setLatency([])
    setRefetches([])
    const { from, to } = rpcWindow()

    const latencyCases: readonly { name: string; run: () => Promise<unknown> }[] = [
      { name: 'admin_withdrawal_stats', run: () => fetchAdminWithdrawalStats() },
      { name: 'admin_withdrawals', run: () => fetchAdminWithdrawals({}) },
      { name: 'admin_creators', run: () => fetchAdminCreators({}) },
      { name: 'admin_products', run: () => fetchAdminProducts({}) },
      { name: 'admin_sessions', run: () => fetchAdminSessions({}) },
      { name: 'admin_orders', run: () => fetchAdminOrders({}) },
      { name: 'admin_bookings', run: () => fetchAdminBookings({}) },
      { name: 'admin_payments', run: () => fetchAdminPayments({}) },
      { name: 'admin_transactions', run: () => fetchAdminTransactions({}) },
      { name: 'admin_transactions_totals', run: () => fetchAdminTransactionsTotals({}) },
      { name: 'admin_balances', run: () => fetchAdminBalances({}) },
      { name: 'admin_reconciliation_findings', run: () => fetchAdminReconciliationFindings({}) },
      { name: 'admin_audit', run: () => fetchAdminAudit({}) },
      { name: 'admin_revenue_summary', run: () => fetchAdminRevenueSummary({ from, to, bucket: 'day' }) },
      { name: 'admin_profit', run: () => fetchAdminProfit({ from, to, bucket: 'day' }) },
    ]

    const latencyRows: LatencyRow[] = []
    for (const c of latencyCases) {
      const t0 = performance.now()
      try {
        await c.run()
        latencyRows.push({ name: c.name, ms: performance.now() - t0, ok: true, error: null })
      } catch (err) {
        latencyRows.push({ name: c.name, ms: performance.now() - t0, ok: false, error: message(err) })
      }
    }
    setLatency(latencyRows)

    const refetchCases: readonly { label: string; queryKey: readonly unknown[]; run: () => Promise<unknown> }[] = [
      {
        label: 'admin-withdrawals',
        queryKey: adminQueryKeys.withdrawals('', 'all', null, null, 0),
        run: () => fetchAdminWithdrawals({}),
      },
      {
        label: 'admin-orders',
        queryKey: adminQueryKeys.orders('', 'all', 'any', null, null, null, 0),
        run: () => fetchAdminOrders({}),
      },
      {
        label: 'admin-overview-30d',
        queryKey: adminQueryKeys.overview(from, to),
        run: () => fetchAdminPlatformStats(from, to),
      },
    ]

    const refetchRows: RefetchRow[] = []
    for (const c of refetchCases) {
      try {
        await queryClient.fetchQuery({ queryKey: c.queryKey, queryFn: c.run, staleTime: Infinity })
        const t0 = performance.now()
        await queryClient.refetchQueries({ queryKey: c.queryKey, type: 'all' })
        refetchRows.push({ label: c.label, ms: performance.now() - t0, ok: true, error: null })
      } catch (err) {
        refetchRows.push({ label: c.label, ms: null, ok: false, error: message(err) })
      }
    }
    setRefetches(refetchRows)

    setIsRunning(false)
  }, [queryClient])

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Performance harness"
          description="DEV ONLY — local latency probe for every admin list RPC (page 0) and the client-side invalidation round-trip. The authoritative budget checks run seed-scaled in the SQL regression suite."
          actions={
            <Button variant="secondary" size="md" className="min-h-11" isDisabled={isRunning} isPending={isRunning} onPress={() => void run()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Run
            </Button>
          }
        />
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-separator px-4 py-3 sm:px-6">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
            List RPC latency <span className="font-mono text-sm text-muted">≤ {LIST_BUDGET_MS} ms</span>
          </h2>
        </div>
        <DataTable ariaLabel="Admin list RPC latency" columns={latencyColumns} rows={latency} rowKey={(row) => row.name} />
      </Card>

      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-separator px-4 py-3 sm:px-6">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
            Stale-cache refetch <span className="font-mono text-sm text-muted">invalidated → updated</span>
          </h2>
          <p className="mt-1 text-sm leading-5 text-muted">
            Wall-clock time from invalidation to the query re-observing fresh data (includes network latency; the
            400 ms Phase 16 budget is the SQL-measured server render of the first stale page).
          </p>
        </div>
        <DataTable ariaLabel="Admin stale-cache refetch round trip" columns={refetchColumns} rows={refetches} rowKey={(row) => row.label} />
      </Card>
    </div>
  )
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}