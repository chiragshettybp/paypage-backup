import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from '@heroui/react'
import { csvFilename, downloadCsv, rowsToCsv, type CsvColumn } from '../../../../lib/csv'
import { fetchAdminAudit, fetchAdminAuditExport } from '../../lib/api'
import { adminQueryKeys } from '../../lib/invalidation'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import type { AdminAuditExportRow } from '../../lib/types'

export function useAdminAudit(
  search: string,
  action: string,
  actor: string,
  entity: string,
  from: string | null,
  to: string | null,
  page: number,
) {
  return useQuery({
    queryKey: adminQueryKeys.audit(search, action, actor, entity, from, to, page),
    queryFn: () =>
      fetchAdminAudit({
        search,
        action: action || null,
        entityType: entity || null,
        actor: actor || null,
        from,
        to,
        page,
      }),
    placeholderData: keepPreviousData,
  })
}

/**
 * SEC WRITE audit export. Always hits the server's admin_audit_export RPC
 * (PIN + 365-day bound, details pre-flattened to CSV-safe text) — whatever the
 * visible filter row set, so the exported range matches the filter bar and is
 * never a client-side projection of a single page.
 */
export function useAdminAuditExport() {
  const pin = useAdminPin()
  const client = useQueryClient()

  const mutation = useMutation({
    mutationFn: ({ from, to, pinToken }: { from: string; to: string; pinToken: string }) =>
      fetchAdminAuditExport(from, to, pinToken),
    onSuccess: (rows: AdminAuditExportRow[]) => {
      const columns: readonly CsvColumn<AdminAuditExportRow>[] = [
        { key: 'created_at', label: 'created_at (utc)' },
        { key: 'action', label: 'action' },
        { key: 'entity_type', label: 'entity_type' },
        { key: 'entity_id', label: 'entity_id' },
        { key: 'actor_username', label: 'actor_username' },
        { key: 'actor_name', label: 'actor_name' },
        { key: 'details', label: 'details (json)' },
      ]
      downloadCsv(csvFilename('audit'), rowsToCsv(rows, columns))
      toast.success(`Exported ${rows.length} audit ${rows.length === 1 ? 'entry' : 'entries'}.`)
      client.invalidateQueries({ queryKey: ['admin-audit'] })
    },
    onError: (error: Error) => toast.danger(error.message),
  })

  return {
    isExporting: mutation.isPending,
    export: (input: { from: string; to: string }) => {
      const run = (pinToken: string | null) => {
        if (!pinToken) return
        mutation.mutate({ ...input, pinToken })
      }
      if (pin.hasValidToken && pin.token) run(pin.token)
      else void pin.waitForUnlock().then(run)
    },
  }
}