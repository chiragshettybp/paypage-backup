import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Download,
  EyeOff,
  FileText,
  Inbox,
  Lock,
  Paperclip,
  Send,
} from 'lucide-react'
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
  toast,
} from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminDeleteSupportTicket,
  adminFetchSupportAgents,
  adminFetchSupportAttachments,
  adminFetchSupportCategories,
  adminFetchSupportMacros,
  adminFetchSupportMessages,
  adminFetchSupportTicket,
  adminFetchSupportTicketEvents,
  adminRestoreSupportTicket,
  adminSendSupportMessage,
  adminSupportAttachmentSignedUrl,
  adminUpdateSupportTicket,
  adminUploadSupportAttachment,
} from '../../../admin/lib/api'
import type {
  SupportAttachment,
  SupportMacro,
  SupportMessage,
  SupportPriority,
  SupportTicket,
  SupportTicketEvent,
  SupportTicketStatus,
} from '../../../../lib/types'
import { useAuth } from '../../../../hooks/useAuth'
import { logSupportError } from '../../../../hooks/useSupportTickets'
import { supabase } from '../../../../lib/supabase'
import { errorMessage } from '../../../../lib/validators'
import { formatDateTime } from '../../../../lib/format'
import { resolveSupportMacro, supportCreatorName } from '../../../../lib/support'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { Card } from '../../../../components/ui/Card'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { InlineLoader, ListSkeleton } from '../../../../components/ui/LoadingState'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { SUPPORT_STATUS_TONES } from '../../../../hooks/useSupportTickets'

const STATUS_OPTIONS: { id: SupportTicketStatus; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting_for_support', label: 'Waiting for support' },
  { id: 'waiting_for_creator', label: 'Waiting for creator' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
]

const PRIORITY_OPTIONS: { id: SupportPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
  { id: 'urgent', label: 'Urgent' },
]

const PRIORITY_TONES = {
  low: 'slate',
  normal: 'blue',
  high: 'amber',
  urgent: 'red',
} as const

const EVENT_LABELS: Record<string, string> = {
  'ticket.created': 'Ticket created',
  'ticket.status_changed': 'Status changed',
  'ticket.priority_changed': 'Priority changed',
  'ticket.assigned': 'Assignment changed',
  'ticket.category_changed': 'Category changed',
  'ticket.deleted': 'Ticket deleted',
  'ticket.restored': 'Ticket restored',
}

interface TicketCreator {
  id: string
  name: string | null
  username: string | null
  email: string | null
  avatar_url: string | null
}

type AdminSupportTicket = SupportTicket & { profiles?: TicketCreator | null }

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=support"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to support inbox
    </Link>
  )
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value ?? '—'}</dd>
    </div>
  )
}

function MessageRow({ message }: { message: SupportMessage }) {
  const isNote = message.message_type === 'internal_note'
  const isAdmin = message.sender_role === 'admin'
  const senderName =
    message.sender?.username != null
      ? `@${message.sender.username}`
      : (message.sender?.name ?? (isAdmin ? 'Support' : 'Creator'))
  return (
    <li
      className={
        isNote
          ? 'rounded-xl border border-warning/40 bg-warning-soft/40 px-4 py-3'
          : 'rounded-xl bg-surface-secondary px-4 py-3'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 flex-wrap items-center gap-2 text-xs leading-4">
          <span className="font-semibold text-foreground">{senderName}</span>
          {isNote ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning-soft-foreground">
              <EyeOff className="size-3" aria-hidden="true" />
              Internal note
            </span>
          ) : (
            <span className="text-muted">{isAdmin ? 'Support reply' : 'Creator'}</span>
          )}
        </p>
        <p className="shrink-0 text-xs tabular-nums text-muted">{formatDateTime(message.created_at)}</p>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-foreground">{message.body}</p>
    </li>
  )
}

/** {{ticket_number}} / {{subject}} / {{creator_name}} resolve against the ticket. */
function resolveMacro(content: string, ticket: AdminSupportTicket): string {
  return resolveSupportMacro(content, {
    ticket_number: ticket.ticket_number,
    subject: ticket.subject,
    creatorName: supportCreatorName({ username: ticket.profiles?.username, name: ticket.profiles?.name }),
  })
}

