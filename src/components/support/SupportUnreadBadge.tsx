import { useSupportTickets } from '../../hooks/useSupportTickets'
import { cn } from '../../lib/utils'

/**
 * Unread support count for header/nav affordances. Renders nothing when there
 * is nothing unread (or when signed out), so it is safe to mount in shared
 * layouts: admins and signed-out viewers simply never see it.
 */
export function SupportUnreadBadge({ className }: { className?: string }) {
  const { unreadByTicket } = useSupportTickets()
  const count = unreadByTicket.size
  if (count === 0) return null
  return (
    <span
      role="status"
      aria-label={`${count} unread support message${count === 1 ? '' : 's'}`}
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-4 text-white tabular-nums',
        className,
      )}
    >
      {count > 9 ? '9+' : count}
    </span>
  )
}

/** Small dot variant for space-constrained slots (mobile tabs). */
export function SupportUnreadDot({ className }: { className?: string }) {
  const { unreadByTicket } = useSupportTickets()
  if (unreadByTicket.size === 0) return null
  return (
    <span
      role="img"
      aria-label={`${unreadByTicket.size} unread support messages`}
      className={cn('size-2 rounded-full bg-danger', className)}
    />
  )
}
