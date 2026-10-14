import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from './useAuth'
import { useOnline } from './useOnline'
import { fetchMySupportReadStates, fetchMySupportTickets } from '../lib/api'
import { supportKeys } from '../lib/queryClient'
import type { SupportTicket, SupportTicketStatus } from '../lib/types'
import type { StatusTone } from '../components/ui/StatusPill'

/** Status pill tones shared by the creator ticket rows. */
export const SUPPORT_STATUS_TONES: Record<SupportTicketStatus, StatusTone> = {
  new: 'blue',
  open: 'blue',
  in_progress: 'amber',
  waiting_for_support: 'amber',
  waiting_for_creator: 'slate',
  resolved: 'green',
  closed: 'slate',
}

export type SupportLoadErrorKind = 'offline' | 'server'

/**
 * Classifies a ticket-loading failure so the UI can say what actually went
 * wrong: no connection (offline) versus a backend/authorization failure.
 * Never surfaces raw backend text to creators; details stay in dev logs.
 */
export function supportErrorKind(error: unknown, online: boolean): SupportLoadErrorKind {
  if (!online) return 'offline'
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null
        ? String((error as { message?: unknown }).message ?? '')
        : ''
  if (/failed to fetch|networkerror|load failed|network request failed|econn|etimedout|offline/i.test(message)) {
    return 'offline'
  }
  return 'server'
}

export function logSupportError(scope: string, error: unknown): void {
  if (!import.meta.env.DEV) return
  const details =
    typeof error === 'object' && error !== null
      ? {
          code: (error as { code?: unknown }).code,
          status: (error as { status?: unknown }).status,
          message: (error as { message?: unknown }).message,
        }
      : { message: String(error) }
  console.warn(`[support] ${scope} failed`, details)
}

export interface SupportTicketsState {
  userId: string | null
  online: boolean
  tickets: SupportTicket[]
  isLoading: boolean
  isError: boolean
  errorKind: SupportLoadErrorKind | null
  /**
   * True when the device is offline: either the query failed while offline
   * or TanStack paused it (networkMode 'online' pauses instead of erroring,
   * so isError alone would wrongly render the empty state).
   */
  isOffline: boolean
  /** True while a background retry/refetch is running (stale data kept). */
  isRetrying: boolean
  refetch: () => void
  /** Ticket ids with activity newer than the creator's last read. */
  unreadByTicket: ReadonlySet<string>
}

/**
 * Single source for the creator's ticket list. Queries stay disabled until
 * an authenticated user exists, cache keys are user-scoped, and the shared
 * client clears everything on sign-out (see AuthProvider).
 */
export function useSupportTickets(): SupportTicketsState {
  const { user } = useAuth()
  const online = useOnline()
  const userId = user?.id ?? null

  const ticketsQuery = useQuery({
    queryKey: supportKeys.ticketsMine(userId),
    queryFn: fetchMySupportTickets,
    enabled: Boolean(userId),
  })

  const readStatesQuery = useQuery({
    queryKey: supportKeys.readStates(userId),
    queryFn: fetchMySupportReadStates,
    enabled: Boolean(userId),
  })

  const tickets = useMemo(() => ticketsQuery.data ?? [], [ticketsQuery.data])

  const unreadByTicket = useMemo(() => {
    const readAt = new Map<string, string>()
    for (const row of readStatesQuery.data ?? []) {
      const prev = readAt.get(row.ticket_id)
      if (!prev || row.last_read_at > prev) readAt.set(row.ticket_id, row.last_read_at)
    }
    const unread = new Set<string>()
    for (const ticket of tickets) {
      const activity = ticket.last_message_at ?? ticket.created_at
      const seen = readAt.get(ticket.id)
      if (!seen || (activity && activity > seen)) unread.add(ticket.id)
    }
    return unread
  }, [tickets, readStatesQuery.data])

  const isError = ticketsQuery.isError
  useEffect(() => {
    if (ticketsQuery.isError) logSupportError('fetchMySupportTickets', ticketsQuery.error)
  }, [ticketsQuery.isError, ticketsQuery.error])

  const errorKind = isError ? supportErrorKind(ticketsQuery.error, online) : null
  const isOffline = errorKind === 'offline' || ticketsQuery.fetchStatus === 'paused'

  return {
    userId,
    online,
    tickets,
    isLoading: ticketsQuery.isLoading && !isOffline,
    isError,
    errorKind,
    isOffline,
    isRetrying: ticketsQuery.isFetching && !ticketsQuery.isLoading,
    refetch: () => {
      void ticketsQuery.refetch()
      void readStatesQuery.refetch()
    },
    unreadByTicket,
  }
}
