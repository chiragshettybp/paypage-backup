import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Radio, Zap } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { Card } from '../../../../components/ui/Card'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { supabase } from '../../../../lib/supabase'
import { ADMIN_REALTIME_WATCHED_TABLES, adminQueryKeys, adminRealtimeRegistry } from '../../lib/invalidation'
import {
  fetchAdminProducts,
  fetchAdminReconciliationFindings,
  fetchAdminSessions,
} from '../../lib/api'

/**
 * Dev-only realtime smoke tool (Phase 16). Reachable at ?view=smoke in a dev
 * build only. Fires a real INSERT through an admin-authorised probe RPC
 * (SECURITY DEFINER + is_admin() gate — the closest production-safe analog of
 * a service-role write, since no service_role key exists), then measures how
 * long the live pipeline takes to reach the mounted admin list query:
 *
 *   postgres_changes event -> useAdminRealtime batcher -> registry.invalidate
 *     -> TanStack refetch -> dataUpdatedAt moves
 *
 * Budget is 3000 ms (Phase 16 acceptance: cache invalidation within 3 s).
 * The probe row is deleted immediately after (self-healing purges any stale
 * leftovers on the next run). Only the three safe watched tables are
 * probeable; money tables are intentionally excluded.
 */

const SMOKE_BUDGET_MS = 3000

interface RegistryRow {
  table: string
  notice: string | null
}

interface ProbeResult {
  table: string
  ok: boolean
  ms: number | null
  detail: string | null
}

const PROBE_SURFACES = [
  {
    table: 'reconciliation_findings' as const,
    label: 'admin-reconciliation-findings',
    description: 'Flagship watched table — probe writes a low-severity, labelled platform finding.',
    queryKey: adminQueryKeys.reconciliationFindings('all', 'all', 0),
    fetch: () => fetchAdminReconciliationFindings({ status: 'open', kind: 'all' }),
  },
  {
    table: 'products' as const,
    label: 'admin-products',
    description: 'Probe writes a draft product owned by the acting admin.',
    queryKey: adminQueryKeys.products('', 'all', null, null, 0),
    fetch: () => fetchAdminProducts({}),
  },
  {
    table: 'sessions' as const,
    label: 'admin-sessions',
    description: 'Probe writes an inactive session owned by the acting admin.',
    queryKey: adminQueryKeys.sessions('', 'all', 0),
    fetch: () => fetchAdminSessions({}),
  },
] as const

const registryColumns: readonly DataTableColumn<RegistryRow>[] = [
  {
    key: 'table',
    header: 'Watched table',
    render: (row) => <span className="font-mono text-foreground">{row.table}</span>,
  },
  {
    key: 'notice',
    header: 'Realtime notice',
    render: (row) => (row.notice ? <span className="text-muted">{row.notice}</span> : <span className="text-muted">— (quiet)</span>),
  },
]

