import { useMemo } from 'react'
import { Download, RefreshCw, TrendingUp } from 'lucide-react'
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
import { csvFilename } from '../../../../lib/csv'
import { useAdminCsvExport } from '../../../admin/hooks/useAdminCsvExport'
import { cn } from '../../../../lib/utils'
import { REPORT_BUCKETS, toRpcRange } from '../../reporting/lib/period'
import { useReportPeriod } from '../../reporting/hooks/useReportPeriod'
import { useReportFilters } from '../../reporting/hooks/useReportFilters'
import { useAdminRevenueSummary } from '../../reporting/hooks/useAdminReporting'
import type {
  AdminRevenueBucketRow,
  AdminRevenueCreatorRow,
  AdminRevenueFeeVersionRow,
  AdminRevenueProductRow,
  AdminRevenueSessionRow,
} from '../../lib/types'

const REVENUE_SOURCES = [
  { label: 'Orders', kind: 'authoritative' },
  { label: 'Bookings', kind: 'authoritative' },
] as const

const BUCKET_OPTIONS = REPORT_BUCKETS

interface RevenueCsvRow {
  period: string
  gross: number
  commission: number
  transaction_fee: number
  platform_take: number
  creator_net: number
  sales: number
}

function columnsForBucket(): readonly DataTableColumn<AdminRevenueBucketRow>[] {
  return [
    {
      key: 'bucket_start',
      header: 'Period',
      render: (row) => <span className="font-medium text-foreground">{row.bucket_start}</span>,
    },
    {
      key: 'gross',
      header: 'Gross',
      align: 'right',
      render: (row) => <Amount value={row.gross} />,
    },
    {
      key: 'commission',
      header: 'Commission',
      align: 'right',
      render: (row) => <Amount value={row.commission} />,
    },
    {
      key: 'transaction_fee',
      header: 'Txn fee',
      align: 'right',
      render: (row) => <Amount value={row.transaction_fee} />,
    },
    {
      key: 'platform_take',
      header: 'Platform take',
      align: 'right',
      render: (row) => <Amount value={row.platform_take} tone="positive" />,
    },
    {
      key: 'count',
      header: 'Sales',
      align: 'right',
      render: (row) => <span className="tabular-nums text-muted">{row.count}</span>,
    },
  ]
}

export function RevenuePage() {
  const period = useReportPeriod()
  const { creator, product, session, options, setFilter } = useReportFilters()
  const csv = useAdminCsvExport<RevenueCsvRow>()

  const rangeDisabled = period.error !== null
  const usedRange = rangeDisabled ? null : period.range
  const rpcRange = usedRange ? toRpcRange(usedRange) : null

  const query = useAdminRevenueSummary({
    from: rpcRange?.from ?? '',
    to: rpcRange?.to ?? '',
    bucket: period.bucket,
    creator: creator ?? undefined,
    product: product ?? undefined,
    session: session ?? undefined,
    enabled: rpcRange !== null && !rangeDisabled,
  })

  const data = query.data

  const chartData = useMemo(() => {
    if (!data?.buckets.length) return null
    return {
      labels: data.buckets.map((b) => b.bucket_start),
      series: [
        { name: 'Gross', fill: 'var(--accent)', values: data.buckets.map((b) => b.gross) },
        { name: 'Platform take', fill: 'var(--success)', values: data.buckets.map((b) => b.platform_take) },
      ],
    }
  }, [data])

  const handleRefresh = (): void => {
    void query.refetch()
  }

  const handleExport = (): void => {
    if (!data) return
    const rows: RevenueCsvRow[] = data.buckets.map((b) => ({
      period: b.bucket_start,
      gross: b.gross,
      commission: b.commission,
      transaction_fee: b.transaction_fee,
      platform_take: b.platform_take,
      creator_net: b.creator_net,
      sales: b.count,
    }))
    csv.export({
      filename: csvFilename('revenue'),
      rows,
      columns: [
        { key: 'period', label: 'Period' },
        { key: 'gross', label: 'Gross (INR)' },
        { key: 'commission', label: 'Commission (INR)' },
        { key: 'transaction_fee', label: 'Transaction fee (INR)' },
        { key: 'platform_take', label: 'Platform take (INR)' },
        { key: 'creator_net', label: 'Creator net (INR)' },
        { key: 'sales', label: 'Sales' },
      ],
    })
  }

  const isLoading = rangeDisabled || (query.isLoading && !query.data)
  const isError = rangeDisabled === false && query.isError && !query.data

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Revenue"
          description="Gross revenue breakdown by period, creator, product and session. All figures come from captured payments only — money that actually moved."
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
        <PageMetaBar sources={REVENUE_SOURCES} updatedAt={data?.generated_at} />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <ReportPeriodControls period={period} />
        <FilterSelects
          creator={creator}
          product={product}
          session={session}
          options={options}
          onFilterChange={setFilter}
        />
      </div>

      {period.error ? (
        <p role="alert" className="text-sm font-medium leading-5 text-danger">
          {period.error}
        </p>
      ) : null}

      <StatCards data={data} isLoading={isLoading} />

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
              title="Revenue trend unavailable"
              description={query.error?.message ?? 'Something went wrong while fetching this information.'}
              onRetry={handleRefresh}
              isRetrying={query.isFetching}
            />
          </div>
        ) : chartData ? (
          <div className="p-4 sm:p-6">
            <Chart
              ariaLabel={`Revenue trend: gross vs platform take by ${data?.bucket} over the selected period`}
              labels={chartData.labels}
              series={chartData.series}
            />
          </div>
        ) : (
          <EmptyState
            icon={TrendingUp}
            title="No revenue in this period"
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
          <DataTable
            ariaLabel="Revenue breakdown"
            columns={columnsForBucket()}
            rows={data.buckets}
            rowKey={(row) => row.bucket_start}
          />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <TopCreators rows={data?.by_creator ?? []} />
        <TopProducts rows={data?.by_product ?? []} />
        <TopSessions rows={data?.by_session ?? []} />
        <FeeVersions rows={data?.fee_versions ?? []} />
      </div>

      <PageMetaBar
        sources={[
          { label: 'Captured payments', kind: 'authoritative' },
          { label: 'Derived breakdowns', kind: 'derived' },
        ]}
        updatedAt={data?.generated_at}
      />
    </div>
  )
}