/**
 * Admin detail for a single support ticket: the full conversation (public
 * replies and internal notes), the creator, and the status/priority/reply
 * controls. Everything on this page is admin-only: the route sits behind
 * RequireAdmin + AdminForbiddenGate and every query/mutation runs through
 * the is_admin()-gated RLS policies.
 */
export function SupportTicketDetailPage() {
  const params = useParams<{ id: string }>()
  const ticketId = params.id ?? ''
  const navigate = useNavigate()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [reply, setReply] = useState('')
  const [replyType, setReplyType] = useState<'public' | 'internal_note'>('public')
  const [creatorTyping, setCreatorTyping] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastBroadcastRef = useRef(0)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
  }, [])

  const ticketQuery = useQuery({
    queryKey: ['admin', 'support', 'ticket', ticketId],
    queryFn: () => adminFetchSupportTicket(ticketId),
    enabled: Boolean(ticketId) && Boolean(user?.id),
  })

  const messagesQuery = useQuery({
    queryKey: ['admin', 'support', 'messages', ticketId],
    queryFn: () => adminFetchSupportMessages(ticketId),
    enabled: Boolean(ticketId) && Boolean(user?.id),
  })

  const eventsQuery = useQuery({
    queryKey: ['admin', 'support', 'events', ticketId],
    queryFn: () => adminFetchSupportTicketEvents(ticketId),
    enabled: Boolean(ticketId) && Boolean(user?.id),
    staleTime: 30_000,
  })

  const agentsQuery = useQuery({
    queryKey: ['admin', 'support', 'agents'],
    queryFn: adminFetchSupportAgents,
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  })

  const macrosQuery = useQuery({
    queryKey: ['admin', 'support', 'macros'],
    queryFn: adminFetchSupportMacros,
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  })

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'support', 'categories'],
    queryFn: adminFetchSupportCategories,
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  })

  const attachmentsQuery = useQuery({
    queryKey: ['admin', 'support', 'attachments', ticketId],
    queryFn: () => adminFetchSupportAttachments(ticketId),
    enabled: Boolean(ticketId) && Boolean(user?.id),
    staleTime: 30_000,
  })

  useEffect(() => {
    if (ticketQuery.isError) logSupportError('adminFetchSupportTicket', ticketQuery.error)
    if (messagesQuery.isError) logSupportError('adminFetchSupportMessages', messagesQuery.error)
  }, [ticketQuery.isError, ticketQuery.error, messagesQuery.isError, messagesQuery.error])

  // Live creator replies land without a manual refresh. The channel name is
  // shared with the creator's TicketChat panel so transient typing
  // broadcasts cross sessions; row delivery still respects each side's RLS
  // (creators never receive internal notes).
  useEffect(() => {
    if (!ticketId || !user?.id) return
    const channel = supabase.channel(`support-ticket-${ticketId}`)
    channelRef.current = channel
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${ticketId}` },
      () => {
        void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'messages', ticketId] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'ticket', ticketId] })
      },
    )
    channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
      if ((payload as { user_id?: string }).user_id === user.id) return
      setCreatorTyping(true)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => setCreatorTyping(false), 3500)
    })
    channel.subscribe()
    return () => {
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [ticketId, user?.id, queryClient])

  const sendMutation = useMutation({
    mutationFn: () =>
      adminSendSupportMessage({
        ticket_id: ticketId,
        body: reply.trim(),
        message_type: replyType,
      }),
    onSuccess: () => {
      setReply('')
      toast.success(replyType === 'internal_note' ? 'Internal note added' : 'Reply sent')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'messages', ticketId] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'ticket', ticketId] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'tickets'] })
    },
    onError: (error: unknown) => {
      logSupportError('adminSendSupportMessage', error)
      toast.danger(errorMessage(error) || 'Failed to send. Try again.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (updates: { status?: SupportTicketStatus; priority?: SupportPriority; assigned_agent_id?: string | null; category_id?: string | null }) =>
      adminUpdateSupportTicket(ticketId, updates),
    onSuccess: (_data, updates) => {
      const what = updates.status
        ? `Status set to ${updates.status.replace(/_/g, ' ')}`
        : updates.priority
          ? 'Priority updated'
          : updates.assigned_agent_id !== undefined
            ? 'Assignment updated'
            : 'Ticket updated'
      toast.success(what)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'ticket', ticketId] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'tickets'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'events', ticketId] })
    },
    onError: (error: unknown) => {
      logSupportError('adminUpdateSupportTicket', error)
      toast.danger(errorMessage(error) || 'Failed to update the ticket. Try again.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => adminDeleteSupportTicket(ticketId, false),
    onSuccess: () => {
      toast.success('Ticket deleted')
      setDeleteOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'tickets'] })
      navigate('/admin?view=support')
    },
    onError: (error: unknown) => {
      logSupportError('adminDeleteSupportTicket', error)
      toast.danger(errorMessage(error) || 'Failed to delete the ticket. Try again.')
    },
  })

  const restoreMutation = useMutation({
    mutationFn: () => adminRestoreSupportTicket(ticketId),
    onSuccess: () => {
      toast.success('Ticket restored')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'ticket', ticketId] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'tickets'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'support', 'events', ticketId] })
    },
    onError: (error: unknown) => {
      logSupportError('adminRestoreSupportTicket', error)
      toast.danger(errorMessage(error) || 'Failed to restore the ticket. Try again.')
    },
  })

  if (!ticketId) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <EmptyState
          icon={Inbox}
          title="No ticket selected"
          description="Head back to the inbox and pick a ticket."
        />
      </div>
    )
  }

  if (ticketQuery.isLoading) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ListSkeleton rows={5} />
      </div>
    )
  }

  if (ticketQuery.isError) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this ticket"
          description="It may no longer exist, or something went wrong while fetching it. Please go back and try again."
          isRetrying={ticketQuery.isFetching}
          onRetry={() => void ticketQuery.refetch()}
        />
      </div>
    )
  }

  const ticket = ticketQuery.data as AdminSupportTicket | undefined
  if (!ticket) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <EmptyState
          icon={Inbox}
          title="That ticket no longer exists"
          description="It was probably removed along with the creator’s account. Head back to the inbox for the rest."
        />
      </div>
    )
  }

  const messages: SupportMessage[] = messagesQuery.data ?? []
  const events: SupportTicketEvent[] = eventsQuery.data ?? []
  const agents = agentsQuery.data ?? []
  const macros: SupportMacro[] = macrosQuery.data ?? []
  const attachments: SupportAttachment[] = attachmentsQuery.data ?? []
  const creator = ticket.profiles ?? null
  const canSend = reply.trim().length > 0 && !sendMutation.isPending
  const busy = updateMutation.isPending
  const deleted = ticket.deleted_at != null

  const broadcastTyping = (value: string) => {
    setReply(value)
    if (!channelRef.current || !user?.id || value.length === 0) return
    const now = Date.now()
    if (now - lastBroadcastRef.current < 2000) return
    lastBroadcastRef.current = now
    void channelRef.current
      .send({ type: 'broadcast', event: 'typing', payload: { user_id: user.id } })
      .catch(() => {})
  }

  const insertMacro = (macro: SupportMacro) => {
    const resolved = resolveMacro(macro.content, ticket)
    setReply((prev) => (prev.length > 0 && !prev.endsWith('\n') ? `${prev}\n${resolved}` : `${prev}${resolved}`))
  }

  const downloadAttachment = async (attachment: SupportAttachment) => {
    try {
      const url = await adminSupportAttachmentSignedUrl(attachment.storage_path)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      logSupportError('adminSupportAttachmentSignedUrl', error)
      toast.danger('Could not open that file. Try again.')
    }
  }

  const handleFiles = async (picked: FileList | null) => {
    if (!picked || picked.length === 0) return
    setUploading(true)
    try {
      for (const file of Array.from(picked)) {
        try {
          await adminUploadSupportAttachment({ file, ticket_id: ticketId })
        } catch (error) {
          logSupportError('adminUploadSupportAttachment', error)
          toast.danger(errorMessage(error) || 'An upload failed. Try again.')
        }
      }
      void attachmentsQuery.refetch()
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-6">
      <DetailBackLink />

      {deleted ? (
        <div role="alert" className="rounded-2xl border border-danger/40 bg-danger-soft/30 px-4 py-3 text-sm leading-5">
          <p className="font-semibold">This ticket is deleted{ticket.is_spam ? ' (marked as spam)' : ''}.</p>
          <p className="mt-0.5 text-muted">The creator no longer sees it. Restore it to keep working on it.</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2 min-h-11"
            isDisabled={restoreMutation.isPending}
            isPending={restoreMutation.isPending}
            onPress={() => restoreMutation.mutate()}
          >
            Restore ticket
          </Button>
        </div>
      ) : null}

      <div className="space-y-2">
        <PageHeader
          title={ticket.subject}
          description={
            <span>
              <span className="font-mono tabular-nums">{ticket.ticket_number}</span>
              {' · opened '}
              {formatDateTime(ticket.created_at)}
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={SUPPORT_STATUS_TONES[ticket.status]} label={ticket.status.replace(/_/g, ' ')} size="md" />
              <StatusPill tone={PRIORITY_TONES[ticket.priority]} label={`${ticket.priority} priority`} size="md" />
            </div>
          }
        />
        <PageMetaBar
          sources={[{ label: 'Conversation, creator and status read live from the support tables', kind: 'authoritative' }]}
          updatedAt={ticket.last_message_at ?? ticket.updated_at}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card padding="lg">
          <div className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Conversation</h2>
              <p className="flex items-center gap-1.5 text-sm leading-5 text-muted">
                <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                Internal notes stay between admins — the creator never sees them.
              </p>
            </div>
            {messagesQuery.isLoading ? (
              <ListSkeleton rows={3} />
            ) : messagesQuery.isError ? (
              <ErrorState
                title="We couldn’t load the messages"
                description="The ticket itself loaded. Try refreshing just the conversation."
                isRetrying={messagesQuery.isFetching}
                onRetry={() => void messagesQuery.refetch()}
                className="py-8"
              />
            ) : messages.length === 0 ? (
              <p className="text-sm leading-5 text-muted">No messages yet. Send the first reply below.</p>
            ) : (
              <ul className="space-y-2" aria-label="Ticket conversation">
                {messages.map((message) => (
                  <MessageRow key={message.id} message={message} />
                ))}
              </ul>
            )}
            {creatorTyping ? (
              <p className="text-xs italic text-muted" role="status">
                Creator is typing…
              </p>
            ) : null}

            {attachments.length > 0 || uploading ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted">Attachments</p>
                <ul className="space-y-1.5" aria-label="Ticket attachments">
                  {attachments.map((attachment) => (
                    <li
                      key={attachment.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">{attachment.original_filename}</span>
                          <span className="block text-[11px] tabular-nums text-muted">
                            {(attachment.file_size / 1024).toFixed(1)} KB
                          </span>
                        </span>
                      </span>
                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        aria-label={`Download ${attachment.original_filename}`}
                        onPress={() => void downloadAttachment(attachment)}
                        className="min-h-10 min-w-10 shrink-0"
                      >
                        <Download className="size-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
                {uploading ? (
                  <p className="flex items-center gap-2 text-xs text-muted" role="status">
                    <InlineLoader />
                    Uploading…
                  </p>
                ) : null}
              </div>
            ) : null}

            {!deleted ? (
            <div className="space-y-3 border-t border-separator pt-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="support-reply-type" className="text-sm font-medium leading-5 text-foreground">
                  Reply type
                </Label>
                <Select
                  aria-label="Reply type"
                  selectedKey={replyType}
                  onSelectionChange={(key) => setReplyType((key as 'public' | 'internal_note') ?? 'public')}
                  className="w-56 max-w-full"
                >
                  <SelectTrigger id="support-reply-type">
                    <SelectValue />
                    <SelectIndicator />
                  </SelectTrigger>
                  <SelectPopover>
                    <ListBox>
                      <ListBoxItem id="public" textValue="Public reply">Public reply</ListBoxItem>
                      <ListBoxItem id="internal_note" textValue="Internal note">Internal note</ListBoxItem>
                    </ListBox>
                  </SelectPopover>
                </Select>
              </div>
              {macros.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="support-macro" className="text-sm font-medium leading-5 text-foreground">
                    Saved reply
                  </Label>
                  <Select
                    aria-label="Insert a saved reply"
                    placeholder="Insert a saved reply…"
                    selectedKey={null}
                    onSelectionChange={(key) => {
                      if (key == null) return
                      const macro = macros.find((m) => m.id === String(key))
                      if (macro) insertMacro(macro)
                    }}
                    className="w-full max-w-full"
                  >
                    <SelectTrigger id="support-macro">
                      <SelectValue />
                      <SelectIndicator />
                    </SelectTrigger>
                    <SelectPopover>
                      <ListBox>
                        {macros.map((macro) => (
                          <ListBoxItem key={macro.id} id={macro.id} textValue={macro.name}>
                            {macro.name}
                          </ListBoxItem>
                        ))}
                      </ListBox>
                    </SelectPopover>
                  </Select>
                </div>
              ) : null}
              <TextareaField
                id="support-reply"
                label={replyType === 'internal_note' ? 'Internal note (admins only)' : 'Reply to the creator'}
                value={reply}
                onChange={broadcastTyping}
                placeholder={replyType === 'internal_note' ? 'Note for the team…' : 'Write a reply…'}
                rows={4}
                maxLength={4000}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="md"
                  className="min-h-11"
                  isDisabled={!canSend}
                  isPending={sendMutation.isPending}
                  onPress={() => sendMutation.mutate()}
                >
                  <Send className="size-4" aria-hidden="true" />
                  {replyType === 'internal_note' ? 'Add note' : 'Send reply'}
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  className="min-h-11"
                  isDisabled={uploading}
                  onPress={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-4" aria-hidden="true" />
                  Attach
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  aria-label="Choose files to attach"
                  onChange={(event) => void handleFiles(event.target.files)}
                />
                {sendMutation.isPending ? <InlineLoader label="Sending" /> : null}
              </div>
            </div>
            ) : null}
          </div>
        </Card>

        <div className="space-y-4">
          <Card padding="lg">
            <div className="space-y-4">
              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Ticket controls</h2>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="support-status" className="text-sm font-medium leading-5 text-foreground">
                  Status
                </Label>
                <Select
                  aria-label="Ticket status"
                  selectedKey={ticket.status}
                  isDisabled={busy || deleted}
                  onSelectionChange={(key) => {
                    if (key == null) return
                    updateMutation.mutate({ status: String(key) as SupportTicketStatus })
                  }}
                >
                  <SelectTrigger id="support-status">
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
                <Label htmlFor="support-priority" className="text-sm font-medium leading-5 text-foreground">
                  Priority
                </Label>
                <Select
                  aria-label="Ticket priority"
                  selectedKey={ticket.priority}
                  isDisabled={busy || deleted}
                  onSelectionChange={(key) => {
                    if (key == null) return
                    updateMutation.mutate({ priority: String(key) as SupportPriority })
                  }}
                >
                  <SelectTrigger id="support-priority">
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
                <Label htmlFor="support-assignee" className="text-sm font-medium leading-5 text-foreground">
                  Assigned to
                </Label>
                <Select
                  aria-label="Assigned agent"
                  placeholder="Unassigned"
                  selectedKey={ticket.assigned_agent_id ?? null}
                  isDisabled={busy || deleted || agentsQuery.isLoading}
                  onSelectionChange={(key) => {
                    updateMutation.mutate({ assigned_agent_id: key == null ? null : String(key) })
                  }}
                  className="w-full max-w-full"
                >
                  <SelectTrigger id="support-assignee">
                    <SelectValue />
                    <SelectIndicator />
                  </SelectTrigger>
                  <SelectPopover>
                    <ListBox>
                      {agents.map((agent) => (
                        <ListBoxItem
                          key={agent.id}
                          id={agent.id}
                          textValue={agent.username ? `@${agent.username}` : (agent.name ?? agent.email ?? agent.id)}
                        >
                          {agent.username ? `@${agent.username}` : (agent.name ?? agent.email ?? 'Agent')}
                        </ListBoxItem>
                      ))}
                    </ListBox>
                  </SelectPopover>
                </Select>
                <div className="flex flex-wrap gap-2">
                  {ticket.assigned_agent_id !== user?.id ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-10"
                      isDisabled={busy || deleted}
                      onPress={() => updateMutation.mutate({ assigned_agent_id: user?.id ?? null })}
                    >
                      Assign to me
                    </Button>
                  ) : null}
                  {ticket.assigned_agent_id ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      isDisabled={busy || deleted}
                      onPress={() => updateMutation.mutate({ assigned_agent_id: null })}
                    >
                      Unassign
                    </Button>
                  ) : null}
                </div>
              </div>
              {(categoriesQuery.data ?? []).length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="support-category" className="text-sm font-medium leading-5 text-foreground">
                    Category
                  </Label>
                  <Select
                    aria-label="Ticket category"
                    placeholder="No category"
                    selectedKey={ticket.category_id ?? null}
                    isDisabled={busy || deleted}
                    onSelectionChange={(key) => {
                      updateMutation.mutate({ category_id: key == null ? null : String(key) })
                    }}
                    className="w-full max-w-full"
                  >
                    <SelectTrigger id="support-category">
                      <SelectValue />
                      <SelectIndicator />
                    </SelectTrigger>
                    <SelectPopover>
                      <ListBox>
                        {(categoriesQuery.data ?? []).map((category) => (
                          <ListBoxItem key={category.id} id={category.id} textValue={category.name}>
                            {category.name}
                          </ListBoxItem>
                        ))}
                      </ListBox>
                    </SelectPopover>
                  </Select>
                </div>
              ) : null}
              {busy ? (
                <p className="flex items-center gap-2 text-xs text-muted" role="status">
                  <InlineLoader />
                  Saving…
                </p>
              ) : null}
            </div>
          </Card>

          <Card padding="lg">
            <div className="space-y-4">
              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Details</h2>
              <dl className="space-y-3 text-sm leading-5">
                <InfoRow label="Category" value={ticket.support_categories?.name} />
                <InfoRow
                  label="Creator"
                  value={
                    creator ? (
                      <Link
                        to={`/admin/creators/${creator.id}`}
                        className="text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        {creator.username ? `@${creator.username}` : (creator.name || 'View creator')}
                      </Link>
                    ) : (
                      '—'
                    )
                  }
                />
                {creator?.email ? <InfoRow label="Email" value={creator.email} /> : null}
                <InfoRow label="Last activity" value={formatDateTime(ticket.last_message_at ?? ticket.updated_at)} />
                {ticket.sla_due_at ? <InfoRow label="SLA due" value={formatDateTime(ticket.sla_due_at)} /> : null}
                {ticket.first_response_at ? <InfoRow label="First response" value={formatDateTime(ticket.first_response_at)} /> : null}
                {ticket.resolved_at ? <InfoRow label="Resolved" value={formatDateTime(ticket.resolved_at)} /> : null}
                {ticket.closed_at ? <InfoRow label="Closed" value={formatDateTime(ticket.closed_at)} /> : null}
              </dl>
              <div className="border-t border-separator pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Original request</p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-foreground">{ticket.description}</p>
              </div>
            </div>
          </Card>

          <Card padding="lg">
            <div className="space-y-3">
              <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">History</h2>
              {eventsQuery.isLoading ? (
                <ListSkeleton rows={3} />
              ) : eventsQuery.isError ? (
                <ErrorState
                  title="We couldn’t load the history"
                  description="Try refreshing this section."
                  isRetrying={eventsQuery.isFetching}
                  onRetry={() => void eventsQuery.refetch()}
                  className="py-6"
                />
              ) : events.length === 0 ? (
                <p className="text-sm leading-5 text-muted">No recorded changes yet.</p>
              ) : (
                <ul className="space-y-2" aria-label="Ticket history">
                  {events.map((event) => (
                    <li key={event.id} className="flex items-start justify-between gap-2 text-xs leading-4">
                      <span className="min-w-0">
                        <span className="font-medium text-foreground">
                          {EVENT_LABELS[event.action] ?? event.action}
                        </span>
                        {event.action === 'ticket.status_changed' && event.details ? (
                          <span className="text-muted">
                            {' '}
                            {String((event.details as Record<string, unknown>).from ?? '').replace(/_/g, ' ')} →{' '}
                            {String((event.details as Record<string, unknown>).to ?? '').replace(/_/g, ' ')}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted">{formatDateTime(event.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          {!deleted ? (
            <Card padding="lg">
              <div className="space-y-2">
                <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">Danger zone</h2>
                <p className="text-xs leading-4 text-muted">
                  Deleting hides the ticket from the creator and the inbox. It can be restored from this page.
                </p>
                <Button
                  variant="danger"
                  size="sm"
                  className="min-h-11"
                  onPress={() => setDeleteOpen(true)}
                >
                  Delete ticket
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        isOpen={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this ticket?"
        description={`“${ticket.subject}” (${ticket.ticket_number}) will be hidden from the creator and the inbox. Message history is kept so it can be restored.`}
        confirmLabel="Delete ticket"
        tone="danger"
        isPending={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  )
}
