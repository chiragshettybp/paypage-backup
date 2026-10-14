import { Button, Card } from '@heroui/react'
import { useQuery } from '@tanstack/react-query'
import { HelpCircle, Inbox, MessageSquarePlus, Ticket, WifiOff } from 'lucide-react'
import { useSupport } from '../../hooks/useSupport'
import { SUPPORT_STATUS_TONES, useSupportTickets } from '../../hooks/useSupportTickets'
import { fetchLatestTicketMessage, fetchSupportFaq } from '../../lib/api'
import { supportKeys } from '../../lib/queryClient'
import type { SupportFaqArticle, SupportTicket } from '../../lib/types'
import { timeAgo } from '../../lib/format'
import { EmptyState } from '../ui/EmptyState'
import { ErrorState } from '../ui/ErrorState'
import { InlineLoader, ListSkeleton } from '../ui/LoadingState'
import { StatusPill } from '../ui/StatusPill'

function RecentTicketRow({
  ticket,
  unread,
  onOpen,
}: {
  ticket: SupportTicket
  unread: boolean
  onOpen: (id: string) => void
}) {
  // Best-effort preview: the row renders fully even if this fails.
  const previewQuery = useQuery({
    queryKey: [...supportKeys.messages(ticket.id), 'latest'] as const,
    queryFn: () => fetchLatestTicketMessage(ticket.id),
    staleTime: 30_000,
    retry: 1,
  })
  const preview = previewQuery.data ?? null

  return (
    <Button
      variant="secondary"
      onPress={() => onOpen(ticket.id)}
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
            <span className="shrink-0 text-[11px] text-muted">{timeAgo(ticket.last_message_at ?? ticket.created_at)}</span>
          </span>
          <span className={`mt-0.5 block truncate text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>
            {ticket.subject}
          </span>
          {preview ? (
            <span className="mt-0.5 block truncate text-xs text-muted">
              {preview.sender_role === 'admin' ? 'Support' : 'You'}: {preview.body}
            </span>
          ) : null}
          <span className="mt-1.5 block">
            <StatusPill tone={SUPPORT_STATUS_TONES[ticket.status]} label={ticket.status.replace(/_/g, ' ')} />
          </span>
        </span>
      </span>
    </Button>
  )
}

export function SupportHome() {
  const { openCreateTicket, openList, openTicket } = useSupport()
  const { tickets, isLoading, isError, isOffline, isRetrying, refetch, unreadByTicket } = useSupportTickets()
  const faqQuery = useQuery<SupportFaqArticle[]>({
    queryKey: supportKeys.faq(true),
    queryFn: () => fetchSupportFaq(true),
  })

  const recent = tickets.slice(0, 3)
  const faqs = faqQuery.data ?? []

  const renderTickets = () => {
    if (isLoading) return <ListSkeleton rows={2} />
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
    if (recent.length === 0) {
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
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Recent conversations</h4>
          <Button size="sm" variant="ghost" onPress={openList}>
            View all
          </Button>
        </div>
        <div className="space-y-2" role="list" aria-label="Recent support tickets">
          {recent.map((ticket) => (
            <RecentTicketRow key={ticket.id} ticket={ticket} unread={unreadByTicket.has(ticket.id)} onOpen={openTicket} />
          ))}
        </div>
        {isRetrying ? (
          <p className="flex items-center gap-2 text-xs text-muted" role="status">
            <InlineLoader />
            Refreshing…
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <section aria-labelledby="support-welcome-heading" className="space-y-1">
        <h3 id="support-welcome-heading" className="text-base font-semibold tracking-tight">
          How can we help?
        </h3>
        <p className="text-sm leading-5 text-muted">Message our team or pick up an existing conversation.</p>
      </section>

      <div className="grid grid-cols-1 items-stretch gap-2.5 min-[340px]:grid-cols-2" role="group" aria-label="Support actions">
        <Button variant="secondary" onPress={openCreateTicket} className="h-auto min-h-[4.75rem] flex-col items-start gap-2 whitespace-normal p-3 text-left">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
            <MessageSquarePlus className="size-4.5" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[13px] font-semibold leading-4">Start a conversation</span>
            <span className="mt-0.5 block text-[11px] leading-4 text-muted">Get help from our team</span>
          </span>
        </Button>
        <Button variant="secondary" onPress={openList} className="h-auto min-h-[4.75rem] flex-col items-start gap-2 whitespace-normal p-3 text-left">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
            <Ticket className="size-4.5" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[13px] font-semibold leading-4">My tickets</span>
            <span className="mt-0.5 block text-[11px] leading-4 text-muted">View your support history</span>
          </span>
        </Button>
      </div>

      <section aria-label="Your tickets">{renderTickets()}</section>

      {faqs.length > 0 && (
        <section aria-label="Frequently asked questions" className="space-y-2">
          <h4 className="text-sm font-semibold">Frequently asked questions</h4>
          <div className="space-y-2">
            {faqs.slice(0, 3).map((faq) => (
              <Card key={faq.id} className="p-3">
                <div className="flex items-start gap-2">
                  <HelpCircle className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{faq.question}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{faq.answer}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