function bucketLabel(bucket: 'day' | 'week' | 'month'): string {
  return bucket === 'day' ? 'Daily' : bucket === 'week' ? 'Weekly' : 'Monthly'
}

function ReportPeriodControls({ period }: { period: ReturnType<typeof useReportPeriod> }) {
  const { range, activePreset, applyPreset, setRange, setBucket, bucket } = period
  const controlClass =
    'peer h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="report-period-presets" className="text-sm font-medium leading-5 text-foreground">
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
          <label htmlFor="report-period-from" className="text-sm font-medium leading-5 text-foreground">
            From
          </label>
          <input
            id="report-period-from"
            type="date"
            value={range.from}
            onChange={(event) => setRange(event.target.value, range.to)}
            className={controlClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-period-to" className="text-sm font-medium leading-5 text-foreground">
            To
          </label>
          <input
            id="report-period-to"
            type="date"
            min={range.from}
            value={range.to}
            onChange={(event) => setRange(range.from, event.target.value)}
            className={controlClass}
          />
        </div>
      </div>
      <div className="flex min-w-32 flex-col gap-1.5">
        <label htmlFor="report-period-bucket" className="text-sm font-medium leading-5 text-foreground">
          Bucket
        </label>
        <div className="relative">
          <select
            id="report-period-bucket"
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

function FilterSelects({
  creator,
  product,
  session,
  options,
  onFilterChange,
}: {
  creator: string | null
  product: string | null
  session: string | null
  options: ReturnType<typeof useReportFilters>['options']
  onFilterChange: (key: 'creator' | 'product' | 'session', value: string) => void
}) {
  const controlClass =
    'peer h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

  const renderSelect = (
    id: string,
    label: string,
    value: string | null,
    allLabel: string,
    items: readonly { id: string; label: string }[],
    onChange: (value: string) => void,
  ) => (
    <div key={id} className="flex min-w-40 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium leading-5 text-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        className={cn(controlClass, 'appearance-none pr-10')}
      >
        <option value="">{allLabel}</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </div>
  )

  return (
    <>
      {renderSelect('report-filter-creator', 'Creator', creator, 'All creators', options.creators, (value) =>
        onFilterChange('creator', value),
      )}
      {renderSelect('report-filter-product', 'Product', product, 'All products', options.products, (value) =>
        onFilterChange('product', value),
      )}
      {renderSelect('report-filter-session', 'Session', session, 'All sessions', options.sessions, (value) =>
        onFilterChange('session', value),
      )}
    </>
  )
}

function StatCards({
  data,
  isLoading,
}: {
  data: ReturnType<typeof useAdminRevenueSummary>['data']
  isLoading: boolean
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

  return (
    <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        icon={TrendingUp}
        label="Gross revenue"
        value={<Amount value={data.totals.gross} />}
        source={{ label: 'Captured payments', kind: 'authoritative' }}
      />
      <StatCard
        icon={TrendingUp}
        label="Platform take"
        value={<Amount value={data.totals.platform_take} />}
        hint="Commission + transaction fees"
        source={{ label: 'Derived', kind: 'derived' }}
      />
      <StatCard
        icon={TrendingUp}
        label="Commission"
        value={<Amount value={data.totals.commission} />}
        hint={`${data.totals.count} sales`}
        source={{ label: 'Orders + bookings', kind: 'authoritative' }}
      />
      <StatCard
        icon={TrendingUp}
        label="Transaction fees"
        value={<Amount value={data.totals.transaction_fee} />}
        hint={`Net to creators ${formatAmount(data.totals.creator_net)}`}
        source={{ label: 'Orders + bookings', kind: 'authoritative' }}
      />
    </StatGrid>
  )
}

function TopCreators({ rows }: { rows: readonly AdminRevenueCreatorRow[] }) {
  if (rows.length === 0) return null
  const columns: readonly DataTableColumn<AdminRevenueCreatorRow>[] = [
    {
      key: 'creator_name',
      header: 'Creator',
      render: (row) => (
        <div className="min-w-0 max-w-56">
          <p className="truncate text-sm font-medium leading-5 text-foreground">{row.creator_name ?? row.creator_username}</p>
          <p className="truncate text-xs leading-4 text-muted">{row.creator_username ? `@${row.creator_username}` : '—'}</p>
        </div>
      ),
    },
    { key: 'gross', header: 'Gross', align: 'right', render: (row) => <Amount value={row.gross} /> },
    {
      key: 'platform_take',
      header: 'Platform take',
      align: 'right',
      render: (row) => <Amount value={row.platform_take} tone="positive" />,
    },
    { key: 'count', header: 'Sales', align: 'right', render: (row) => <span className="tabular-nums text-muted">{row.count}</span> },
  ]
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-separator px-4 py-3 sm:px-6">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Top creators</h2>
      </div>
      <DataTable ariaLabel="Top creators" columns={columns} rows={rows} rowKey={(row) => `${row.creator_username ?? 'x'}-${row.creator_name ?? 'x'}-${row.gross}-${row.count}`} />
    </Card>
  )
}

function TopProducts({ rows }: { rows: readonly AdminRevenueProductRow[] }) {
  if (rows.length === 0) return null
  const columns: readonly DataTableColumn<AdminRevenueProductRow>[] = [
    {
      key: 'product_title',
      header: 'Product',
      render: (row) => <span className="truncate text-sm font-medium leading-5 text-foreground">{row.product_title}</span>,
    },
    { key: 'gross', header: 'Gross', align: 'right', render: (row) => <Amount value={row.gross} /> },
    {
      key: 'platform_take',
      header: 'Platform take',
      align: 'right',
      render: (row) => <Amount value={row.platform_take} tone="positive" />,
    },
    { key: 'count', header: 'Sales', align: 'right', render: (row) => <span className="tabular-nums text-muted">{row.count}</span> },
  ]
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-separator px-4 py-3 sm:px-6">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Top products</h2>
      </div>
      <DataTable ariaLabel="Top products" columns={columns} rows={rows} rowKey={(row) => row.product_title} />
    </Card>
  )
}

function TopSessions({ rows }: { rows: readonly AdminRevenueSessionRow[] }) {
  if (rows.length === 0) return null
  const columns: readonly DataTableColumn<AdminRevenueSessionRow>[] = [
    {
      key: 'session_title',
      header: 'Session',
      render: (row) => <span className="truncate text-sm font-medium leading-5 text-foreground">{row.session_title}</span>,
    },
    { key: 'gross', header: 'Gross', align: 'right', render: (row) => <Amount value={row.gross} /> },
    {
      key: 'platform_take',
      header: 'Platform take',
      align: 'right',
      render: (row) => <Amount value={row.platform_take} tone="positive" />,
    },
    { key: 'count', header: 'Sales', align: 'right', render: (row) => <span className="tabular-nums text-muted">{row.count}</span> },
  ]
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-separator px-4 py-3 sm:px-6">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Top sessions</h2>
      </div>
      <DataTable ariaLabel="Top sessions" columns={columns} rows={rows} rowKey={(row) => row.session_title} />
    </Card>
  )
}

function FeeVersions({ rows }: { rows: readonly AdminRevenueFeeVersionRow[] }) {
  if (rows.length === 0) return null
  const columns: readonly DataTableColumn<AdminRevenueFeeVersionRow>[] = [
    {
      key: 'config_version',
      header: 'Fee version',
      render: (row) => (
        <span className="inline-flex rounded-full border border-separator/70 bg-surface-secondary px-2 py-0.5 text-xs font-semibold text-foreground">
          v{row.config_version ?? '—'}
        </span>
      ),
    },
    { key: 'gross', header: 'Gross', align: 'right', render: (row) => <Amount value={row.gross} /> },
    {
      key: 'platform_take',
      header: 'Platform take',
      align: 'right',
      render: (row) => <Amount value={row.platform_take} tone="positive" />,
    },
    { key: 'count', header: 'Sales', align: 'right', render: (row) => <span className="tabular-nums text-muted">{row.count}</span> },
  ]
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-separator px-4 py-3 sm:px-6">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">By fee version</h2>
      </div>
      <DataTable
        ariaLabel="Revenue by fee version"
        columns={columns}
        rows={rows}
        rowKey={(row) => String(row.config_version ?? 'unknown')}
      />
    </Card>
  )
}

function formatAmount(value: number): string {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}