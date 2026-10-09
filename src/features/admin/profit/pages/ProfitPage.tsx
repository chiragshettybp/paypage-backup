import { useMemo } from 'react'
import { Banknote, Download, Percent, RefreshCw, Wallet } from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { StatCard } from '../../../dashboard/components/StatCard'
import { StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { Card } from '../../../../components/ui/Card'
import { Amount } from '../../../../components/ui/Amount'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { Chart, ChartSkeleton } from '../../../../components/ui/Chart'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { csvFilename } from '../../../../lib/csv'
import { useAdminCsvExport } from '../../../admin/hooks/useAdminCsvExport'
import { cn } from '../../../../lib/utils'
import { REPORT_BUCKETS, toRpcRange } from '../../reporting/lib/period'
import { useReportPeriod } from '../../reporting/hooks/useReportPeriod'
import { useAdminProfit } from '../../reporting/hooks/useAdminReporting'
import type { AdminProfitBucketRow } from '../../lib/types'

const BUCKET_OPTIONS = REPORT_BUCKETS

const columns: readonly DataTableColumn<AdminProfitBucketRow>[] = [
  {
    key: 'bucket_start',
    header: 'Period',
    render: (row) => <span className="font-medium text-foreground">{row.bucket_start}</span>,
  },
  {
    key: 'collected',
    header: 'Platform take',
    align: 'right',
    render: (row) => <Amount value={row.collected} />,
  },
  {
    key: 'gateway_fee_total',
    header: 'Gateway fees',
    align: 'right',
    render: (row) => <Amount value={row.gateway_fee_total} tone="negative" />,
  },
  {
    key: 'profit',
    header: 'Profit',
    align: 'right',
    render: (row) => <Amount value={row.profit} tone={row.profit >= 0 ? 'positive' : 'negative'} />,
  },
  {
    key: 'actual_rows',
    header: 'Actual / est.',
    align: 'right',
    render: (row) => (
      <span className="tabular-nums text-muted">
        {row.actual_rows}/{row.estimated_rows}
      </span>
    ),
  },
]

interface ProfitCsvRow {
  period: string
  collected: number
  gateway_fee_actual: number
  gateway_fee_estimated: number
  gateway_fee_total: number
  profit: number
}

export function ProfitPage() {
  const period = useReportPeriod()
  const csv = useAdminCsvExport<ProfitCsvRow>()

  const rangeDisabled = period.error !== null
  const usedRange = rangeDisabled ? null : period.range
  const rpcRange = usedRange ? toRpcRange(usedRange) : null

  const query = useAdminProfit({
    from: rpcRange?.from ?? '',
    to: rpcRange?.to ?? '',
    bucket: period.bucket,
    enabled: rpcRange !== null && !rangeDisabled,
  })

  const data = query.data

  const chartData = useMemo(() => {
    if (!data?.buckets.length) return null
    return {
      labels: data.buckets.map((b) => b.bucket_start),
      series: [
        { name: 'Platform take', fill: 'var(--accent)', values: data.buckets.map((b) => b.collected) },
        { name: 'Profit', fill: 'var(--success)', values: data.buckets.map((b) => b.profit) },
      ],
    }
  }, [data])

  const profitMargin = useMemo(() => {
    if (!data || data.totals.collected <= 0) return null
    return (data.totals.profit / data.totals.collected) * 100
  }, [data])

  const handleRefresh = (): void => {
    void query.refetch()
  }

  const handleExport = (): void => {
    if (!data) return
    const rows: ProfitCsvRow[] = data.buckets.map((b) => ({
      period: b.bucket_start,
      collected: b.collected,
      gateway_fee_actual: b.gateway_fee_actual,
      gateway_fee_estimated: b.gateway_fee_estimated,
      gateway_fee_total: b.gateway_fee_total,
      profit: b.profit,
    }))
    csv.export({
      filename: csvFilename('profit'),
      rows,
      columns: [
        { key: 'period', label: 'Period' },
        { key: 'collected', label: 'Platform take (INR)' },
        { key: 'gateway_fee_actual', label: 'Gateway fees actual (INR)' },
        { key: 'gateway_fee_estimated', label: 'Gateway fees estimated (INR)' },
        { key: 'gateway_fee_total', label: 'Gateway fees total (INR)' },
        { key: 'profit', label: 'Profit (INR)' },
      ],
    })
  }

  const isLoading = rangeDisabled || (query.isLoading && !query.data)
  const isError = rangeDisabled === false && query.isError && !query.data

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Profit & take"
          description="What the platform keeps after gateway fees. Profit is derived — the gateway cost is the actual Razorpay fee when recorded, and the configured default rate otherwise."
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="md"
                className="min-h-11"
                isDisabled={isLoading || isError}
                isPending={query.isFetching && !isLoading}
                onPress={handleRefresh}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Refresh
              </Button>
              <Button
                variant="secondary"
                size="md"
                className="min-h-11"
                isDisabled={!data || data.buckets.length === 0}
                onPress={handleExport}
              >
                <Download className="size-4" aria-hidden="true" />
                Export
              </Button>
            </div>
          }
        />
        <PageMetaBar
          sources={[
            { label: 'Captured payments', kind: 'authoritative' },
            { label: 'Profit derived from recorded fee + default rate', kind: 'derived' },
          ]}
          updatedAt={data?.generated_at}
        />
      </div>

      {data ? <EstimateBanner estimates={data.estimates} /> : null}

      <div className="flex flex-wrap items-end gap-3">
        <ReportPeriodControls period={period} />
      </div>

      {period.error ? (
        <p role="alert" className="text-sm font-medium leading-5 text-danger">
          {period.error}
        </p>
      ) : null}

      <StatCards data={data} isLoading={isLoading} profitMargin={profitMargin} />

      <Card padding="none" className="overflow-hidden">
        <div className="border-b border-separator px-4 py-3 sm:px-6">
          <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Trend</h2>
        </div>
        {isLoading ? (
          <div className="p-4 sm:p-6">
            <ChartSkeleton height={260} />
          </div>
        ) : isError ? (
          <div className="p-4 sm:p-6">
            <ErrorState
              title="Profit trend unavailable"
              description={query.error?.message ?? 'Something went wrong while fetching this information.'}
              onRetry={handleRefresh}
              isRetrying={query.isFetching}
            />
          </div>
        ) : chartData ? (
          <div className="p-4 sm:p-6">
            <Chart
              ariaLabel={`Profit trend: platform take vs profit by ${data?.bucket} over the selected period`}
              labels={chartData.labels}
              series={chartData.series}
            />
          </div>
        ) : (
          <EmptyState
            icon={Banknote}
            title="No profit to show in this period"
            description="Captured payments appear here as soon as buyers complete a purchase."
          />
        )}
      </Card>

      {!isLoading && !isError && data && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator px-4 py-3 sm:px-6">
            <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">
              {bucketLabel(period.bucket)} breakdown
            </h2>
            <span className="text-xs leading-4 text-muted tabular-nums">{data.totals.count} sales</span>
          </div>
          <DataTable ariaLabel="Profit breakdown" columns={columns} rows={data.buckets} rowKey={(row) => row.bucket_start} />
        </Card>
      )}
    </div>
  )
}

