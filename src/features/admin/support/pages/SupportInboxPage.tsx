import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Select,
  SelectIndicator,
  SelectPopover,
  SelectTrigger,
  SelectValue,
} from '@heroui/react'
import { Settings2, WifiOff } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { adminFetchSupportStats, adminFetchSupportTickets } from '../../../admin/lib/api'
import type { SupportPriority, SupportTicket, SupportTicketStatus } from '../../../../lib/types'
import { useAuth } from '../../../../hooks/useAuth'
import { useOnline } from '../../../../hooks/useOnline'
import { SUPPORT_STATUS_TONES, logSupportError, supportErrorKind } from '../../../../hooks/useSupportTickets'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { Card } from '../../../../components/ui/Card'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { SearchInput } from '../../../../components/admin/SearchInput'

const STATUS_OPTIONS: { id: SupportTicketStatus | ''; label: string }[] = [
  { id: '', label: 'All statuses' },
  { id: 'new', label: 'New' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting_for_support', label: 'Waiting for support' },
  { id: 'waiting_for_creator', label: 'Waiting for creator' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
]

const PRIORITY_OPTIONS: { id: SupportPriority | ''; label: string }[] = [
  { id: '', label: 'All priorities' },
  { id: 'urgent', label: 'Urgent' },
  { id: 'high', label: 'High' },
  { id: 'normal', label: 'Normal' },
  { id: 'low', label: 'Low' },
]

const ASSIGN_OPTIONS: { id: '' | 'mine' | 'unassigned'; label: string }[] = [
  { id: '', label: 'Everyone' },
  { id: 'mine', label: 'Assigned to me' },
  { id: 'unassigned', label: 'Unassigned' },
]

const PRIORITY_TONES = {
  low: 'slate',
  normal: 'blue',
  high: 'amber',
  urgent: 'red',
} as const

const PAGE_SIZE = 20

function isOverdue(ticket: SupportTicket): boolean {
  if (!ticket.sla_due_at) return false
  if (ticket.status === 'resolved' || ticket.status === 'closed') return false
  return new Date(ticket.sla_due_at).getTime() < Date.now()
}

export function SupportInboxPage() {
  const { user } = useAuth()
  const online = useOnline()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<SupportTicketStatus | ''>('')
  const [priority, setPriority] = useState<SupportPriority | ''>('')
  const [assignee, setAssignee] = useState<'' | 'mine' | 'unassigned'>('')
  const [page, setPage] = useState(0)

  const assignedFilter = assignee === 'mine' ? (user?.id ?? 'mine') : assignee === 'unassigned' ? 'unassigned' : undefined

  const ticketsQuery = useQuery({
    queryKey: ['admin', 'support', 'tickets', { search, status, priority, assignedFilter, page }],
    queryFn: () =>
      adminFetchSupportTickets({
        search: search || undefined,
        status: status || undefined,
        priority: priority || undefined,
        assigned_agent_id: assignedFilter,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    enabled: Boolean(user?.id),
  })

  const statsQuery = useQuery({
    queryKey: ['admin', 'support', 'stats'],
    queryFn: adminFetchSupportStats,
    enabled: Boolean(user?.id),
    staleTime: 30_000,
  })

  useEffect(() => {
    if (ticketsQuery.isError) logSupportError('adminFetchSupportTickets', ticketsQuery.error)
  }, [ticketsQuery.isError, ticketsQuery.error])

  const resetPage = () => setPage(0)

  const tickets: SupportTicket[] = ticketsQuery.data?.data ?? []
  const total = ticketsQuery.data?.count ?? 0
  const stats = statsQuery.data ?? {}
  const offline =
    ticketsQuery.fetchStatus === 'paused' ||
    (ticketsQuery.isError && supportErrorKind(ticketsQuery.error, online) === 'offline')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support inbox"
        description="Every creator support ticket, newest activity first. Pick a ticket to read the conversation."
        actions={
          <Link
            to="/admin?view=support-config"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Settings2 className="size-4" aria-hidden="true" />
            Categories & settings
          </Link>
        }
      />

      {statsQuery.isSuccess ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="status" aria-label="Support queue totals">
          {(
            [
              ['new', 'New'],
              ['open', 'Open'],
              ['waiting_for_support', 'Waiting on us'],
              ['resolved', 'Resolved'],
            ] as const
          ).map(([key, label]) => (
            <Card key={key} padding="sm">
              <p className="text-2xl font-semibold tabular-nums">{stats[key] ?? 0}</p>
              <p className="text-xs text-muted">{label}</p>
            </Card>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <SearchInput
          value={search}
          onChange={(value) => {
            setSearch(value)
            resetPage()
          }}
          placeholder="Search ticket number or subject…"
          label="Search support tickets"
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="support-status-filter" className="text-sm font-medium leading-5 text-foreground">
            Status
          </Label>
          <Select
            aria-label="Filter by status"
            placeholder="All statuses"
            selectedKey={status === '' ? null : status}
            onSelectionChange={(key) => {
              setStatus(key == null ? '' : (String(key) as SupportTicketStatus))
              resetPage()
            }}
            className="w-48"
          >
            <SelectTrigger id="support-status-filter">
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {STATUS_OPTIONS.map((option) => (
                  <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                    {option.label}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="support-priority-filter" className="text-sm font-medium leading-5 text-foreground">
            Priority
          </Label>
          <Select
            aria-label="Filter by priority"
            placeholder="All priorities"
            selectedKey={priority === '' ? null : priority}
            onSelectionChange={(key) => {
              setPriority(key == null ? '' : (String(key) as SupportPriority))
              resetPage()
            }}
            className="w-40"
          >
            <SelectTrigger id="support-priority-filter">
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {PRIORITY_OPTIONS.map((option) => (
                  <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                    {option.label}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="support-assignee-filter" className="text-sm font-medium leading-5 text-foreground">
            Assignee
          </Label>
          <Select
            aria-label="Filter by assignee"
            placeholder="Everyone"
            selectedKey={assignee === '' ? null : assignee}
            onSelectionChange={(key) => {
              setAssignee(key == null ? '' : (String(key) as '' | 'mine' | 'unassigned'))
              resetPage()
            }}
            className="w-44"
          >
            <SelectTrigger id="support-assignee-filter">
              <SelectValue />
              <SelectIndicator />
            </SelectTrigger>
            <SelectPopover>
              <ListBox>
                {ASSIGN_OPTIONS.map((option) => (
                  <ListBoxItem key={option.id} id={option.id} textValue={option.label}>
                    {option.label}
                  </ListBoxItem>
                ))}
              </ListBox>
            </SelectPopover>
          </Select>
        </div>
      </div>

      {ticketsQuery.isLoading ? (
        <ListSkeleton rows={6} />
      ) : offline ? (
        <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-6 py-8 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-warning-soft text-warning-soft-foreground">
            <WifiOff className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">You’re offline</h2>
            <p className="text-xs leading-4 text-muted">Check your connection, then try again.</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11"
            isDisabled={ticketsQuery.isFetching}
            isPending={ticketsQuery.isFetching}
            onPress={() => void ticketsQuery.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : ticketsQuery.isError ? (
        <ErrorState
          title="We couldn’t load the support inbox"
          description="Something went wrong on our side. No tickets were lost — try again."
          isRetrying={ticketsQuery.isFetching}
          onRetry={() => void ticketsQuery.refetch()}
        />
      ) : tickets.length === 0 ? (
        <EmptyState
          title="No tickets found"
          description="No support tickets match your filters."
        />
      ) : (
        <>
          <p className="text-xs leading-4 text-muted" role="status">
            {total} {total === 1 ? 'ticket' : 'tickets'}
            {total > PAGE_SIZE ? ` · page ${page + 1} of ${Math.max(1, Math.ceil(total / PAGE_SIZE))}` : ''}
          </p>
          <div className="space-y-2">
            {tickets.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/admin/support/${ticket.id}`}
                aria-label={`${ticket.subject}, ${ticket.ticket_number}`}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <Card padding="sm" hover>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium tabular-nums text-muted">{ticket.ticket_number}</span>
                      <StatusPill tone={SUPPORT_STATUS_TONES[ticket.status]} label={ticket.status.replace(/_/g, ' ')} />
                      <StatusPill tone={PRIORITY_TONES[ticket.priority]} label={ticket.priority} />
                      {isOverdue(ticket) ? <StatusPill tone="red" label="SLA overdue" /> : null}
                      {ticket.assigned_agent_id ? (
                        <span className="text-[11px] text-muted">
                          {ticket.assigned_agent_id === user?.id ? 'Assigned to you' : 'Assigned'}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted">Unassigned</span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-medium">{ticket.subject}</p>
                    {ticket.support_categories && (
                      <p className="mt-0.5 text-xs text-muted">{ticket.support_categories.name}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted">
                    <div>{ticket.created_at ? new Date(ticket.created_at).toLocaleDateString() : ''}</div>
                  </div>
                </div>
                </Card>
              </Link>
            ))}
          </div>
          {total > PAGE_SIZE ? (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11"
                isDisabled={page === 0 || ticketsQuery.isFetching}
                onPress={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs tabular-nums text-muted" role="status">
                Page {page + 1} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
              </span>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11"
                isDisabled={(page + 1) * PAGE_SIZE >= total || ticketsQuery.isFetching}
                onPress={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
