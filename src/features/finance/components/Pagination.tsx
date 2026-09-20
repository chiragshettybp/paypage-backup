import { Button } from '@heroui/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  itemLabel?: string
}

export function Pagination({ page, pageSize, total, onPageChange, itemLabel = 'items' }: PaginationProps) {
  if (total <= 0) return null
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const start = page * pageSize + 1
  const end = Math.min(total, (page + 1) * pageSize)
  const isFirst = page <= 0
  const isLast = page >= pageCount - 1

  return (
    <nav
      className="flex flex-col items-center justify-between gap-3 sm:flex-row"
      aria-label={`Pagination, ${total} ${itemLabel}`}
    >
      <p className="text-xs leading-4 text-muted tabular-nums" aria-live="polite">
        Showing <span className="font-medium text-foreground">{start}</span>–
        <span className="font-medium text-foreground">{end}</span> of{' '}
        <span className="font-medium text-foreground">{total}</span> {itemLabel}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          isDisabled={isFirst}
          onPress={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Previous
        </Button>
        <span className="text-xs leading-4 text-muted tabular-nums" aria-current="page">
          Page {page + 1} of {pageCount}
        </span>
        <Button
          variant="secondary"
          size="md"
          className="min-h-11"
          isDisabled={isLast}
          onPress={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  )
}
