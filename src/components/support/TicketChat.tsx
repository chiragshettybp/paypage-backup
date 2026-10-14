import { useEffect, useRef, useState } from 'react'
import { Avatar, Button, Card, Input, TextField, toast } from '@heroui/react'
import { Download, FileText, Paperclip, Send, WifiOff } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  fetchSupportAttachments,
  fetchSupportSettings,
  fetchSupportTicket,
  fetchSupportMessages,
  sendSupportMessage,
  markSupportTicketRead,
  supportAttachmentSignedUrl,
  uploadSupportAttachment,
} from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { supportKeys } from '../../lib/queryClient'
import { SUPPORT_LIMITS } from '../../lib/constants'
import type { SupportAttachment, SupportMessage, SupportTicket } from '../../lib/types'
import { errorMessage } from '../../lib/validators'
import { cn } from '../../lib/utils'
import { useAuth } from '../../hooks/useAuth'
import { useOnline } from '../../hooks/useOnline'
import { logSupportError, supportErrorKind } from '../../hooks/useSupportTickets'
import { InlineLoader } from '../ui/LoadingState'
import { ErrorState } from '../ui/ErrorState'

function draftKey(ticketId: string, userId: string): string {
  return `support-draft-${ticketId}-${userId}`
}

function AttachmentRow({ attachment }: { attachment: SupportAttachment }) {
  const [busy, setBusy] = useState(false)
  const isImage = attachment.mime_type.startsWith('image/')

  const open = async () => {
    setBusy(true)
    try {
      const url = await supportAttachmentSignedUrl(attachment.storage_path)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      logSupportError('supportAttachmentSignedUrl', error)
      toast.danger('Could not open that file. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
      <span className="flex min-w-0 items-center gap-2">
        {isImage ? (
          <Paperclip className="size-4 shrink-0 text-muted" aria-hidden="true" />
        ) : (
          <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
        )}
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
        isDisabled={busy}
        onPress={() => void open()}
        className="min-h-10 min-w-10 shrink-0"
      >
        {busy ? <InlineLoader /> : <Download className="size-4" aria-hidden="true" />}
      </Button>
    </li>
  )
}

export function TicketChat({ ticketId }: { ticketId: string | null }) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const online = useOnline()
  const userId = user?.id ?? null
  const [message, setMessage] = useState('')
  const [peerTyping, setPeerTyping] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const clientIdRef = useRef<string | null>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastBroadcastRef = useRef(0)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  // Drafts survive view switches and refreshes: they are keyed per ticket +
  // user and only cleared after the server confirms the send.
  useEffect(() => {
    if (!ticketId || !userId) return
    try {
      setMessage(window.localStorage.getItem(draftKey(ticketId, userId)) ?? '')
    } catch {
      setMessage('')
    }
    clientIdRef.current = null
  }, [ticketId, userId])

  useEffect(() => {
    if (!ticketId || !userId) return
    try {
      if (message.length > 0) window.localStorage.setItem(draftKey(ticketId, userId), message)
      else window.localStorage.removeItem(draftKey(ticketId, userId))
    } catch {
      // Private mode / quota: the draft simply does not persist.
    }
  }, [message, ticketId, userId])

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
  }, [])

  const ticketQuery = useQuery({
    queryKey: ticketId ? supportKeys.ticket(ticketId, userId) : supportKeys.tickets(),
    queryFn: () => fetchSupportTicket(ticketId as string),
    enabled: Boolean(ticketId) && Boolean(userId),
  })

  const messagesQuery = useQuery({
    queryKey: ticketId ? supportKeys.messages(ticketId) : supportKeys.tickets(),
    queryFn: () => fetchSupportMessages(ticketId as string),
    enabled: Boolean(ticketId) && Boolean(userId),
  })

  const attachmentsQuery = useQuery({
    queryKey: ticketId ? [...supportKeys.messages(ticketId), 'attachments'] as const : supportKeys.tickets(),
    queryFn: () => fetchSupportAttachments(ticketId as string),
    enabled: Boolean(ticketId) && Boolean(userId),
    staleTime: 30_000,
  })

  const settingsQuery = useQuery({
    queryKey: supportKeys.settings(),
    queryFn: fetchSupportSettings,
    staleTime: 60_000,
    retry: 1,
  })

  const sendMutation = useMutation({
    mutationFn: () => {
      // Reuse the same client id across retries of one composed message so a
      // retry converges on the original row (unique ticket+client index)
      // instead of posting a duplicate.
      if (!clientIdRef.current) {
        clientIdRef.current =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      }
      return sendSupportMessage({
        ticket_id: ticketId as string,
        body: message.trim(),
        client_message_id: clientIdRef.current,
      })
    },
    onSuccess: () => {
      setMessage('')
      clientIdRef.current = null
      if (ticketId && userId) {
        try {
          window.localStorage.removeItem(draftKey(ticketId, userId))
        } catch {
          // Non-fatal.
        }
      }
      if (ticketId) {
        void queryClient.invalidateQueries({ queryKey: supportKeys.messages(ticketId) })
      }
      void queryClient.invalidateQueries({ queryKey: supportKeys.all })
    },
    onError: (error: unknown) => {
      // The draft is deliberately kept so the message can be retried.
      logSupportError('sendSupportMessage', error)
      toast.danger(`${errorMessage(error) || 'Failed to send message'}. Your text is kept — try again.`)
    },
  })

  useEffect(() => {
    if (ticketId && userId) void markSupportTicketRead(ticketId)
  }, [ticketId, userId])

  // Live conversation: inserts, edits and deletions land without a manual
  // refresh, plus transient typing broadcasts (never persisted). The channel
  // is scoped to the open ticket and removed when the ticket/user changes.
  useEffect(() => {
    if (!ticketId || !userId) return
    const channel = supabase.channel(`support-ticket-${ticketId}`)
    channelRef.current = channel
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${ticketId}` },
      () => {
        void queryClient.invalidateQueries({ queryKey: supportKeys.messages(ticketId) })
        void queryClient.invalidateQueries({ queryKey: supportKeys.all })
        void markSupportTicketRead(ticketId)
      },
    )
    channel.on('broadcast', { event: 'typing' }, ({ payload }) => {
      if ((payload as { user_id?: string }).user_id === userId) return
      setPeerTyping(true)
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => setPeerTyping(false), SUPPORT_LIMITS.typingExpiryMs)
    })
    channel.subscribe()
    return () => {
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [ticketId, userId, queryClient])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messagesQuery.data])

  useEffect(() => {
    if (ticketQuery.isError) logSupportError('fetchSupportTicket', ticketQuery.error)
    if (messagesQuery.isError) logSupportError('fetchSupportMessages', messagesQuery.error)
  }, [ticketQuery.isError, ticketQuery.error, messagesQuery.isError, messagesQuery.error])

  if (!ticketId) return null
  const paused = ticketQuery.fetchStatus === 'paused' || messagesQuery.fetchStatus === 'paused'
  if (ticketQuery.isLoading || messagesQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-10">
        <InlineLoader label="Loading conversation" />
      </div>
    )
  }
  if (paused || ticketQuery.isError || messagesQuery.isError) {
    const failed = ticketQuery.isError ? ticketQuery.error : messagesQuery.error
    if (paused || supportErrorKind(failed, online) === 'offline') {
      const retrying = ticketQuery.isFetching || messagesQuery.isFetching
      return (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface px-6 py-8 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-warning-soft text-warning-soft-foreground">
            <WifiOff className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h4 className="text-sm font-semibold">You’re offline</h4>
            <p className="text-xs leading-4 text-muted">Check your connection, then try again.</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11"
            isDisabled={retrying}
            isPending={retrying}
            onPress={() => {
              void ticketQuery.refetch()
              void messagesQuery.refetch()
            }}
          >
            Try again
          </Button>
        </div>
      )
    }
    return (
      <ErrorState
        title="We couldn’t load this conversation"
        description="Something went wrong on our side. Your messages are safe — try again."
        isRetrying={ticketQuery.isFetching || messagesQuery.isFetching}
        onRetry={() => {
          void ticketQuery.refetch()
          void messagesQuery.refetch()
        }}
      />
    )
  }

  const ticket: SupportTicket | undefined = ticketQuery.data
  const messages: SupportMessage[] = messagesQuery.data ?? []
  const attachments: SupportAttachment[] = attachmentsQuery.data ?? []
  const creatorCanReopen = settingsQuery.data?.creator_can_reopen ?? true
  const settled = ticket?.status === 'resolved' || ticket?.status === 'closed'
  const composerLocked = settled && !creatorCanReopen

  const canSend =
    message.trim().length > 0 && message.trim().length <= SUPPORT_LIMITS.messageMax && !sendMutation.isPending

  const handleSend = () => {
    if (canSend && !composerLocked) sendMutation.mutate()
  }

  const broadcastTyping = (value: string) => {
    setMessage(value)
    if (!ticketId || !userId || value.length === 0 || !channelRef.current) return
    const now = Date.now()
    if (now - lastBroadcastRef.current < 2000) return
    lastBroadcastRef.current = now
    void channelRef.current
      .send({
        type: 'broadcast',
        event: 'typing',
        payload: { user_id: userId },
      })
      .catch(() => {})
  }

  const handleFiles = async (picked: FileList | null) => {
    setUploadError(null)
    if (!picked || !ticketId || picked.length === 0) return
    setUploading((n) => n + picked.length)
    try {
      for (const file of Array.from(picked)) {
        try {
          await uploadSupportAttachment({ file, ticket_id: ticketId })
        } catch (error) {
          logSupportError('uploadSupportAttachment', error)
          setUploadError(errorMessage(error) || 'An upload failed. Try again.')
        }
      }
      void attachmentsQuery.refetch()
    } finally {
      setUploading(0)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-col space-y-3">
      <Card className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{ticket?.subject}</p>
            <p className="text-xs tabular-nums text-muted">{ticket?.ticket_number}</p>
          </div>
          <span className="shrink-0 rounded-full bg-surface-secondary px-2 py-0.5 text-xs capitalize">
            {ticket?.status.replace(/_/g, ' ')}
          </span>
        </div>
      </Card>

      {settled ? (
        <div
          role="status"
          className="rounded-2xl border border-border bg-surface-secondary px-4 py-3 text-xs leading-4 text-muted"
        >
          {composerLocked ? (
            <p>
              This ticket is {ticket?.status}. It is read-only now — open a new ticket if you need more help.
            </p>
          ) : (
            <p>
              This ticket is {ticket?.status}. Sending a message will reopen it for our team.
            </p>
          )}
        </div>
      ) : null}

      <div className="space-y-3 overflow-auto rounded-lg border border-separator p-3" role="log" aria-label="Conversation messages" aria-live="polite">
        {messages.length === 0 && ticket ? (
          <div className="flex justify-end gap-2">
            <div className="max-w-[80%] rounded-lg bg-accent px-3 py-2 text-accent-foreground">
              <p className="whitespace-pre-wrap text-sm">{ticket.description}</p>
              <p className="mt-1 text-xs opacity-70">
                {new Date(ticket.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
        ) : null}
        {messages.map((msg) => {
          const isAdmin = msg.sender_role === 'admin'
          return (
            <div key={msg.id} className={cn('flex gap-2', !isAdmin && 'flex-row-reverse')}>
              <Avatar size="sm" className="mt-0.5 shrink-0" aria-hidden="true">
                <Avatar.Fallback>{isAdmin ? 'S' : 'Y'}</Avatar.Fallback>
              </Avatar>
              <div
                className={cn(
                  'max-w-[80%] rounded-lg px-3 py-2',
                  isAdmin ? 'bg-surface-secondary text-foreground' : 'bg-accent text-accent-foreground',
                )}
              >
                <p className="whitespace-pre-wrap text-sm">{msg.body}</p>
                <p className="mt-1 text-xs opacity-70">
                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          )
        })}
        {peerTyping ? (
          <p className="text-xs italic text-muted" role="status">
            Support is typing…
          </p>
        ) : null}
        <div ref={messagesEndRef} />
      </div>

      {attachments.length > 0 || uploading > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted">Attachments</p>
          <ul className="space-y-1.5" aria-label="Ticket attachments">
            {attachments.map((attachment) => (
              <AttachmentRow key={attachment.id} attachment={attachment} />
            ))}
          </ul>
          {uploading > 0 ? (
            <p className="flex items-center gap-2 text-xs text-muted" role="status">
              <InlineLoader />
              Uploading…
            </p>
          ) : null}
          {uploadError ? (
            <p role="alert" className="text-xs font-medium leading-4 text-danger">
              {uploadError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <Button
          variant="secondary"
          isIconOnly
          aria-label="Attach a file"
          isDisabled={uploading > 0 || composerLocked}
          onPress={() => fileInputRef.current?.click()}
          className="shrink-0"
        >
          <Paperclip className="size-4" aria-hidden="true" />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="sr-only"
          aria-label="Choose files to attach"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <TextField
          value={message}
          onChange={broadcastTyping}
          aria-label="Type your message"
          className="min-w-0 flex-1"
          isDisabled={composerLocked}
        >
          <Input
            placeholder={composerLocked ? 'This ticket is read-only' : 'Type your message...'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            className="w-full"
          />
        </TextField>
        <Button
          variant="primary"
          isIconOnly
          aria-label="Send message"
          isDisabled={!canSend || composerLocked}
          isPending={sendMutation.isPending}
          onPress={handleSend}
          className="shrink-0"
        >
          <Send className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {message.trim().length > SUPPORT_LIMITS.messageMax ? (
        <p role="alert" className="text-xs leading-4 text-danger">
          Messages can be up to {SUPPORT_LIMITS.messageMax.toLocaleString()} characters.
        </p>
      ) : null}
    </div>
  )
}
