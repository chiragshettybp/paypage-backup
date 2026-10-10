import { Banknote, BellOff, CalendarClock, ShieldAlert } from 'lucide-react'
import { StatCard } from '../../../../features/dashboard/components/StatCard'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { cn } from '../../../../lib/utils'
import { formatDate } from '../../../../lib/format'
import type { ReconciliationSummary } from '../../lib/types'

interface HealthPaneProps {
  summary: ReconciliationSummary | null
}

function HealthValue({ count }: { count: number }) {
  return (
    <span className={cn('text-2xl font-bold leading-8 tracking-tight tabular-nums', count > 0 ? 'text-danger' : 'text-foreground')}>
      {count}
    </span>
  )
}

/**
 * Operational health pane (arch §18.7): the four coarse danger signals any
 * admin should see first, sourced from the reconciliation read path's summary,
 * followed by the last sweep's meta.
 */
export function HealthPane({ summary }: HealthPaneProps) {
  const health = summary?.health
  const lastRun = summary?.last_run

  return (
    <section
      aria-label="Operational health"
      className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Operational health</h2>
        <p className="text-xs leading-4 text-muted">
          {lastRun
            ? `Last sweep ${formatDate(lastRun.ran_at)} · ${lastRun.findings_found} finding${lastRun.findings_found === 1 ? '' : 's'}`
            : 'No sweep run yet — run one to surface drift.'}
        </p>
      </div>

      <StatGrid className="sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={CalendarClock}
          label="Aged payments"
          value={<HealthValue count={health?.aged_payments ?? 0} />}
          hint="Pending or authorized payments stuck over two days"
        />
        <StatCard
          icon={ShieldAlert}
          label="Slot-unavailable orphans"
          value={<HealthValue count={health?.orphan_slot_unavailable ?? 0} />}
          hint="failed booking with captured payment"
        />
        <StatCard
          icon={Banknote}
          label="Stale approved withdrawals"
          value={<HealthValue count={health?.approved_stale_withdrawals ?? 0} />}
          hint="Approved withdrawals unpaid for over 7 days"
        />
        <StatCard
          icon={BellOff}
          label="Webhook failures"
          value={<HealthValue count={health?.webhook_failures ?? 0} />}
          hint="gateway failure events, last 7 days"
        />
      </StatGrid>
    </section>
  )
}