export function RealtimeSmokePage() {
  const queryClient = useQueryClient()
  const mountedRef = useRef(false)
  const [results, setResults] = useState<Record<string, ProbeResult>>({})
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Prime the real production queries so the invalidation/refetch pipeline is
  // exercised end to end against the same keys the admin surfaces use.
  const productQuery = useQuery({
    queryKey: PROBE_SURFACES[1].queryKey,
    queryFn: PROBE_SURFACES[1].fetch,
  })
  const sessionQuery = useQuery({
    queryKey: PROBE_SURFACES[2].queryKey,
    queryFn: PROBE_SURFACES[2].fetch,
  })
  const findingsQuery = useQuery({
    queryKey: PROBE_SURFACES[0].queryKey,
    queryFn: PROBE_SURFACES[0].fetch,
  })
  const queriesReady = productQuery.isSuccess && sessionQuery.isSuccess && findingsQuery.isSuccess

  const clearResult = useCallback((table: string) => {
    setResults((prev) => {
      const next = { ...prev }
      delete next[table]
      return next
    })
  }, [])

  const probe = useCallback(
    async (surface: (typeof PROBE_SURFACES)[number]) => {
      setBusy(surface.table)
      const baseline = queryClient.getQueryState(surface.queryKey)?.dataUpdatedAt ?? 0
      const tStart = Date.now()

      let probeId: string | null = null
      try {
        const { data, error } = await supabase.rpc('admin__smoke_probe', { p_table: surface.table })
        if (error) throw error
        probeId = (data as { id: string }).id

        const updatedAt = await waitForUpdate(queryClient, surface.queryKey, baseline, tStart, SMOKE_BUDGET_MS)
        if (mountedRef.current) {
          setResults((prev) => ({
            ...prev,
            [surface.table]: {
              table: surface.table,
              ok: true,
              ms: updatedAt - tStart,
              detail: `cache invalidated + refetched in ${updatedAt - tStart} ms`,
            },
          }))
        }
      } catch (err) {
        if (mountedRef.current) {
          setResults((prev) => ({
            ...prev,
            [surface.table]: {
              table: surface.table,
              ok: false,
              ms: null,
              detail: err instanceof Error ? err.message : String(err),
            },
          }))
        }
      } finally {
        if (probeId) {
          try {
            await supabase.rpc('admin__smoke_probe_remove', { p_table: surface.table, p_id: probeId })
          } catch {
            // Leftover probes self-heal on the next probe run.
          }
        }
        if (mountedRef.current) setBusy(null)
      }
    },
    [queryClient],
  )

  const registryRows: RegistryRow[] = ADMIN_REALTIME_WATCHED_TABLES.map((table) => ({
    table,
    notice: adminRealtimeRegistry[table].notice,
  }))

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Realtime smoke tool"
          description="DEV ONLY — proves postgres_changes events invalidate the exact admin queries within 3 s. Required living context: this page runs inside AdminLayout, so the realtime listener is live."
          actions={
            <StatusPill tone={queriesReady ? 'green' : 'amber'} label={queriesReady ? 'listener live' : 'priming lists…'} />
          }
        />
      </div>

      {!queriesReady ? (
        <Card padding="md">
          <p className="text-sm leading-5 text-muted">Waiting for the three probeable list queries to finish priming…</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {PROBE_SURFACES.map((surface) => {
            const result = results[surface.table]
            const isBusy = busy === surface.table
            return (
              <Card key={surface.table} className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold leading-5 text-foreground">{surface.label}</h3>
                    <p className="mt-1 text-xs leading-4 text-muted">{surface.description}</p>
                  </div>
                  <Zap className="size-4 shrink-0 text-muted" aria-hidden="true" />
                </div>
                {result ? (
                  <div className="flex items-center gap-2">
                    <StatusPill tone={result.ok ? 'green' : 'red'} label={result.ok ? `PASS ${result.ms} ms` : 'FAIL'} />
                    <span className="text-xs leading-4 text-muted">{result.detail}</span>
                  </div>
                ) : isBusy ? (
                  <StatusPill tone="amber" label="probing…" />
                ) : null}
                <div className="mt-auto flex gap-2">
                  <Button
                    variant={result?.ok ? 'secondary' : 'primary'}
                    size="md"
                    className="min-h-10 flex-1"
                    isDisabled={busy !== null}
                    isPending={isBusy}
                    onPress={() => void probe(surface)}
                  >
                    <Radio className="size-4" aria-hidden="true" />
                    Fire probe
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    className="min-h-10"
                    isDisabled={busy !== null || result === undefined}
                    onPress={() => clearResult(surface.table)}
                  >
                    Clear
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-separator px-4 py-3 sm:px-6">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Watched tables → registry</h2>
          <p className="mt-1 text-sm leading-5 text-muted">
            Source of truth: src/features/admin/lib/invalidation.ts (ADMIN_REALTIME_WATCHED_TABLES). The SQL regression
            suite asserts the supabase_realtime publication contains exactly this set.
          </p>
        </div>
        <DataTable ariaLabel="Admin realtime registry" columns={registryColumns} rows={registryRows} rowKey={(row) => row.table} />
      </Card>
    </div>
  )
}

async function waitForUpdate(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKey: readonly unknown[],
  baseline: number,
  tStart: number,
  budget: number,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const poll = () => {
      const state = queryClient.getQueryState(queryKey)
      if (state && state.dataUpdatedAt > baseline) return resolve(Date.now())
      if (Date.now() - tStart > budget) {
        reject(new Error('cache did not refetch within the budget'))
        return
      }
      window.setTimeout(poll, 100)
    }
    poll()
  })
}