import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { Role } from '../../../../lib/types'
import type { AdminAuditDetails } from '../../lib/types'

export interface CreatorMeta {
  tone: StatusTone
  label: string
}

export function creatorSuspensionMeta(isSuspended: boolean): CreatorMeta {
  return isSuspended
    ? { tone: 'red', label: 'Suspended' }
    : { tone: 'green', label: 'Active' }
}

export function creatorRoleMeta(role: Role): CreatorMeta {
  return role === 'admin'
    ? { tone: 'blue', label: 'Admin' }
    : { tone: 'slate', label: 'Creator' }
}

export function storefrontVisibilityMeta(visible: boolean): CreatorMeta {
  return visible
    ? { tone: 'green', label: 'Visible' }
    : { tone: 'amber', label: 'Hidden' }
}

export function auditActionMeta(action: string): CreatorMeta {
  switch (action) {
    case 'admin.creator.suspend':
      return { tone: 'red', label: 'Suspended creator' }
    case 'admin.creator.restore':
      return { tone: 'green', label: 'Restored creator' }
    case 'admin.creator.role_change':
      return { tone: 'blue', label: 'Changed role' }
    case 'admin.creator.storefront_visibility':
      return { tone: 'amber', label: 'Changed storefront visibility' }
    default:
      return { tone: 'slate', label: action }
  }
}

export function describeCreatorChange(details: AdminAuditDetails | undefined): string | null {
  if (!details) return null
  const before = details.before ?? {}
  const after = details.after ?? {}
  const changed: string[] = []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const key of keys) {
    const b = before[key]
    const a = after[key]
    if (b === a) continue
    if (typeof b === 'boolean' && typeof a === 'boolean') {
      changed.push(`${key}: ${b ? 'on' : 'off'} \u2192 ${a ? 'on' : 'off'}`)
    } else if (typeof b === 'string' && typeof a === 'string') {
      changed.push(`${key}: ${b} \u2192 ${a}`)
    } else {
      changed.push(`${key}: changed`)
    }
  }
  return changed.length > 0 ? changed.join(' \u00b7 ') : null
}