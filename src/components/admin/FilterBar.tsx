import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface FilterOption {
  value: string
  label: string
}

export interface FilterSelectSpec {
  key: string
  label: string
  options: readonly FilterOption[]
  value?: string
}

interface FilterBarProps {
  filters: readonly FilterSelectSpec[]
  from?: string
  to?: string
  onFilterChange: (key: string, value: string) => void
  onDateRangeChange?: (from?: string, to?: string) => void
  className?: string
}

const controlClass =
  'peer h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60'

export function FilterBar({
  filters,
  from,
  to,
  onFilterChange,
  onDateRangeChange,
  className,
}: FilterBarProps) {
  return (
    <div className={cn('flex flex-wrap items-end gap-3', className)}>
      {filters.map((filter) => (
        <div key={filter.key} className="flex min-w-40 flex-col gap-1.5">
          <label htmlFor={`filter-${filter.key}`} className="text-sm font-medium leading-5 text-foreground">
            {filter.label}
          </label>
          <div className="relative">
            <select
              id={`filter-${filter.key}`}
              value={filter.value ?? ''}
              onChange={(event) => onFilterChange(filter.key, event.target.value)}
              className={cn(controlClass, 'appearance-none pr-10')}
            >
              <option value="">All</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute inset-y-0 right-3 m-auto size-4 text-muted"
              aria-hidden="true"
            />
          </div>
        </div>
      ))}

      {onDateRangeChange ? (
        <div className="flex items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-from" className="text-sm font-medium leading-5 text-foreground">
              From
            </label>
            <input
              id="filter-from"
              type="date"
              value={from ?? ''}
              onChange={(event) => onDateRangeChange(event.target.value || undefined, to)}
              className={controlClass}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="filter-to" className="text-sm font-medium leading-5 text-foreground">
              To
            </label>
            <input
              id="filter-to"
              type="date"
              value={to ?? ''}
              min={from}
              onChange={(event) => onDateRangeChange(from, event.target.value || undefined)}
              className={controlClass}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}