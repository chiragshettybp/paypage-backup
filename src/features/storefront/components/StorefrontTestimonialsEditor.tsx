import { useState } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { Button, Checkbox } from '@heroui/react'
import { ChevronDown, ChevronUp, GripVertical, Pin, Plus, Save, Star, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { FormField } from '../../../components/ui/FormField'
import { TextareaField } from '../../../components/ui/TextareaField'
import {
  createTestimonial,
  deleteTestimonial,
  fetchMyTestimonials,
  reorderTestimonials,
  updateTestimonial,
} from '../../../lib/api'
import type { Testimonial } from '../../../lib/types'

const ROWS_KEY = (creatorId: string) => ['my-testimonials', creatorId] as const

function requireCreatorId(creatorId: string | null): string {
  if (!creatorId) throw new Error('You need to be signed in to manage testimonials.')
  return creatorId
}

export function useMyTestimonials(
  creatorId: string | null,
): UseQueryResult<Testimonial[], Error> {
  return useQuery<Testimonial[]>({
    queryKey: ROWS_KEY(creatorId ?? ''),
    queryFn: () => fetchMyTestimonials(requireCreatorId(creatorId)),
    enabled: Boolean(creatorId),
  })
}

export interface TestimonialsEditorProps {
  creatorId: string | null
}

/** Owner pane that manages the testimonials carousel rows (mirror of the product CRUD editor). */
export function TestimonialsEditor({ creatorId }: TestimonialsEditorProps) {
  const { data, isLoading, isError } = useMyTestimonials(creatorId)
  const client = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Testimonial | null>(null)

  const invalidate = () => {
    client.invalidateQueries({ queryKey: ROWS_KEY(creatorId ?? '') })
    client.invalidateQueries({ queryKey: ['storefront'] })
    client.invalidateQueries({ queryKey: ['storefront-stats'] })
  }

  const reorder = useMutation({
    mutationKey: ['reorder-testimonials'],
    mutationFn: async ({ id, dir }: { id: string; dir: -1 | 1 }) => {
      const id2 = requireCreatorId(creatorId)
      const ids = (data ?? []).map((t) => t.id)
      const from = ids.indexOf(id)
      const to = from + dir
      if (from < 0 || to < 0 || to >= ids.length) return
      const next = [...ids]
      ;[next[from], next[to]] = [next[to], next[from]]
      await reorderTestimonials(id2, next)
    },
    onSuccess: invalidate,
  })

  const pin = useMutation({
    mutationKey: ['pin-testimonial'],
    mutationFn: async (row: Testimonial) =>
      updateTestimonial(row.id, { is_pinned: !row.is_pinned }),
    onSuccess: invalidate,
  })

  const publish = useMutation({
    mutationKey: ['publish-testimonial'],
    mutationFn: async (row: Testimonial) =>
      updateTestimonial(row.id, { is_published: !row.is_published }),
    onSuccess: invalidate,
  })

  const create = useMutation({
    mutationKey: ['create-testimonial'],
    mutationFn: async (values: {
      customer_name: string
      content: string
      rating: number | null
      is_pinned: boolean
    }) => {
      const id2 = requireCreatorId(creatorId)
      return createTestimonial(id2, values)
    },
    onSuccess: () => {
      invalidate()
      setShowAdd(false)
    },
  })

  const remove = useMutation({
    mutationKey: ['delete-testimonial'],
    mutationFn: (id: string) => deleteTestimonial(id),
    onSuccess: invalidate,
  })

  if (isLoading) {
    return <p className="text-sm text-muted">Loading testimonials…</p>
  }
  if (isError) {
    return <p className="text-sm text-muted">Testimonials couldn’t be loaded. Please refresh.</p>
  }
  const items = data ?? []

  return (
    <section className="space-y-4" aria-labelledby="testimonials-editor-title">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="testimonials-editor-title" className="text-base font-semibold leading-6 tracking-tight text-foreground">
            Testimonials
          </h2>
          <p className="text-xs leading-4 text-muted">
            Pinned stories show first, then the rest follow the carousel order.
          </p>
        </div>
        <Button size="md" className="min-h-11 shrink-0" onPress={() => setShowAdd((v) => !v)}>
          <Plus className="size-4" aria-hidden="true" />
          Add testimonial
        </Button>
      </div>

      {showAdd ? (
        <AddTestimonialForm onSubmit={(v) => create.mutate(v)} creating={create.isPending} />
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface shadow-sm p-5 text-sm text-muted">
          No testimonials yet. Add the first customer story to show it on your live page.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((row, index) => (
            <li
              key={row.id}
              className="flex items-start gap-3 rounded-xl border border-border bg-surface shadow-sm p-4"
            >
              <div className="flex flex-col items-center gap-0.5 pt-0.5">
                <button
                  type="button"
                  aria-label="Move up"
                  onClick={() => reorder.mutate({ id: row.id, dir: -1 })}
                  disabled={index === 0 || reorder.isPending}
                  className="rounded p-1 text-muted transition hover:bg-muted/40 disabled:opacity-40"
                >
                  <ChevronUp className="size-4" />
                </button>
                <GripVertical className="size-4 text-muted" aria-hidden="true" />
                <button
                  type="button"
                  aria-label="Move down"
                  onClick={() => reorder.mutate({ id: row.id, dir: 1 })}
                  disabled={index === items.length - 1 || reorder.isPending}
                  className="rounded p-1 text-muted transition hover:bg-muted/40 disabled:opacity-40"
                >
                  <ChevronDown className="size-4" />
                </button>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {row.customer_name}
                  </span>
                  {row.rating ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-500">
                      <Star className="size-3.5 fill-amber-400 text-amber-400" /> {row.rating}
                    </span>
                  ) : null}
                  {row.is_pinned ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-primary">
                      Pinned
                    </span>
                  ) : null}
                  {!row.is_published ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      Draft
                    </span>
                  ) : null}
                </div>
                <p className="line-clamp-2 text-sm text-muted">{row.content}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={row.is_published ? 'Hide testimonial' : 'Show testimonial'}
                  title={row.is_published ? 'Hide testimonial' : 'Show testimonial'}
                  onClick={() => publish.mutate(row)}
                  className={cn(
                    'inline-flex min-h-8 items-center rounded-md px-2 py-1 text-xs font-semibold leading-4 transition hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    row.is_published ? 'text-green-700' : 'text-muted',
                  )}
                >
                  {row.is_published ? 'Live' : 'Draft'}
                </button>
                <button
                  type="button"
                  aria-label={row.is_pinned ? 'Unpin' : 'Pin to top'}
                  title={row.is_pinned ? 'Unpin' : 'Pin to top'}
                  onClick={() => pin.mutate(row)}
                  className={cn(
                    'inline-flex size-10 items-center justify-center rounded-md transition hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    row.is_pinned ? 'text-primary' : 'text-muted',
                  )}
                >
                  <Pin className="size-4" />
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
        title="Delete this testimonial?"
        description={
          pendingDelete
            ? `The testimonial from "${pendingDelete.customer_name}" will be removed from your storefront. This cannot be undone.`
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

interface AddTestimonialFormProps {
  onSubmit: (values: {
    customer_name: string
    content: string
    rating: number | null
    is_pinned: boolean
  }) => void
  creating: boolean
}

export function AddTestimonialForm({ onSubmit, creating }: AddTestimonialFormProps) {
  const [customerName, setCustomerName] = useState('')
  const [content, setContent] = useState('')
  const [rating, setRating] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const canSave = customerName.trim().length > 0 && content.trim().length > 0

  return (
    <form
      className="space-y-3 rounded-xl border border-border bg-surface shadow-sm p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSave) return
        onSubmit({
          customer_name: customerName.trim(),
          content: content.trim(),
          rating: rating ? Math.min(Math.max(Number(rating), 0), 5) : null,
          is_pinned: isPinned,
        })
      }}
    >
      <FormField
        label="Customer name"
        placeholder="e.g. Priya S."
        value={customerName}
        onChange={setCustomerName}
        required
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          label="Rating (0–5)"
          placeholder="Optional"
          inputMode="numeric"
          value={rating}
          onChange={setRating}
        />
        <div className="flex items-center pt-6">
          <Checkbox isSelected={isPinned} onChange={setIsPinned}>
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <span className="text-sm">Pin to top</span>
            </Checkbox.Content>
          </Checkbox>
        </div>
      </div>
      <TextareaField
        label="The story"
        placeholder="“We got our first sale within a week — thanks for making it so easy.”"
        value={content}
        onChange={setContent}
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
          Save testimonial
        </Button>
      </div>
    </form>
  )
}
