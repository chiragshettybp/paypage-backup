import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/utils'
import type { SortDirection } from './sort'

export interface DataTableColumn<TRow> {
  key: string
  header: string
  align?: 'left' | 'right'
  sortable?: boolean
  sortValue?: (row: TRow) => string | number | null | undefined
  render: (row: TRow) => ReactNode
}

interface DataTableProps<TRow> {
  columns: readonly DataTableColumn<TRow>[]
  rows: readonly TRow[]
  rowKey: (row: TRow) => string | number
  sortKey?: string
  sortDir?: SortDirection
  onSortChange?: (key: string) => void
  rowHref?: (row: TRow) => string
  onRowClick?: (row: TRow) => void
  ariaLabel: string
  className?: string
}

export function DataTable<TRow>({
  columns,
  rows,
  rowKey,
  sortKey,
  sortDir,
  onSortChange,
  rowHref,
  onRowClick,
  ariaLabel,
  className,
}: DataTableProps<TRow>) {
  return (
    <div className={cn('overflow-x-auto rounded-xl border border-border bg-surface shadow-sm', className)}>
      <table className="w-full min-w-full text-left text-sm leading-5">
        <caption className="sr-only">{ariaLabel}</caption>
        <thead>
          <tr className="border-b border-separator">
            {columns.map((column) => {
              const active = column.key === sortKey
              const sortable = column.sortable ?? false
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn(
                    'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted',
                    column.align === 'right' ? 'text-right' : 'text-left',
                  )}
                >
                  {sortable && onSortChange && column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => onSortChange(column.key)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-1 py-0.5 -mx-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                        active ? 'text-foreground' : 'hover:text-foreground',
                      )}
                    >
                      {column.header}
                      {active ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown className="size-3.5 opacity-50" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row)
            const href = rowHref?.(row)
            const cells = columns.map((column) => (
              <td
                key={column.key}
                className={cn(
                  'px-4 py-3 whitespace-nowrap',
                  column.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {column.render(row)}
              </td>
            ))
            if (href) {
              // Stretched-link pattern (D-005): wrapping <td> cells in an <a>
              // is invalid table nesting ("a cannot contain a nested td") and
              // trips React's DOM validation. The first cell carries the link
              // stretched over the whole row instead — valid HTML, same UX.
              return (
                <tr
                  key={key}
                  className="relative border-b border-separator last:border-b-0 transition-colors hover:bg-surface-secondary/50"
                >
                  {columns.map((column, index) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-4 py-3 whitespace-nowrap',
                        column.align === 'right' ? 'text-right' : 'text-left',
                      )}
                    >
                      {index === 0 ? (
                        <Link
                          to={href}
                          className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          {column.render(row)}
                        </Link>
                      ) : (
                        column.render(row)
                      )}
                    </td>
                  ))}
                </tr>
              )
            }
            return (
              <tr
                key={key}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'border-b border-separator last:border-b-0 transition-colors',
                  onRowClick ? 'cursor-pointer hover:bg-surface-secondary/50' : 'odd:bg-surface',
                )}
              >
                {cells}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}