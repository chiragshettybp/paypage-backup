import { useId } from 'react'
import { cn } from '../../../../lib/utils'
import {
  CLIP_CHECKLIST_OUTCOME_META,
  CLIP_CHECKLIST_VALUE_META,
  clipChecklistOutcome,
  clipExpectedChecklistItems,
} from '../lib/checklistMeta'
import type { ClipChecklist, ClipChecklistItem, ClipChecklistValue } from '../../../../lib/types'

const VALUES: readonly ClipChecklistValue[] = ['yes', 'no', 'na']

interface ClipReviewChecklistProps {
  checklist: ClipChecklist
  platforms: readonly ('instagram' | 'youtube' | 'tiktok')[]
  onChange: (checklist: ClipChecklist) => void
  isDisabled?: boolean
}

/**
 * The Phase 5 review checklist: one tri-state row per expected check.
 *
 * Rows are the shared four plus one per platform the campaign accepts, because
 * that list is the server's validity contract (`clip_checklist_is_valid()`) - a
 * checklist missing a row, or carrying one the campaign does not accept, is
 * refused. Rendering exactly `clipExpectedChecklistItems()` means the reviewer
 * cannot build a payload the server will reject.
 *
 * The outcome shown at the bottom is the live local mirror from `checklistMeta`,
 * deliberately labelled as a preview: the authoritative outcome is derived and
 * stored by the server on the next write.
 */
export function ClipReviewChecklist({
  checklist,
  platforms,
  onChange,
  isDisabled = false,
}: ClipReviewChecklistProps) {
  const groupId = useId()
  const items = clipExpectedChecklistItems(platforms)
  const outcome = clipChecklistOutcome(checklist, platforms)
  const answered = items.filter((item) => checklist[item.id] != null).length

  function answer(item: { id: ClipChecklistItem }, value: ClipChecklistValue) {
    const next: ClipChecklist = { ...checklist }
    // Clicking the active answer clears it, so a misclick is undoable without a
    // separate control. Clearing sends no key at all rather than a null value,
    // which is what `clip_checklist_is_valid()` expects for "not answered".
    if (next[item.id] === value) delete next[item.id]
    else next[item.id] = value
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Review checklist</h3>
        <p className="text-xs leading-4 text-muted">
          {answered} of {items.length} answered
        </p>
      </div>

      <ul className="space-y-2">
        {items.map((item) => {
          const current = checklist[item.id] ?? null
          return (
            <li
              key={item.id}
              className="rounded-xl border border-border bg-surface px-3 py-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-5 text-foreground">{item.label}</p>
                  <p className="mt-0.5 text-xs leading-4 text-muted">{item.help}</p>
                </div>
                <div
                  role="radiogroup"
                  aria-label={item.label}
                  className="flex shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-secondary p-0.5"
                >
                  {VALUES.map((value) => {
                    const meta = CLIP_CHECKLIST_VALUE_META[value]
                    const active = current === value
                    const id = `${groupId}-${item.id}-${value}`
                    return (
                      <div key={value} className="relative">
                        <input
                          id={id}
                          type="radio"
                          name={`${groupId}-${item.id}`}
                          value={value}
                          checked={active}
                          disabled={isDisabled}
                          onChange={() => answer(item, value)}
                          className="peer sr-only"
                        />
                        <label
                          htmlFor={id}
                          title={active ? `Clear this answer (currently ${meta.label})` : `Answer ${meta.label}`}
                          className={cn(
                            'flex min-h-8 cursor-pointer select-none items-center rounded-md px-2.5 text-xs font-medium transition-colors',
                            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus',
                            isDisabled && 'cursor-not-allowed opacity-50',
                            active
                              ? value === 'yes'
                                ? 'bg-success/15 text-success'
                                : value === 'no'
                                  ? 'bg-danger/15 text-danger'
                                  : 'bg-surface text-muted'
                              : 'text-muted hover:bg-surface hover:text-foreground',
                          )}
                        >
                          {meta.label}
                        </label>
                      </div>
                    )
                  })}
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      <p className="text-xs leading-4 text-muted" role="status">
        Current answers read as{' '}
        <span className="font-medium text-foreground">
          {CLIP_CHECKLIST_OUTCOME_META[outcome].label}
        </span>
        . The final outcome is stored by the server when you save.
      </p>
    </div>
  )
}