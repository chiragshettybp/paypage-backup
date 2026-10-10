import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { AuditActionGroup } from '../../lib/types'

export interface AuditActionMeta {
  group: AuditActionGroup
  groupLabel: string
  tone: StatusTone
  label: string
}

const GROUP_LABELS: Record<AuditActionGroup, string> = {
  money: 'Money-moving',
  governance: 'Governance',
  catalogue: 'Catalogue moderation',
  themes: 'Themes & storefronts',
  security: 'Security & PIN',
}

/** Every action emitted by the live admin RPCs (creators / auth / themes /
 *  catalogue / commerce / payments / withdrawals / finance / settings /
 *  reconciliation / clipping). Unknown future actions fall back to a
 *  money-neutral slate label so a new phase never breaks the Audit Log page. */
const ACTION_META: Record<string, { group: AuditActionGroup; tone: StatusTone; label: string }> = {
  'admin.creator.suspend': { group: 'governance', tone: 'red', label: 'Suspended creator' },
  'admin.creator.restore': { group: 'governance', tone: 'green', label: 'Restored creator' },
  'admin.creator.role_change': { group: 'governance', tone: 'blue', label: 'Changed account role' },
  'admin.creator.storefront_visibility': { group: 'governance', tone: 'amber', label: 'Storefront visibility' },
  'admin.pin.set': { group: 'security', tone: 'blue', label: 'PIN set' },
  'admin.pin.verify_success': { group: 'security', tone: 'green', label: 'PIN verified' },
  'admin.pin.verify_failed': { group: 'security', tone: 'red', label: 'PIN entry failed' },
  'admin.pin.rate_limited': { group: 'security', tone: 'red', label: 'PIN rate-limited' },
  'admin.token_secret.rotate': { group: 'security', tone: 'amber', label: 'PIN security key rotated' },
  'admin.theme.create': { group: 'themes', tone: 'blue', label: 'Theme created' },
  'admin.theme.save': { group: 'themes', tone: 'blue', label: 'Theme saved' },
  'admin.theme.duplicate': { group: 'themes', tone: 'blue', label: 'Theme duplicated' },
  'admin.theme.publish': { group: 'themes', tone: 'green', label: 'Theme published' },
  'admin.theme.status': { group: 'themes', tone: 'amber', label: 'Theme status changed' },
  'admin.product.moderate': { group: 'catalogue', tone: 'amber', label: 'Product moderation' },
  'admin.session.moderate': { group: 'catalogue', tone: 'amber', label: 'Session moderation' },
  'admin.booking.confirm': { group: 'money', tone: 'blue', label: 'Booking confirmed' },
  'admin.booking.cancel': { group: 'money', tone: 'red', label: 'Booking cancelled' },
  'admin.booking.complete': { group: 'money', tone: 'green', label: 'Booking completed' },
  'admin.payment.capture': { group: 'money', tone: 'green', label: 'Payment captured' },
  'admin.payment.fail': { group: 'money', tone: 'red', label: 'Payment failed' },
  'admin.payment.refund': { group: 'money', tone: 'amber', label: 'Payment refunded' },
  'admin.withdrawal.approve': { group: 'money', tone: 'green', label: 'Withdrawal approved' },
  'admin.withdrawal.reject': { group: 'money', tone: 'red', label: 'Withdrawal rejected' },
  'admin.withdrawal.complete': { group: 'money', tone: 'green', label: 'Withdrawal completed' },
  'admin.adjustment.add': { group: 'money', tone: 'amber', label: 'Balance adjustment' },
  'admin.settings.update': { group: 'money', tone: 'amber', label: 'Platform settings updated' },
  'admin.reconciliation.resolve': { group: 'money', tone: 'blue', label: 'Finding resolved' },
  'admin.autodm.approve': { group: 'governance', tone: 'green', label: 'AutoDM access approved' },
  'admin.autodm.reject': { group: 'governance', tone: 'red', label: 'AutoDM request rejected' },
  // Clipping (docs/clippingfeature.md §9.5, §13.3) — campaign authoring/lifecycle
  // lives in the catalogue group; the review decisions and the close (which
  // unlocks real creator money) live in the money group so they read as the
  // financial acts they are.
  'campaign.create': { group: 'catalogue', tone: 'blue', label: 'Campaign created' },
  'campaign.update': { group: 'catalogue', tone: 'blue', label: 'Campaign updated' },
  'campaign.publish': { group: 'catalogue', tone: 'green', label: 'Campaign published' },
  'campaign.pause': { group: 'catalogue', tone: 'amber', label: 'Campaign paused' },
  'campaign.delete': { group: 'catalogue', tone: 'red', label: 'Campaign deleted' },
  'campaign.clip.close': { group: 'money', tone: 'red', label: 'Campaign closed' },
  'campaign.remove_participant': { group: 'governance', tone: 'red', label: 'Participant removed' },
  'admin.clip.code_rotate': { group: 'governance', tone: 'amber', label: 'Clip code rotated' },
  'admin.clip.approve': { group: 'money', tone: 'green', label: 'Clip approved' },
  'admin.clip.set_views': { group: 'money', tone: 'blue', label: 'Valid views recorded' },
  'admin.clip.reject': { group: 'money', tone: 'red', label: 'Clip rejected' },
  'admin.clip.defer': { group: 'money', tone: 'amber', label: 'Clip deferred' },
}