function bucketLabel(bucket: 'day' | 'week' | 'month'): string {
  return bucket === 'day' ? 'Daily' : bucket === 'week' ? 'Weekly' : 'Monthly'
}

function EstimateBanner({ estimates }: { estimates: { razorpay_fee_rate: number; actual_rows: number; estimated_rows: number } }) {
  return (
    <Card padding="md" className="flex flex-wrap items-center gap-3">
      <StatusPill tone={estimates.estimated_rows > 0 ? 'amber' : 'green'} label="Derived estimate" />
      <p className="text-sm leading-5 text-muted">
        Gateway cost uses the actual recorded Razorpay fee when available; otherwise the configured default rate of{' '}
        <span className="font-mono tabular-nums text-foreground">{estimates.razorpay_fee_rate}%</span> applies.
      </p>
      <p className="text-xs leading-4 text-muted tabular-nums">
        {estimates.actual_rows} with actual fee · {estimates.estimated_rows} estimated
      </p>
    </Card>
  )
}

function ReportPeriodControls({ period }: { period: ReturnType<typeof useReportPeriod> }) {
  const { range, activePreset, applyPreset, setRange, setBucket, bucket } = period
  const controlClass =
    'peer h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="profit-period-presets" className="text-sm font-medium leading-5 text-foreground">
          Period
        </label>
        <div className="inline-grid grid-cols-4 overflow-hidden rounded-xl border border-border bg-surface">
          {[
            { key: '7d', label: '7d' },
            { key: '30d', label: '30d' },
            { key: '90d', label: '90d' },
            { key: '365d', label: '12m' },
          ].map((preset) => {
            const active = preset.key === activePreset
            return (
              <button
                key={preset.key}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset.key as '7d' | '30d' | '90d' | '365d')}
                className={cn(
                  'h-11 px-2 text-xs font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
                  active ? 'bg-accent-soft text-accent-soft-foreground' : 'text-muted hover:text-foreground',
                )}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profit-period-from" className="text-sm font-medium leading-5 text-foreground">
            From
          </label>
          <input
            id="profit-period-from"
            type="date"
            value={range.from}
            onChange={(event) => setRange(event.target.value, range.to)}
            className={controlClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profit-period-to" className="text-sm font-medium leading-5 text-foreground">
            To
          </label>
          <input
            id="profit-period-to"
            type="date"
            min={range.from}
            value={range.to}
            onChange={(event) => setRange(range.from, event.target.value)}
            className={controlClass}
          />
        </div>
      </div>
      <div className="flex min-w-32 flex-col gap-1.5">
        <label htmlFor="profit-period-bucket" className="text-sm font-medium leading-5 text-foreground">
          Bucket
        </label>
        <div className="relative">
          <select
            id="profit-period-bucket"
            value={bucket}
            onChange={(event) => setBucket(event.target.value as 'day' | 'week' | 'month')}
            className={cn(controlClass, 'appearance-none pr-10')}
          >
            {BUCKET_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </>
  )
}

function StatCards({
  data,
  isLoading,
  profitMargin,
}: {
  data: ReturnType<typeof useAdminProfit>['data']
  isLoading: boolean
  profitMargin: number | null
}) {
  if (isLoading) {
    return (
      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <StatCardSkeleton key={index} />
        ))}
      </StatGrid>
    )
  }
  if (!data) return null

  const feeTotal = data.totals.gateway_fee_actual + data.totals.gateway_fee_estimated
  return (
    <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        icon={Wallet}
        label="Platform take"
        value={<Amount value={data.totals.collected} />}
        hint="Commission + transaction fees"
        source={{ label: 'Orders + bookings', kind: 'authoritative' }}
      />
      <StatCard
        icon={Percent}
        label="Profit"
        value={<Amount value={data.totals.profit} tone={data.totals.profit >= 0 ? 'positive' : 'negative'} />}
        hint={profitMargin !== null ? `Profit margin ${profitMargin.toFixed(1)}% of take` : 'No take to compute margin'}
        source={{ label: 'Profit', kind: 'derived' }}
      />
      <StatCard
        icon={Banknote}
        label="Gateway fees"
        value={<Amount value={feeTotal} tone="negative" />}
        hint={`${data.totals.gateway_fee_actual} actual · ${data.totals.gateway_fee_estimated} estimated`}
        source={{ label: 'Razorpay fee data', kind: 'authoritative' }}
      />
      <StatCard
        icon={Banknote}
        label="Gross revenue"
        value={<Amount value={data.totals.gross} />}
        hint={`${data.totals.count} sales`}
        source={{ label: 'Orders + bookings', kind: 'authoritative' }}
      />
    </StatGrid>
  )
}