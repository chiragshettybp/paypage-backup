import { cn } from '../../../../lib/utils'
import { OVERVIEW_PRESETS } from '../lib/period'
import type { AdminPeriodControls } from '../hooks/useAdminOverviewPeriod'

const controlClass =
  'peer h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

interface PeriodSelectorProps {
  period: AdminPeriodControls
  className?: string
}

export function PeriodSelector({ period, className }: PeriodSelectorProps) {
  const { range, error, activePreset, applyPreset, setRange } = period
  return (
    <div className={cn('flex flex-wrap items-end gap-3', className)}>
      <div className="flex flex-col gap-1.5">
        <span id="overview-period-label" className="text-sm font-medium leading-5 text-foreground">
          Period
        </span>
        <div
          role="group"
          aria-labelledby="overview-period-label"
          className="inline-grid grid-cols-3 overflow-hidden rounded-xl border border-border bg-surface"
        >
          {OVERVIEW_PRESETS.map((preset) => {
            const active = preset.key === activePreset
            return (
              <button
                key={preset.key}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset.key)}
                className={cn(
                  'h-11 px-3 text-sm font-medium leading-5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus',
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
          <label htmlFor="overview-period-from" className="text-sm font-medium leading-5 text-foreground">
            From
          </label>
          <input
            id="overview-period-from"
            type="date"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'overview-period-error' : undefined}
            value={range.from}
            onChange={(event) => setRange(event.target.value, range.to)}
            className={controlClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="overview-period-to" className="text-sm font-medium leading-5 text-foreground">
            To
          </label>
          <input
            id="overview-period-to"
            type="date"
            min={range.from}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'overview-period-error' : undefined}
            value={range.to}
            onChange={(event) => setRange(range.from, event.target.value)}
            className={controlClass}
          />
        </div>
      </div>
      {error ? (
        <p id="overview-period-error" role="alert" className="text-sm font-medium leading-5 text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}