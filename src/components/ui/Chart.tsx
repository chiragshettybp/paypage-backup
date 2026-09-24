import { useId } from 'react'
import { cn } from '../../lib/utils'
import { formatInrWhole } from '../../lib/format'

export interface ChartSeries {
  name: string
  fill: string
  values: readonly number[]
}

interface ChartProps {
  labels: readonly string[]
  series: readonly ChartSeries[]
  ariaLabel: string
  height?: number
  className?: string
}

const GRID = 4
const GUTTER_X = 10
const GUTTER_TOP = 10
const VALUE_PAD = 42
const LABEL_PAD = 22
const PLOT_SLOT = 48

/** Tiny dependency-free SVG bar chart (day/week/month buckets). Exposes exact
 *  values as a visually-hidden table for screen readers and a descriptive
 *  aria-label; bars render with rounded tops matching the design system. */
export function Chart({ labels, series, ariaLabel, height = 240, className }: ChartProps) {
  const titleId = useId()
  const valueSeries = series.flatMap((s) => s.values)
  const max = Math.max(0, ...valueSeries.filter((v) => Number.isFinite(v)))
  const chartWidth = GUTTER_X * 2 + VALUE_PAD + Math.max(labels.length, 1) * PLOT_SLOT
  const chartHeight = (height - GUTTER_TOP - LABEL_PAD) * 0.88

  /** Continuous-ish scale — avoid grid lines every pixel for small ranges. */
  const ticks = Array.from({ length: GRID + 1 }, (_, i) => i * Math.round(max / GRID) || 0)

  const slot = PLOT_SLOT
  const barWidth = Math.min(20, Math.max(4, slot * (series.length > 0 ? 0.3 : 0.55)))

  const yFor = (value: number): number => GUTTER_TOP + chartHeight * (1 - value / Math.max(max, 1))
  const formatTick = (value: number): string => formatInrWhole(value)

  return (
    <div className={cn('min-w-0', className)}>
      <svg
        role="img"
        aria-labelledby={titleId}
        viewBox={`0 0 ${chartWidth} ${height}`}
        preserveAspectRatio="xMidYMin meet"
        className="mx-auto block h-auto w-full max-w-full"
        style={{ maxWidth: chartWidth }}
      >
        <title id={titleId}>{ariaLabel}</title>

        {/* gridlines + y labels */}
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={GUTTER_X + VALUE_PAD - 6}
              y1={yFor(tick)}
              x2={chartWidth - GUTTER_X}
              y2={yFor(tick)}
              stroke="var(--border)"
              strokeOpacity="0.45"
            />
            <text
              x={GUTTER_X}
              y={yFor(tick) + 4}
              textAnchor="start"
              className="fill-muted"
              fontSize="10"
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}

        {/* bars, grouped per label */}
        {labels.map((label, li) => {
          const groupX = GUTTER_X + VALUE_PAD + li * slot
          return (
            <g key={`${label}-${li}`}>
              {series.map((s, si) => {
                const value = s.values[li] ?? 0
                const x = groupX + slot / 2 + (si - (series.length - 1) / 2) * barWidth
                const y = yFor(value)
                return (
                  <rect
                    key={s.name}
                    x={x - barWidth / 2}
                    y={y}
                    width={barWidth}
                    height={Math.max(0, GUTTER_TOP + chartHeight - y)}
                    rx={2}
                    style={{ fill: s.fill }}
                  >
                    <title>{`${label}: ${s.name} ${formatInrWhole(value)}`}</title>
                  </rect>
                )
              })}
              <text
                x={groupX + slot / 2}
                y={height - LABEL_PAD / 2}
                textAnchor="middle"
                className="fill-muted"
                fontSize="10"
              >
                {label}
              </text>
            </g>
          )
        })}

        {/* baseline */}
        <line
          x1={GUTTER_X + VALUE_PAD - 6}
          y1={yFor(0)}
          x2={chartWidth - GUTTER_X}
          y2={yFor(0)}
          stroke="var(--border)"
        />
      </svg>

      {series.length > 1 ? (
        <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {series.map((s) => (
            <li key={s.name} className="inline-flex items-center gap-1.5 text-xs leading-4 text-muted">
              <span
                className="inline-block size-2.5 rounded-sm"
                style={{ backgroundColor: s.fill }}
                aria-hidden="true"
              />
              {s.name}
            </li>
          ))}
        </ul>
      ) : null}

      {/* visually-hidden exact data table for screen readers */}
      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, li) => (
            <tr key={`${label}-${li}`}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.name}>{formatInrWhole(s.values[li] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ChartSkeleton({ height = 240, className }: { height?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl border border-border bg-surface-secondary', className)}
      style={{ height }}
    />
  )
}