/*
 * AuditDetailDrawer â€” read-only helper for a single AdminAudit row with a
 * human-written before/after summary (SEC WRITE details are PIN-gated server
 * side; the drawer only ever renders the already-filtered row the viewer RPC
 * returned, so there is no direct-DML anywhere in this surface).
 *
 * During tests we render the drawer body directly; <Drawer.Dialog> relies on
 * the HeroUI provider tree in real usage but we only assert on the body copy.
 */
import type { ReactNode } from 'react'
import { Chip, Drawer } from '@heroui/react'
import { auditActionMeta } from '../lib/auditMeta'
import type { AdminAuditRow } from '../../lib/types'
import { formatDate } from '../../../../lib/format'

function valueRenderer(value: unknown): string {
  if (value === undefined || value === null) return 'n/a'
  if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return String(value)
  return JSON.stringify(value)
}

function auditFormattedDetails(details: unknown): ReactNode {
  if (details === undefined || details === null || typeof details !== 'object' || Array.isArray(details)) {
    return <span className="text-muted">{details === undefined || details === null ? 'â€”' : JSON.stringify(details)}</span>
  }
  const entries = Object.entries(details as Record<string, unknown>)
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {entries.map(([key, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-xs uppercase tracking-wide text-muted">{key}</dt>
          <dd className="mt-0.5 break-words font-mono text-xs leading-5">{valueRenderer(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

export interface AuditDetailDrawerProps {
  row: AdminAuditRow | null
  onClose: () => void
}

export function AuditDetailDrawer({ row, onClose }: AuditDetailDrawerProps) {
  const isOpen = row !== null
  const meta = row ? auditActionMeta(row.action) : null
  return (
    <Drawer isOpen={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <Drawer.Backdrop>
        <Drawer.Content placement="right">
          <Drawer.Dialog aria-label="Audit detail">
            <Drawer.Header>
              <Drawer.Heading>Audit detail</Drawer.Heading>
              <Drawer.CloseTrigger aria-label="Close audit detail" />
            </Drawer.Header>
            <Drawer.Body>
              {row ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip
                      size="sm"
                      className={meta ? `bg-${meta.tone}-soft text-${meta.tone}-strong` : 'text-muted'}
                    >
                      {meta?.label ?? meta?.group ?? 'unknown'}
                    </Chip>
                    <Chip size="sm" variant="soft">
                      {row.action}
                    </Chip>
                  </div>

                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
                    <dt className="text-muted">When</dt>
                    <dd>{formatDate(row.created_at)}</dd>
                    <dt className="text-muted">Actor</dt>
                    <dd>{row.actor_username ? `@${row.actor_username}` : row.actor_name || 'system'}</dd>
                    <dt className="text-muted">Entity</dt>
                    <dd>{row.entity_type}</dd>
                    <dt className="text-muted">Entity id</dt>
                    <dd className="font-mono text-xs">{row.entity_id}</dd>
                  </dl>

                  <div role="separator" className="h-px bg-separator" />

                  <section aria-label="Audit details">
                    <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Details</h2>
                    {auditFormattedDetails(row.details)}
                  </section>
                </div>
              ) : null}
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  )
}