const GROUP_ORDER: Record<AuditActionGroup, number> = {
  money: 0,
  governance: 1,
  catalogue: 2,
  themes: 3,
  security: 4,
}

export function auditActionGroup(action: string): AuditActionGroup {
  return ACTION_META[action]?.group ?? 'money'
}

export function auditActionMeta(action: string): AuditActionMeta {
  const meta = ACTION_META[action]
  if (!meta) {
    return { group: 'money', groupLabel: GROUP_LABELS.money, tone: 'slate', label: action }
  }
  return { ...meta, groupLabel: GROUP_LABELS[meta.group] }
}

/** Audit Log "Action" dropdown: every known admin.* action, grouped labels. */
export const AUDIT_ACTION_OPTIONS: readonly { value: string; label: string; group: AuditActionGroup; groupLabel: string }[] =
  Object.keys(ACTION_META)
    .map((action) => {
      const meta = auditActionMeta(action)
      return { value: action, label: meta.label, group: meta.group, groupLabel: meta.groupLabel }
    })
    .sort(
      (a, b) =>
        GROUP_ORDER[a.group] - GROUP_ORDER[b.group] || a.label.localeCompare(b.label),
    )

/** Entity-type dropdown for the Audit Log filter bar. */
export const AUDIT_ENTITY_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'profile', label: 'Profiles' },
  { value: 'creator', label: 'Creators' },
  { value: 'product', label: 'Products' },
  { value: 'session', label: 'Sessions' },
  { value: 'theme', label: 'Themes' },
  { value: 'booking', label: 'Bookings' },
  { value: 'payment', label: 'Payments' },
  { value: 'withdrawal', label: 'Withdrawals' },
  { value: 'platform_settings', label: 'Settings' },
  { value: 'reconciliation_finding', label: 'Reconciliation' },
  { value: 'autodm_request', label: 'AutoDM requests' },
  { value: 'clip_campaign', label: 'Clipping campaigns' },
  { value: 'clip_campaign_participants', label: 'Clipping participants' },
  { value: 'clips', label: 'Clipping submissions' },
]

export function auditEntityMeta(entityType: string): { tone: StatusTone; label: string } {
  switch (entityType) {
    case 'profile':
    case 'creator':
    case 'autodm_request':
      return { tone: 'blue', label: entityType }
    case 'payment':
    case 'reconciliation_finding':
      return { tone: 'green', label: entityType }
    case 'booking':
    case 'withdrawal':
    case 'product':
    case 'session':
    case 'theme':
    case 'platform_settings':
    case 'app_settings':
      return { tone: 'slate', label: entityType }
    default:
      return { tone: 'slate', label: entityType }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function scalar(value: unknown): string | null {
  return typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string'
    ? String(value)
    : null
}

/** Stable per-field before/after comparison for one audit event. Fields come
 *  from the details `before`/`after` block (theme saves, product/session
 *  moderation) plus any flat scalar fields pinned to the event (amounts,
 *  reasons, reference ids). Equal pairs are still returned with changed=false
 *  so the drawer can show "unchanged" state explicitly. */
export interface AuditDiffRow {
  field: string
  before: unknown
  after: unknown
  changed: boolean
}

export function auditDiffRows(details: unknown): AuditDiffRow[] {
  if (!isRecord(details)) return []

  const before = isRecord(details.before) ? details.before : {}
  const after = isRecord(details.after) ? details.after : {}
  const rows: AuditDiffRow[] = []

  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    rows.push({ field: key, before: before[key], after: after[key], changed: before[key] !== after[key] })
  }

  for (const key of Object.keys(details)) {
    if (key === 'before' || key === 'after') continue
    rows.push({ field: key, before: undefined, after: details[key], changed: true })
  }

  return rows
}

/** One-line human summary of what changed, e.g. `status: pending → paid ·
 *  captured_at: 2026-…` (or null when nothing is renderable). */
export function describeAuditChange(details: unknown): string | null {
  const rows = auditDiffRows(details)
  const changed: string[] = []
  for (const row of rows) {
    if (!row.changed) continue
    const before = scalar(row.before)
    const after = scalar(row.after)
    if (before !== null && after !== null) {
      changed.push(`${row.field}: ${before} \u2192 ${after}`)
    } else if (after !== null) {
      changed.push(`${row.field}: ${after}`)
    } else {
      changed.push(`${row.field}: changed`)
    }
  }
  return changed.length > 0 ? changed.join(' \u00b7 ') : null
}