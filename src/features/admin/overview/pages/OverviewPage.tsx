import { useMemo } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import { RotateCw } from 'lucide-react'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { useAdminOverview } from '../../hooks/useAdminOverview'
import { AlertsPane, AlertsPaneSkeleton } from '../components/AlertsPane'
import { ActivityPanels } from '../components/ActivityPanels'
import { PeriodSelector } from '../components/PeriodSelector'
import { StatsGrid } from '../components/StatsGrid'
import { useAdminApprovedQueue } from '../hooks/useAdminApprovedQueue'
import { useAdminOverviewPeriod } from '../hooks/useAdminOverviewPeriod'
import { deriveAlerts } from '../lib/alerts'
import { toRpcRange } from '../lib/period'
import type { AdminPlatformStats } from '../../lib/types'

const SOURCES = [
  { label: 'Ledger', kind: 'authoritative' },
  { label: 'Orders', kind: 'authoritative' },
  { label: 'Payouts', kind: 'authoritative' },
] as const

function StatsGridSkeleton() {
  return (
    <StatGrid className="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-hidden="true">
      {Array.from({ length: 10 }).map((_, index) => (
        <StatCardSkeleton key={index} />
      ))}
    </StatGrid>
  )
}

function StatsSection({
  stats,
  rangeDisabled,
  onRetry,
}: {
  stats: UseQueryResult<AdminPlatformStats, Error>
  rangeDisabled: boolean
  onRetry: () => void
}) {
  if (rangeDisabled) return <StatsGridSkeleton />
  if (stats.isLoading && !stats.data) return <StatsGridSkeleton />
  if (stats.isError && !stats.data) {
    return (
      <ErrorState
        title="Platform stats unavailable"
        description={stats.error.message}
        onRetry={onRetry}
        isRetrying={stats.isFetching}
      />
    )
  }
  if (!stats.data) return null
  return <StatsGrid stats={stats.data} />
}

function AlertsSection({
  alerts,
  alertsReady,
  statsError,
  rangeDisabled,
  refreshing,
  onRetry,
}: {
  alerts: ReturnType<typeof deriveAlerts>
  alertsReady: boolean
  statsError: Error | null
  rangeDisabled: boolean
  refreshing: boolean
  onRetry: () => void
}) {
  if (rangeDisabled) return <AlertsPaneSkeleton />
  if (!alertsReady) {
    if (statsError) {
      return (
        <ErrorState
          title="Operational alerts unavailable"
          description={statsError.message}
          onRetry={onRetry}
          isRetrying={refreshing}
        />
      )
    }
    return <AlertsPaneSkeleton />
  }
  if (alerts.length === 0) return <AlertsPaneSkeleton />
  return <AlertsPane alerts={alerts} />
}

export function OverviewPage() {
  const period = useAdminOverviewPeriod()
  const rangeDisabled = period.error !== null
  const usedRange = rangeDisabled ? null : period.range
  const rpcRange = usedRange ? toRpcRange(usedRange) : null

  const stats = useAdminOverview({
    from: rpcRange?.from ?? '',
    to: rpcRange?.to ?? '',
    enabled: rpcRange !== null,
  })
  const approved = useAdminApprovedQueue()

  const alerts = useMemo(() => {
    if (!stats.data) return []
    if (!approved.data && !approved.isError) return []
    return deriveAlerts({
      stats: stats.data,
      approvedRows: approved.data?.rows ?? [],
      approvedUnavailable: Boolean(approved.isError && !approved.data),
    })
  }, [stats.data, approved.data, approved.isError])

  const alertsReady = Boolean(stats.data && (approved.data || approved.isError))
  const refreshing = stats.isFetching || approved.isFetching

  const handleRefresh = (): void => {
    void stats.refetch()
    void approved.refetch()
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Overview"
        description="Platform health at a glance — money in, money out, and what needs attention."
        actions={
          <Button
            variant="secondary"
            size="md"
            className="min-h-11"
            isDisabled={refreshing}
            isPending={refreshing}
            onPress={handleRefresh}
          >
            <RotateCw className="size-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />
      <PeriodSelector period={period} />
      <PageMetaBar sources={SOURCES} updatedAt={stats.data?.generated_at} />
      <StatsSection stats={stats} rangeDisabled={rangeDisabled} onRetry={handleRefresh} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ActivityPanels />
        </div>
        <AlertsSection
          alerts={alerts}
          alertsReady={alertsReady}
          statsError={stats.error}
          rangeDisabled={rangeDisabled}
          refreshing={refreshing}
          onRetry={handleRefresh}
        />
      </div>
    </div>
  )
}