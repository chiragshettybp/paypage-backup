import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { Download } from 'lucide-react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { DataTable, type DataTableColumn } from '../../../../components/admin/DataTable'
import { FilterBar, type FilterSelectSpec } from '../../../../components/admin/FilterBar'
import { SearchInput } from '../../../../components/admin/SearchInput'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Pagination } from '../../../finance/components/Pagination'
import { formatDate } from '../../../../lib/format'
import { PAGE_SIZE } from '../../../../lib/api'
import { useAdminAudit, useAdminAuditExport } from '../hooks/useAdminAudit'
import { ordersRangeToIso } from '../../commerce/lib/ordersUrlState'
import {
  parseAuditListUrl,
  serializeAuditListUrl,
  setAuditAction,
  setAuditDateRange,
  setAuditEntity,
  setAuditPage,
  setAuditSearch,
} from '../lib/auditUrlState'
import { AUDIT_ACTION_OPTIONS, AUDIT_ENTITY_OPTIONS, auditActionMeta, auditEntityMeta, describeAuditChange } from '../lib/auditMeta'
import { AuditDetailDrawer } from '../components/AuditDetailDrawer'
import type { AdminAuditRow } from '../../lib/types'

export function AuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [selected, setSelected] = useState<AdminAuditRow | null>(null)

  const state = parseAuditListUrl(searchParams)
  const search = state.q ?? ''
  const action = state.filters.action ?? ''
  const actor = state.actor
  const entity = state.entity
  const page = state.page
  const iso = ordersRangeToIso(state.from, state.to)

  const list = useAdminAudit(search, action, actor, entity, iso.from, iso.to, page)
  const auditExport = useAdminAuditExport()

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const filtering = Boolean(search) || Boolean(action) || Boolean(actor) || Boolean(entity) || Boolean(state.from) || Boolean(state.to)

  function apply(next: ReturnType<typeof parseAuditListUrl>) {
    setSearchParams(serializeAuditListUrl(next), { replace: true })
  }

  const filters: readonly FilterSelectSpec[] = [
    {
      key: 'action',
      label: 'Action',
      options: AUDIT_ACTION_OPTIONS.map((option) => ({ value: option.value, label: `${option.groupLabel} · ${option.label}` })),
      value: action,
    },
    {
      key: 'entity',
      label: 'Entity',
      options: AUDIT_ENTITY_OPTIONS,
      value: entity,
    },
  ]

  const columns: readonly DataTableColumn<AdminAuditRow>[] = [
    {
      key: 'event',
      header: 'Event',
      render: (rowItem) => {
        const meta = auditActionMeta(rowItem.action)
        const summary = describeAuditChange(rowItem.details)
        return (
          <div className="min-w-0 max-w-72">
            <div className="flex items-center gap-2">
              <StatusPill tone={meta.tone} label={meta.label} />
            </div>
            {summary ? (
              <p
                className="mt-1 truncate text-xs leading-4 text-muted"
                title={summary}
              >
                {summary}
              </p>
            ) : (
              <p className="mt-1 truncate font-mono text-[11px] leading-4 text-muted" title={rowItem.action}>
                {rowItem.action}
              </p>
            )}
          </div>
        )
      },
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (rowItem) => (
        <div className="min-w-0 max-w-44">
          <p className="truncate text-sm font-semibold leading-5 tracking-tight text-foreground">
            {rowItem.actor_name ? rowItem.actor_name : rowItem.actor_username ? `@${rowItem.actor_username}` : '—'}
          </p>
          <p className="truncate font-mono text-[11px] leading-4 text-muted" title={rowItem.actor_id ?? undefined}>
            {rowItem.actor_id ? rowItem.actor_id.slice(0, 8) : 'system'}
          </p>
        </div>
      ),
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (rowItem) => {
        const meta = auditEntityMeta(rowItem.entity_type)
        return (
          <div className="flex items-center gap-2">
            <StatusPill tone={meta.tone} label={meta.label} />
            {rowItem.entity_id ? (
              <span className="truncate font-mono text-xs text-muted tabular-nums" title={rowItem.entity_id}>
                {rowItem.entity_id.slice(0, 8)}
              </span>
            ) : null}
          </div>
        )
      },
    },
    {
      key: 'when',
      header: 'When',
      render: (rowItem) => <span className="text-xs leading-4 text-muted">{formatDate(rowItem.created_at)}</span>,
    },
  ]

  function handleExport() {
    if (!state.from || !state.to) {
      toast.warning('Choose a date range to export — exports cover the visible range (max 365 days).')
      return
    }
    const range = ordersRangeToIso(state.from, state.to)
    auditExport.export({ from: range.from ?? '', to: range.to ?? '' })
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <PageHeader
          title="Audit log"
          description="Every admin action and platform event, append-only and never editable. The log is read-only, retains more than 365 days and shows who did what with before/after payloads."
        />
        <PageMetaBar
          sources={[
            { label: 'Written only by guarded admin RPCs (SECURITY DEFINER, is_admin-checked)', kind: 'authoritative' },
            { label: 'Actor + before/after payloads stamped by the writing session', kind: 'derived' },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => apply(setAuditSearch(state, value))}
          placeholder="Search action, entity, id or admin (name / username / email)…"
          label="Search audit log"
        />
        <FilterBar
          filters={filters}
          from={state.from}
          to={state.to}
          onFilterChange={(key, value) => {
            if (key === 'entity') apply(setAuditEntity(state, value))
            else apply(setAuditAction(state, value))
          }}
          onDateRangeChange={(from, to) => apply(setAuditDateRange(state, from, to))}
        />
        <Button
          size="md"
          variant="primary"
          className="min-h-11"
          isPending={auditExport.isExporting}
          onPress={handleExport}
        >
          <Download className="size-4" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {list.isLoading ? (
        <ListSkeleton rows={6} />
      ) : list.isError ? (
        <ErrorState
          title="We couldn’t load the audit log"
          description={
            list.error
              ? `Something went wrong while fetching audit activity. Please try again. (${list.error.message})`
              : 'Something went wrong while fetching audit activity. Please try again.'
          }
          isRetrying={list.isFetching}
          onRetry={() => void list.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Download}
          title={filtering ? 'No audit activity matches your filters' : 'No audit activity'}
          description={
            filtering
              ? 'Try a different search, action, entity, actor or date window.'
              : 'Admin actions and platform events are recorded here the moment they happen.'
          }
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'entry' : 'entries'}
          </p>
          <DataTable
            ariaLabel="Audit log"
            columns={columns}
            rows={rows}
            rowKey={(rowItem) => rowItem.id}
            onRowClick={setSelected}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={(next) => apply(setAuditPage(state, next))}
            itemLabel="entries"
          />
        </>
      )}

      <AuditDetailDrawer row={selected} onClose={() => setSelected(null)} />
    </div>
  )
}