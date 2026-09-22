import type { StatusTone } from '../../../../components/ui/StatusPill'

export interface ThemeMeta {
  tone: StatusTone
  label: string
}

export function themeStatusMeta(status: string | null | undefined): ThemeMeta {
  switch (status) {
    case 'published':
      return { tone: 'green', label: 'Published' }
    case 'draft':
      return { tone: 'amber', label: 'Draft' }
    case 'archived':
      return { tone: 'slate', label: 'Archived' }
    default:
      return { tone: 'slate', label: 'Unknown' }
  }
}

export function themeAuditActionMeta(action: string): ThemeMeta {
  switch (action) {
    case 'admin.theme.create':
      return { tone: 'blue', label: 'Created theme' }
    case 'admin.theme.save':
      return { tone: 'blue', label: 'Saved theme' }
    case 'admin.theme.duplicate':
      return { tone: 'blue', label: 'Duplicated theme' }
    case 'admin.theme.publish':
      return { tone: 'green', label: 'Published theme' }
    case 'admin.theme.status':
      return { tone: 'amber', label: 'Changed theme status' }
    default:
      return { tone: 'slate', label: action }
  }
}

/** Human summary of a theme audit before/after pair ("draft → published"). */
export function describeThemeChange(details: {
  before?: Record<string, unknown>
  after?: Record<string, unknown>
}): string | null {
  const changed: string[] = []
  const keys = new Set([...Object.keys(details.before ?? {}), ...Object.keys(details.after ?? {})])
  for (const key of keys) {
    const b = (details.before ?? {})[key]
    const a = (details.after ?? {})[key]
    if (b === a) continue
    if (typeof b === 'string' && typeof a === 'string') changed.push(`${key}: ${b} → ${a}`)
    else changed.push(`${key}: changed`)
  }
  return changed.length > 0 ? changed.join(' · ') : null
}