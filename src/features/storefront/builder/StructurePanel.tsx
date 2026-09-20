import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, GripVertical, Plus } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { StorefrontComponent, StorefrontComponentType } from '../../../lib/types'
import { ADD_SECTION_CATEGORIES, SECTION_META, type ComponentKind } from '../lib/sections'

interface StructurePanelProps {
  components: StorefrontComponent[]
  selectedKind: ComponentKind | null
  onSelect: (kind: ComponentKind) => void
  onToggle: (kind: ComponentKind) => void
  onMoveTo: (kind: ComponentKind, toIndex: number) => void
  onMoveStep: (kind: ComponentKind, dir: -1 | 1) => void
  onAdd: (kind: StorefrontComponentType) => void
  announce: (message: string) => void
}

const DRAG_THRESHOLD_PX = 6
const EDGE_SCROLL_PX = 56
const EDGE_SCROLL_SPEED = 10

/**
 * Page-structure navigator: the left pane of the visual builder.
 * Rows reorder through pointer drag (mouse, touch, pen) with an insertion
 * indicator and edge auto-scroll, or through Alt+Arrow keys when a row has
 * keyboard focus. Every reorder is announced to screen readers.
 */
export function StructurePanel({
  components,
  selectedKind,
  onSelect,
  onToggle,
  onMoveTo,
  onMoveStep,
  onAdd,
  announce,
}: StructurePanelProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const rowRefs = useRef(new Map<ComponentKind, HTMLLIElement>())
  const [dragKind, setDragKind] = useState<ComponentKind | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const drag = useRef<{
    kind: ComponentKind
    pointerId: number
    startY: number
    active: boolean
    pointerY: number
    moved: boolean
  } | null>(null)
  const rafRef = useRef(0)
  const suppressClickRef = useRef(false)

  const hasKind = useCallback((kind: string) => components.some((c) => c.kind === kind), [components])
  const addableCount = ADD_SECTION_CATEGORIES.flatMap((c) => c.kinds).filter((kind) => !hasKind(kind)).length

  const stopAutoScroll = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
  }, [])

  const cancelDrag = useCallback(() => {
    drag.current = null
    stopAutoScroll()
    setDragKind(null)
    setOverIndex(null)
  }, [stopAutoScroll])

  /** Insertion position among rows *excluding* the dragged row. */
  const indexFromPointer = useCallback(
    (pointerY: number, exclude: ComponentKind): number => {
      const entries = components.filter((c) => c.kind !== exclude)
      for (let i = 0; i < entries.length; i += 1) {
        const el = rowRefs.current.get(entries[i].kind)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        if (pointerY < rect.top + rect.height / 2) return i
      }
      return entries.length
    },
    [components],
  )

  function autoScrollTick() {
    const state = drag.current
    const list = listRef.current
    if (!state?.active || !list) return
    const rect = list.getBoundingClientRect()
    if (state.pointerY < rect.top + EDGE_SCROLL_PX) {
      list.scrollTop -= EDGE_SCROLL_SPEED
    } else if (state.pointerY > rect.bottom - EDGE_SCROLL_PX) {
      list.scrollTop += EDGE_SCROLL_SPEED
    }
    setOverIndex(indexFromPointer(state.pointerY, state.kind))
    rafRef.current = requestAnimationFrame(autoScrollTick)
  }

  useEffect(() => stopAutoScroll, [stopAutoScroll])

  function handleHandlePointerDown(event: React.PointerEvent, kind: ComponentKind) {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    drag.current = {
      kind,
      pointerId: event.pointerId,
      startY: event.clientY,
      pointerY: event.clientY,
      active: false,
      moved: false,
    }
    ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
  }

  function handleHandlePointerMove(event: React.PointerEvent, kind: ComponentKind) {
    const state = drag.current
    if (!state || state.kind !== kind || state.pointerId !== event.pointerId) return
    state.pointerY = event.clientY
    if (!state.active && Math.abs(event.clientY - state.startY) > DRAG_THRESHOLD_PX) {
      state.active = true
      state.moved = true
      setDragKind(kind)
      rafRef.current = requestAnimationFrame(autoScrollTick)
    }
    if (state.active) {
      setOverIndex(indexFromPointer(event.clientY, kind))
    }
  }

  function handleHandlePointerUp(event: React.PointerEvent, kind: ComponentKind) {
    const state = drag.current
    if (!state || state.kind !== kind) return
    if (state.active) {
      // `to` is already the final index: entries exclude the dragged row,
      // and the parent removes-then-inserts, so no off-by-one adjustment.
      const to = indexFromPointer(event.clientY, kind)
      const from = components.findIndex((c) => c.kind === kind)
      if (to !== from) {
        onMoveTo(kind, to)
        announce(`${SECTION_META[kind].label} moved to position ${to + 1} of ${components.length}.`)
      }
      // A drag ends in a click on some platforms — swallow it so the row
      // isn't (re)selected as a side effect of reordering.
      suppressClickRef.current = true
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }
    cancelDrag()
  }

  function handleRowKeyDown(event: React.KeyboardEvent, kind: ComponentKind) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    const dir = event.key === 'ArrowUp' ? -1 : 1
    const from = components.findIndex((c) => c.kind === kind)
    const to = from + dir
    if (to < 0 || to >= components.length) {
      announce(`${SECTION_META[kind].label} is already at the ${dir === -1 ? 'top' : 'bottom'}.`)
      return
    }
    onMoveStep(kind, dir as -1 | 1)
    announce(`${SECTION_META[kind].label} moved to position ${to + 1} of ${components.length}.`)
    // The row changes DOM position — return focus to it so keyboard users
    // can continue reordering without re-finding the row.
    window.requestAnimationFrame(() => {
      rowRefs.current.get(kind)?.querySelector<HTMLButtonElement>('[data-row-select]')?.focus()
    })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-4 pb-2 pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Sections</h2>
          <span className="text-xs tabular-nums leading-4 text-muted" aria-label={`${components.length} sections`}>
            {components.length}
          </span>
        </div>
        <p className="mt-0.5 text-xs leading-4 text-muted">Drag to reorder. Select to edit.</p>
      </div>

      <ul
        ref={listRef}
        role="list"
        aria-label="Storefront sections in page order"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-1"
      >
        {components.map((component, index) => {
          const meta = SECTION_META[component.kind]
          const Icon = meta.icon
          const selected = selectedKind === component.kind
          const dragging = dragKind === component.kind
          const showLineAbove = dragKind !== null && overIndex === index && !dragging
          return (
            <li
              key={component.kind}
              ref={(el) => {
                if (el) rowRefs.current.set(component.kind, el)
                else rowRefs.current.delete(component.kind)
              }}
              className="relative"
            >
              {showLineAbove ? <span className="editor-insertion-line" style={{ top: -4 }} aria-hidden="true" /> : null}
              {dragKind !== null && overIndex === components.length && index === components.length - 1 && !dragging ? (
                <span className="editor-insertion-line" style={{ bottom: -4 }} aria-hidden="true" />
              ) : null}
              <div
                className={cn(
                  'flex min-h-11 items-center gap-0.5 rounded-xl border bg-surface transition-colors',
                  selected ? 'border-focus bg-accent-soft/30' : 'border-transparent hover:border-border hover:bg-surface-secondary/60',
                  dragging && 'editor-row-dragging editor-row-ghost border-focus',
                )}
              >
                <span
                  aria-hidden="true"
                  title={`Drag to reorder ${meta.label} (or focus the name and press Alt + arrow keys)`}
                  onPointerDown={(event) => handleHandlePointerDown(event, component.kind)}
                  onPointerMove={(event) => handleHandlePointerMove(event, component.kind)}
                  onPointerUp={(event) => handleHandlePointerUp(event, component.kind)}
                  onPointerCancel={cancelDrag}
                  className="inline-flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted transition-colors hover:text-foreground active:cursor-grabbing"
                >
                  <GripVertical className="size-4" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  title={component.visible === false ? `Show ${meta.label}` : `Hide ${meta.label}`}
                  aria-label={`${component.visible === false ? 'Show' : 'Hide'} ${meta.label}`}
                  aria-pressed={component.visible !== false}
                  onClick={() => onToggle(component.kind)}
                  className={cn(
                    'inline-flex size-10 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    component.visible === false ? 'text-muted hover:text-foreground' : 'text-foreground hover:bg-surface-secondary',
                  )}
                >
                  {component.visible === false ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  data-row-select
                  onClick={() => {
                    if (suppressClickRef.current) return
                    onSelect(component.kind)
                  }}
                  onKeyDown={(event) => handleRowKeyDown(event, component.kind)}
                  aria-current={selected ? 'true' : undefined}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Icon className={cn('size-4 shrink-0', selected ? 'text-foreground' : 'text-muted')} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium leading-5 text-foreground">
                    {meta.label}
                  </span>
                  {component.visible === false ? (
                    <span className="inline-flex min-h-6 shrink-0 items-center rounded-full bg-surface-secondary px-2 text-xs font-semibold uppercase leading-4 tracking-wide text-muted">
                      Hidden
                    </span>
                  ) : null}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="relative shrink-0 border-t border-separator p-3">
        <button
          type="button"
          aria-expanded={pickerOpen}
          aria-controls="add-section-picker"
          onClick={() => setPickerOpen((open) => !open)}
          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 text-sm font-semibold leading-5 text-foreground transition hover:border-muted hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add section
          {addableCount > 0 ? (
            <span className="text-xs font-medium text-muted">{addableCount} available</span>
          ) : null}
        </button>

        {pickerOpen ? (
          <>
            <div className="fixed inset-0 z-10" aria-hidden="true" onClick={() => setPickerOpen(false)} />
            <div
              id="add-section-picker"
              role="dialog"
              aria-label="Add a section"
              className="absolute inset-x-3 bottom-full z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-lg"
              onKeyDown={(event) => {
                if (event.key === 'Escape') setPickerOpen(false)
              }}
            >
              {ADD_SECTION_CATEGORIES.map((category) => {
                const options = category.kinds.filter((kind) => !hasKind(kind))
                if (options.length === 0) return null
                return (
                  <div key={category.title} className="py-1">
                    <p className="px-2 pb-1 text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
                      {category.title}
                    </p>
                    {options.map((kind) => {
                      const meta = SECTION_META[kind]
                      const Icon = meta.icon
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            onAdd(kind)
                            setPickerOpen(false)
                            onSelect(kind)
                            announce(`${meta.label} added to your storefront.`)
                          }}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium leading-5 text-foreground">
                              {meta.label}
                            </span>
                            <span className="block truncate text-xs leading-4 text-muted">{meta.description}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              })}
              {addableCount === 0 ? (
                <p className="px-2 py-3 text-center text-xs leading-4 text-muted">All sections are already on your page.</p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  )
}
