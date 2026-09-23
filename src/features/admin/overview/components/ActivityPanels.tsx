import type { ComponentType, ReactNode, SVGProps } from 'react'
import { CreditCard, Receipt, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Amount } from '../../../../components/ui/Amount'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { fullName, timeAgo } from '../../../../lib/format'
import { withdrawalStatusMeta } from '../../../finance/lib/status'
import { useAdminWithdrawals } from '../../withdrawals/hooks/useAdminWithdrawals'

type LucideIcon = ComponentType<SVGProps<SVGSVGElement>>

function PanelCard({
  title,
  icon: Icon,
  headerAction,
  children,
}: {
  title: string
  icon: LucideIcon
  headerAction?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-separator px-4 py-3">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold leading-5 text-foreground">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted">
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="truncate">{title}</span>
        </h3>
        {headerAction}
      </div>
      <div>{children}</div>
    </section>
  )
}

function ViewAllLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="shrink-0 text-xs font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
    >
      View all
    </Link>
  )
}

export function RecentWithdrawalsPanel() {
  const query = useAdminWithdrawals('', 'all', null, null, 0)
  const rows = query.data?.rows.slice(0, 5) ?? []

  return (
    <PanelCard title="Recent withdrawals" icon={Wallet} headerAction={<ViewAllLink to="/admin?view=withdrawals" />}>
      {query.isLoading && !query.data ? (
        <ListSkeleton rows={4} />
      ) : query.isError && !query.data ? (
        <div className="p-3">
          <ErrorState
            title="Withdrawals unavailable"
            description={query.error.message}
            onRetry={() => query.refetch()}
            isRetrying={query.isFetching}
          />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No withdrawals yet"
          description="Payout requests will show up here as creators request them."
        />
      ) : (
        <ul className="divide-y divide-separator">
          {rows.map((row) => {
            const meta = withdrawalStatusMeta(row.status)
            return (
              <li key={row.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium leading-5 text-foreground">
                    {fullName(row.creator_username)}
                  </p>
                  <StatusPill tone={meta.tone} label={meta.label} />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <Amount value={row.amount} className="text-sm" />
                  <span className="text-xs leading-4 text-muted">{timeAgo(row.created_at)}</span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </PanelCard>
  )
}

export function ModuleGuardPanel({
  title,
  icon: Icon,
  view,
  phase,
  moduleLabel,
}: {
  title: string
  icon: LucideIcon
  view: string
  phase: number
  moduleLabel: string
}) {
  return (
    <PanelCard title={title} icon={Icon} headerAction={<ViewAllLink to={`/admin?view=${view}`} />}>
      <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
        <p className="tabular-nums text-2xl font-bold leading-8 tracking-tight text-muted">—</p>
        <p className="max-w-[16rem] text-xs leading-4 text-muted">
          Live data lands with the {moduleLabel} module in Phase {phase}.
        </p>
      </div>
    </PanelCard>
  )
}

export function ActivityPanels() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <RecentWithdrawalsPanel />
      <ModuleGuardPanel title="Recent orders" icon={Receipt} view="orders" phase={8} moduleLabel="Orders" />
      <ModuleGuardPanel
        title="Recent payments"
        icon={CreditCard}
        view="payments"
        phase={9}
        moduleLabel="Payments"
      />
    </div>
  )
}