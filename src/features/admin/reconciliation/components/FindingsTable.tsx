import { Button } from '@heroui/react'
import { Check } from 'lucide-react'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { formatDateTime } from '../../../../lib/format'
import { cn } from '../../../../lib/utils'
import type { ReconciliationFindingRow } from '../../lib/types'
import {
  reconciliationDetailsNote,
  reconciliationEntityTypeLabel,
  reconciliationKindMeta,
  reconciliationSeverityMeta,
} from '../lib/reconciliationMeta'

const TRUNCATE = 72

function truncated(text: string | null | undefined): string {
  if (!text) return ''
  return text.length > TRUNCATE ? `${text.slice(0, TRUNCATE - 1)}…` : text
}

interface FindingsTableProps {
  rows: readonly ReconciliationFindingRow[]
  onResolve: (row: ReconciliationFindingRow) => void
}

export function FindingsTable({ rows, onResolve }: FindingsTableProps) {
  const columns: readonly DataTableColumn<ReconciliationFindingRow>[] = [
    {
      key: 'finding',
      header: 'Finding',
      render: (row) => {
        const kind = reconciliationKindMeta(row.kind)
        const note = reconciliationDetailsNote(row)
        return (
          <div className="max-w-sm whitespace-normal">
            <div className="flex items-center gap-2">
              <StatusPill tone={kind.tone} label={kind.label} />
              <span className="text-xs leading-4 text-muted">{reconciliationEntityTypeLabel(row.entity_type)}</span>
            </div>
            {note ? (
              <p className="mt-1 line-clamp-2 text-xs leading-4 text-muted">{note}</p>
            ) : (
              <p className="mt-1 text-xs leading-4 text-muted">entity {row.entity_id}</p>
            )}
          </div>
        )
      },
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (row) => {
        const severity = reconciliationSeverityMeta(row.severity)
        return <StatusPill tone={severity.tone} label={severity.label} />
      },
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (row) => (
        <div className="whitespace-normal">
          <p className={cn('text-sm font-medium leading-5 text-foreground')}>{row.entity_label ?? '—'}</p>
          <p className="text-xs leading-4 text-muted">
            {reconciliationEntityTypeLabel(row.entity_type)} · {row.entity_id}
          </p>
        </div>
      ),
    },
    {
      key: 'detected',
      header: 'Detected',
      render: (row) => <span className="text-sm leading-5 text-foreground">{formatDateTime(row.created_at)}</span>,
    },
    {
      key: 'resolution',
      header: 'Resolution',
      align: 'right',
      render: (row) =>
        row.resolved_at ? (
          <div className="flex flex-col items-end gap-0.5">
            <span className="inline-flex items-center gap-1 text-sm leading-5 text-success">
              <Check className="size-3.5" aria-hidden="true" />
              Resolved {formatDateTime(row.resolved_at)}
            </span>
            <span className="max-w-[15rem] truncate text-xs leading-4 text-muted">{truncated(row.resolution)}</span>
          </div>
        ) : (
          <Button
            size="sm"
            variant="primary"
            className="bg-accent text-accent-foreground hover:bg-accent-strong"
            onPress={() => onResolve(row)}
            aria-label={`Resolve ${row.kind} finding for identifier ${row.entity_id}`}
          >
            Resolve
          </Button>
        ),
    },
  ]

  return (
    <DataTable
      ariaLabel="Reconciliation findings"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
    />
  )
}