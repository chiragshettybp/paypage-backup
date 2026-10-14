/**
 * Pure support helpers (no Supabase, no React) so they stay unit-testable.
 */

/** {{ticket_number}} / {{subject}} / {{creator_name}} resolve against the open ticket. */
export function resolveSupportMacro(
  content: string,
  ticket: { ticket_number: string; subject: string; creatorName: string },
): string {
  return content
    .replaceAll('{{ticket_number}}', ticket.ticket_number)
    .replaceAll('{{subject}}', ticket.subject)
    .replaceAll('{{creator_name}}', ticket.creatorName)
}

export function supportCreatorName(input: {
  username?: string | null
  name?: string | null
}): string {
  if (input.username) return `@${input.username}`
  return input.name ?? 'there'
}

export function formatSupportBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
