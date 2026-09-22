import type { StatusTone } from '../../../../components/ui/StatusPill'
import type { AdminAuditDetails } from '../../lib/types'

export interface CatalogueMeta {
  tone: StatusTone
  label: string
}

export function productStatusMeta(status: string | null | undefined): CatalogueMeta {
  switch (status) {
    case 'published':
      return { tone: 'green', label: 'Published' }
    case 'draft':
      return { tone: 'amber', label: 'Draft' }
    case 'archived':
      return { tone: 'slate', label: 'Archived' }
    default:
      return { tone: 'slate', label: status ?? 'Unknown' }
  }
}

export function sessionStatusMeta(status: string | null | undefined): CatalogueMeta {
  switch (status) {
    case 'active':
      return { tone: 'green', label: 'Active' }
    case 'inactive':
      return { tone: 'amber', label: 'Inactive' }
    case 'archived':
      return { tone: 'slate', label: 'Archived' }
    default:
      return { tone: 'slate', label: status ?? 'Unknown' }
  }
}

export function merchandisingMeta(isFeatured: boolean, isBestseller: boolean): CatalogueMeta {
  if (isFeatured && isBestseller) return { tone: 'blue', label: 'Featured & bestseller' }
  if (isFeatured) return { tone: 'blue', label: 'Featured' }
  if (isBestseller) return { tone: 'blue', label: 'Bestseller' }
  return { tone: 'slate', label: 'Standard' }
}

export function catalogueAuditActionMeta(action: string): CatalogueMeta {
  switch (action) {
    case 'admin.product.moderate':
      return { tone: 'amber', label: 'Moderated product' }
    case 'admin.session.moderate':
      return { tone: 'amber', label: 'Moderated session' }
    default:
      return { tone: 'slate', label: action }
  }
}

export function describeCatalogueChange(details: AdminAuditDetails | undefined): string | null {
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