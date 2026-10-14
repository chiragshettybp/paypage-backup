import { useMemo, useState } from 'react'
import { Button, Input, Label, ListBox, ListBoxItem, Select, SelectIndicator, SelectPopover, SelectTrigger, SelectValue, TextField } from '@heroui/react'
import { Inbox, WifiOff } from 'lucide-react'
import { useSupport } from '../../hooks/useSupport'
import { SUPPORT_STATUS_TONES, useSupportTickets } from '../../hooks/useSupportTickets'
import type { SupportTicketStatus } from '../../lib/types'
import { timeAgo } from '../../lib/format'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { InlineLoader, ListSkeleton } from '../ui/LoadingState'
import { StatusPill } from '../ui/StatusPill'

const STATUS_FILTERS: { id: SupportTicketStatus | 'all' | 'unread'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'new', label: 'New' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting_for_support', label: 'Waiting for support' },
  { id: 'waiting_for_creator', label: 'Waiting for creator' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
]

export function TicketList() {
  const { openTicket, openCreateTicket } = useSupport()
  const { tickets, isLoading, isError, isOffline, isRetrying, refetch, unreadByTicket } = useSupportTickets()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<SupportTicketStatus | 'all' | 'unread'>('all')

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return tickets
      .filter((ticket) => {
        if (status === 'unread' && !unreadByTicket.has(ticket.id)) return false
        if (status !== 'all' && status !== 'unread' && ticket.status !== status) return false
        if (needle.length === 0) return true
        return (
          ticket.subject.toLowerCase().includes(needle) ||
          ticket.ticket_number.toLowerCase().includes(needle) ||
          (ticket.support_categories?.name ?? '').toLowerCase().includes(needle)
        )
      })
      .sort((a, b) => (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at))
  }, [tickets, search, status, unreadByTicket])

  if (isLoading) return <ListSkeleton rows={4} />

  if (isOffline) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-6 py-8 text-center">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-warning-soft text-warning-soft-foreground">
          <WifiOff className="size-5" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h4 className="text-sm font-semibold">You’re offline</h4>
          <p className="text-xs leading-4 text-muted">Check your connection, then try again.</p>
        </div>
        <Button variant="secondary" size="sm" className="min-h-11" isDisabled={isRetrying} isPending={isRetrying} onPress={refetch}>
          Try again
        </Button>
      </div>
    )
  }

  if (isError) {
    return (
      <ErrorState
        title="We couldn’t load your tickets"
        description="Something went wrong on our side. Your tickets are safe — try again."
        onRetry={refetch}
        isRetrying={isRetrying}
      />
    )
  }

  if (tickets.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="No tickets yet"
        description="Your support conversations will appear here."
        action={
          <Button variant="primary" size="md" className="min-h-11" onPress={openCreateTicket}>
            Create your first ticket
          </Button>
        }
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2">
        <TextField value={search} onChange={setSearch} aria-label="Search your tickets" className="w-full">
          <Input placeholder="Search number, subject, category…" className="w-full" />
        </TextField>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="creator-ticket-status" className="sr-only">
            Filter by status
          </Label>
          <Select
            aria-label="Filter by status"
            placeholder="All statuses"
            selectedKey={status}
            onSelectionChange={(key) => setStatus((key as SupportTicketStatus | 'all' | 'unread') ?? 'all')}
            className="w-full"
          >
            <SelectTrigger id="creator-ticket-status">
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {STATUS_FILTERS.map((option) => (
                  <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                    {option.label}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No tickets match"
          description="Try a different search or status filter."
        />
      ) : (
        <div className="space-y-2" role="list" aria-label="Your support tickets">
          {isRetrying ? (
            <p className="flex items-center gap-2 text-xs text-muted" role="status">
              <InlineLoader />
              Refreshing…
            </p>
          ) : null}
          {visible.map((ticket) => {
            const unread = unreadByTicket.has(ticket.id)
            return (
              <Button
                key={ticket.id}
                variant="secondary"
                onPress={() => openTicket(ticket.id)}
                aria-label={`${ticket.subject}, ${ticket.ticket_number}${unread ? ', unread' : ''}`}
                className="h-auto w-full justify-start p-3 text-left"
              >
                <span className="flex w-full items-start gap-2.5">
                  {unread ? (
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" role="img" aria-label="Unread" />
                  ) : (
                    <span className="mt-1.5 size-2 shrink-0" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium tabular-nums text-muted">{ticket.ticket_number}</span>
                      <span className="shrink-0 text-[11px] text-muted">
                        {timeAgo(ticket.last_message_at ?? ticket.created_at)}
                      </span>
                    </span>
                    <span className={`mt-0.5 block truncate text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>
                      {ticket.subject}
                    </span>
                    {ticket.support_categories ? (
                      <span className="mt-0.5 block truncate text-xs text-muted">{ticket.support_categories.name}</span>
                    ) : null}
                    <span className="mt-1.5 block">
                      <StatusPill tone={SUPPORT_STATUS_TONES[ticket.status]} label={ticket.status.replace(/_/g, ' ')} />
                    </span>
                  </span>
                </span>
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}
