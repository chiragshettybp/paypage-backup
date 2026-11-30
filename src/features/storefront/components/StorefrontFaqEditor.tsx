import { useState } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Button } from '@heroui/react'
import { ChevronDown, ChevronUp, GripVertical, Plus, Save, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import { createFaqItem, deleteFaqItem, fetchMyFaqItems, reorderFaqItems, updateFaqItem } from '../../../lib/api'
import type { FaqItem } from '../../../lib/types'

const ROWS_KEY = (creatorId: string) => ['my-faq', creatorId] as const

function requireCreatorId(creatorId: string | null): string {
  if (!creatorId) throw new Error('You need to be signed in to manage FAQs.')
  return creatorId
}

export interface FaqEditorProps {
  creatorId: string | null
}

export function useMyFaqItems(creatorId: string | null): UseQueryResult<FaqItem[], Error> {
  return useQuery<FaqItem[]>({
    queryKey: ROWS_KEY(creatorId ?? ''),
    queryFn: () => fetchMyFaqItems(requireCreatorId(creatorId)),
    enabled: Boolean(creatorId),
  })
}

/** Owner pane that manages published FAQ rows shown on the storefront. */
export function FaqEditor({ creatorId }: FaqEditorProps) {
  const { data, isLoading, isError } = useMyFaqItems(creatorId)
  const client = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<FaqItem | null>(null)

  const invalidate = () => {
    client.invalidateQueries({ queryKey: ROWS_KEY(creatorId ?? '') })
    client.invalidateQueries({ queryKey: ['storefront'] })
    client.invalidateQueries({ queryKey: ['public-faq'] })
  }

  const reorder = useMutation({
    mutationKey: ['reorder-faq'],
    mutationFn: async ({ id, dir }: { id: string; dir: -1 | 1 }) => {
      const id2 = requireCreatorId(creatorId)
      const ids = (data ?? []).map((t) => t.id)
      const from = ids.indexOf(id)
      const to = from + dir
      if (from < 0 || to < 0 || to >= ids.length) return
      const next = [...ids]
      ;[next[from], next[to]] = [next[to], next[from]]
      await reorderFaqItems(id2, next)
    },
    onSuccess: invalidate,
  })

  const publish = useMutation({
    mutationKey: ['publish-faq'],
    mutationFn: async (row: FaqItem) => updateFaqItem(row.id, { is_published: !row.is_published }),
    onSuccess: invalidate,
  })

  const create = useMutation({
    mutationKey: ['create-faq'],
    mutationFn: async (values: { question: string; answer: string }) => {
      const id2 = requireCreatorId(creatorId)
      return createFaqItem(id2, { ...values, is_published: true })
    },
    onSuccess: () => {
      invalidate()
      setShowAdd(false)
    },
  })

  const remove = useMutation({
    mutationKey: ['delete-faq'],
    mutationFn: (id: string) => deleteFaqItem(id),
    onSuccess: invalidate,
  })

  if (isLoading) return <p className="text-sm text-muted">Loading FAQ…</p>
  if (isError) return <p className="text-sm text-muted">FAQ couldn't be loaded. Please refresh.</p>
  const items = data ?? []

  return (
    <section className="space-y-4" aria-labelledby="faq-editor-title">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="faq-editor-title" className="text-base font-semibold leading-6 tracking-tight text-foreground">
            FAQ
          </h2>
          <p className="text-xs leading-4 text-muted">
            Frequently asked questions shown on your live page. Toggle to hide without deleting.
          </p>
        </div>
        <Button size="md" className="min-h-11 shrink-0" onPress={() => setShowAdd((v) => !v)}>
          <Plus className="size-4" aria-hidden="true" />
          Add question
        </Button>
      </div>

      {showAdd ? <AddFaqForm onSubmit={(v) => create.mutate(v)} creating={create.isPending} /> : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface shadow-sm p-5 text-sm text-muted">
          No questions yet. Add the first one and it will appear on your storefront when the FAQ
          section is enabled.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((row, index) => (
            <li key={row.id} className="flex items-start gap-3 rounded-xl border border-border bg-surface shadow-sm p-4">
              <div className="flex flex-col items-center gap-0.5 pt-0.5">
                <button
                  type="button"
                  aria-label="Move up"
                  onClick={() => reorder.mutate({ id: row.id, dir: -1 })}
                  disabled={index === 0 || reorder.isPending}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted transition hover:bg-muted/40 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <ChevronUp className="size-4" />
                </button>
                <GripVertical className="size-4 text-muted" aria-hidden="true" />
                <button
                  type="button"
                  aria-label="Move down"
                  onClick={() => reorder.mutate({ id: row.id, dir: 1 })}
                  disabled={index === items.length - 1 || reorder.isPending}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted transition hover:bg-muted/40 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <ChevronDown className="size-4" />
                </button>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{row.question}</span>
                  {!row.is_published ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      Hidden
                    </span>
                  ) : null}
                </div>
                <p className="line-clamp-2 text-sm text-muted">{row.answer}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={row.is_published ? 'Hide question' : 'Show question'}
                  title={row.is_published ? 'Hide question' : 'Show question'}
                  onClick={() => publish.mutate(row)}
                  className={cn(
                    'inline-flex min-h-6 items-center rounded-full border px-2 py-0.5 text-xs font-semibold leading-4 transition hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    row.is_published ? 'border-green-600/30 text-green-700' : 'border-border text-muted',
                  )}
                >
                  {row.is_published ? 'Visible' : 'Hidden'}
                </button>
                <button
                  type="button"
                  aria-label="Delete"
                  title="Delete"
                  onClick={() => setPendingDelete(row)}
                  className="inline-flex size-10 items-center justify-center rounded-md text-muted transition hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title="Delete this question?"
        description={
          pendingDelete
            ? `"${pendingDelete.question}" will be removed from your storefront. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete"
        tone="danger"
        isPending={remove.isPending}
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
      />
    </section>
  )
}

interface AddFaqFormProps {
  onSubmit: (values: { question: string; answer: string }) => void
  creating: boolean
}

export function AddFaqForm({ onSubmit, creating }: AddFaqFormProps) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const canSave = question.trim().length > 0 && answer.trim().length > 0

  return (
    <form
      className="space-y-3 rounded-xl border border-border bg-surface shadow-sm p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSave) return
        onSubmit({ question: question.trim(), answer: answer.trim() })
      }}
    >
      <FormField
        label="Question"
        placeholder="e.g. Do you offer refunds?"
        value={question}
        onChange={setQuestion}
        required
      />
      <TextareaField
        label="Answer"
        placeholder="Write a clear, concise answer."
        value={answer}
        onChange={setAnswer}
        rows={3}
        required
      />
      <div className="flex justify-end gap-2">
        <Button
          type="submit"
          size="md"
          className="min-h-11"
          isDisabled={!canSave || creating}
        >
          <Save className="size-4" aria-hidden="true" />
          Save question
        </Button>
      </div>
    </form>
  )
}