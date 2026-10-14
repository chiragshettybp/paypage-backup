import { useRef, useState } from 'react'
import { Button, toast } from '@heroui/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Paperclip, X } from 'lucide-react'
import { useSupport } from '../../hooks/useSupport'
import {
  createSupportTicket,
  fetchSupportCategories,
  fetchSupportSettings,
  fetchSupportSuggestedQuestions,
  uploadSupportAttachment,
} from '../../lib/api'
import { supportKeys } from '../../lib/queryClient'
import { SUPPORT_LIMITS } from '../../lib/constants'
import { formatSupportBytes } from '../../lib/support'
import type { SupportCategory, SupportSettings, SupportSuggestedQuestion, SupportTicket } from '../../lib/types'
import { errorMessage } from '../../lib/validators'
import { cn } from '../../lib/utils'
import { FormField } from '../ui/FormField'
import { TextareaField } from '../ui/TextareaField'
import { InlineLoader } from '../ui/LoadingState'

const formatBytes = formatSupportBytes

export function TicketCreate() {
  const { openHome, openTicket } = useSupport()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [fileError, setFileError] = useState<string | null>(null)

  const categoriesQuery = useQuery<SupportCategory[]>({
    queryKey: supportKeys.categories(),
    queryFn: fetchSupportCategories,
  })

  const settingsQuery = useQuery<SupportSettings | null>({
    queryKey: supportKeys.settings(),
    queryFn: fetchSupportSettings,
    staleTime: 60_000,
    retry: 1,
  })

  const questionsQuery = useQuery<SupportSuggestedQuestion[]>({
    queryKey: [...supportKeys.all, 'suggested-questions', categoryId ?? 'all'] as const,
    queryFn: () => fetchSupportSuggestedQuestions(categoryId),
    enabled: categoriesQuery.isSuccess,
  })

  const settings = settingsQuery.data ?? null
  const newTicketsAllowed = settings?.allow_new_tickets ?? true
  const allowedTypes = settings?.attachment_allowed_types?.length
    ? settings.attachment_allowed_types
    : [...SUPPORT_LIMITS.attachmentFallbackTypes]
  const maxBytes = (settings?.attachment_max_size_mb ?? 10) * 1024 * 1024

  const createMutation = useMutation({
    mutationFn: async () => {
      const ticket = await createSupportTicket({
        category_id: categoryId,
        subject: subject.trim(),
        description: description.trim(),
        priority: settings?.default_priority ?? undefined,
      })
      // Attachments are staged locally until the ticket exists (rows need a
      // ticket id). A failed upload never blocks the ticket: the ticket is
      // real, the failure is reported, and the conversation still opens.
      let failed = 0
      for (const file of files) {
        try {
          await uploadSupportAttachment({ file, ticket_id: ticket.id })
        } catch {
          failed += 1
        }
      }
      return { ticket, failed }
    },
    onSuccess: ({ ticket, failed }: { ticket: SupportTicket; failed: number }) => {
      toast.success('Ticket created')
      if (failed > 0) {
        toast.danger(
          failed === files.length
            ? 'Ticket created, but attachments failed to upload. You can retry from the conversation.'
            : `${failed} attachment${failed === 1 ? '' : 's'} failed to upload. You can retry from the conversation.`,
        )
      }
      void queryClient.invalidateQueries({ queryKey: supportKeys.all })
      openTicket(ticket.id)
    },
    onError: (error: unknown) => {
      toast.danger(errorMessage(error) || 'Failed to create ticket')
    },
  })

  const trimmedSubject = subject.trim()
  const trimmedDescription = description.trim()
  const subjectValid =
    trimmedSubject.length >= SUPPORT_LIMITS.subjectMin && trimmedSubject.length <= SUPPORT_LIMITS.subjectMax
  const descriptionValid =
    trimmedDescription.length >= SUPPORT_LIMITS.descriptionMin &&
    trimmedDescription.length <= SUPPORT_LIMITS.descriptionMax
  const canSubmit =
    subjectValid && descriptionValid && newTicketsAllowed && !createMutation.isPending && !settingsQuery.isPending

  const pickFiles = (picked: FileList | null) => {
    setFileError(null)
    if (!picked) return
    const next = [...files]
    for (const file of Array.from(picked)) {
      if (next.length >= SUPPORT_LIMITS.attachmentMaxCount) {
        setFileError(`You can attach up to ${SUPPORT_LIMITS.attachmentMaxCount} files.`)
        break
      }
      if (!allowedTypes.includes(file.type)) {
        setFileError(`“${file.name}” is not an allowed file type.`)
        continue
      }
      if (file.size > maxBytes) {
        setFileError(`“${file.name}” is too large (max ${(maxBytes / 1024 / 1024).toFixed(0)} MB).`)
        continue
      }
      next.push(file)
    }
    setFiles(next)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const applyQuestion = (question: SupportSuggestedQuestion) => {
    if (question.suggested_subject) setSubject(question.suggested_subject)
    if (question.suggested_message) setDescription(question.suggested_message)
  }

  const questions = questionsQuery.data ?? []

  return (
    <div className="space-y-4">
      {settingsQuery.isSuccess && !newTicketsAllowed ? (
        <div
          role="alert"
          className="rounded-2xl border border-border bg-surface-secondary px-4 py-3 text-sm leading-5 text-foreground"
        >
          <p className="font-semibold">New tickets are paused</p>
          <p className="mt-0.5 text-muted">
            Our team has temporarily paused new requests. Your existing conversations under “My tickets” still work.
          </p>
        </div>
      ) : null}

      <div>
        <p className="text-sm font-medium leading-5 text-foreground">Category</p>
        {categoriesQuery.isLoading ? (
          <div className="mt-2">
            <InlineLoader label="Loading categories" />
          </div>
        ) : (categoriesQuery.data ?? []).length === 0 ? (
          <p className="mt-2 text-xs leading-4 text-muted">
            Categories could not be loaded. You can still describe your issue below.
          </p>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2" aria-label="Ticket category">
            {(categoriesQuery.data ?? []).map((cat) => (
              <Button
                key={cat.id}
                variant="secondary"
                size="sm"
                aria-pressed={categoryId === cat.id}
                onPress={() => setCategoryId((prev) => (prev === cat.id ? null : cat.id))}
                className={cn(categoryId === cat.id && 'border-accent bg-accent-soft/30')}
              >
                {cat.name}
              </Button>
            ))}
          </div>
        )}
      </div>

      {categoryId && questions.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium leading-5 text-foreground">Common questions</p>
          <div className="space-y-2" aria-label="Suggested questions">
            {questions.map((question) => (
              <Button
                key={question.id}
                variant="secondary"
                size="sm"
                onPress={() => applyQuestion(question)}
                className="h-auto w-full justify-start whitespace-normal p-3 text-left"
              >
                {question.question}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <FormField
        label="Subject"
        value={subject}
        onChange={setSubject}
        placeholder="Brief description of your issue"
        maxLength={SUPPORT_LIMITS.subjectMax}
        required
      />
      {subject.length > 0 && !subjectValid ? (
        <p role="alert" className="-mt-2 text-xs leading-4 text-danger">
          Subject must be {SUPPORT_LIMITS.subjectMin}–{SUPPORT_LIMITS.subjectMax} characters.
        </p>
      ) : null}
      <TextareaField
        label="Description"
        value={description}
        onChange={setDescription}
        placeholder="Please provide details about your issue"
        rows={5}
        required
      />
      {description.length > 0 && !descriptionValid ? (
        <p role="alert" className="-mt-2 text-xs leading-4 text-danger">
          Description must be {SUPPORT_LIMITS.descriptionMin}–{SUPPORT_LIMITS.descriptionMax} characters.
        </p>
      ) : null}

      <div>
        <p className="text-sm font-medium leading-5 text-foreground">Attachments (optional)</p>
        <p className="mt-0.5 text-xs leading-4 text-muted">
          Up to {SUPPORT_LIMITS.attachmentMaxCount} files, {(maxBytes / 1024 / 1024).toFixed(0)} MB each.
        </p>
        {files.length > 0 ? (
          <ul className="mt-2 space-y-1.5" aria-label="Staged attachments">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${file.size}-${index}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium">{file.name}</span>
                  <span className="block text-[11px] tabular-nums text-muted">{formatBytes(file.size)}</span>
                </span>
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${file.name}`}
                  onPress={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                  className="min-h-10 min-w-10 shrink-0"
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          className="mt-2 min-h-11"
          onPress={() => fileInputRef.current?.click()}
          isDisabled={files.length >= SUPPORT_LIMITS.attachmentMaxCount}
        >
          <Paperclip className="size-4" aria-hidden="true" />
          {files.length === 0 ? 'Add files' : 'Add more'}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={allowedTypes.join(',')}
          className="sr-only"
          aria-label="Choose attachment files"
          onChange={(event) => pickFiles(event.target.files)}
        />
        {fileError ? (
          <p role="alert" className="mt-1.5 text-xs font-medium leading-4 text-danger">
            {fileError}
          </p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" fullWidth onPress={openHome}>
          Cancel
        </Button>
        <Button
          variant="primary"
          fullWidth
          isDisabled={!canSubmit}
          isPending={createMutation.isPending}
          onPress={() => createMutation.mutate()}
        >
          Submit
        </Button>
      </div>
    </div>
  )
}
