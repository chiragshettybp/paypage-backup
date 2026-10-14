import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Drawer, useMediaQuery } from '@heroui/react'
import { ArrowLeft, ChevronDown, ChevronUp, X } from 'lucide-react'
import { useSupport } from '../../hooks/useSupport'
import { SupportHome } from './SupportHome'
import { TicketList } from './TicketList'
import { TicketCreate } from './TicketCreate'
import { TicketChat } from './TicketChat'
import { cn } from '../../lib/utils'

type SheetState = 'collapsed' | 'expanded'

const DRAG_ACTIVATE_PX = 8
const EXPAND_FRACTION = 0.2
const EXPAND_VELOCITY = -0.5
const COLLAPSE_FRACTION = 0.12
const COLLAPSE_VELOCITY = 0.3
const DISMISS_FRACTION = 0.35
const DISMISS_VELOCITY = 0.6
const TOP_OVERSHOOT_PX = 48

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    Boolean(target.closest('button, a, input, textarea, select, [role="button"], [data-no-drag]'))
  )
}

/**
 * Mobile bottom-sheet gestures. The dialog is always full-viewport-height on
 * mobile and rests translated down 35dvh (collapsed, ~65dvh visible).
 *
 * Ownership split with HeroUI's built-in dismiss drag (which also listens on
 * the dialog): header/handle pointerdowns that are not on interactive
 * controls are stopPropagation'd here, so HeroUI's handler never engages for
 * them and the two transforms can never fight. Body drags are excluded by
 * HeroUI's own body check, preserving list/chat scrolling.
 */
export function SupportPanel() {
  const { isOpen, close, view, selectedTicketId, openHome } = useSupport()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const [sheet, setSheet] = useState<SheetState>('collapsed')
  const sheetRef = useRef<SheetState>('collapsed')
  // The dialog node is resolved from drag events (Drawer.Dialog takes no
  // ref prop); it is only needed while a drag is in flight.
  const dialogRef = useRef<HTMLElement | null>(null)
  const drag = useRef<{
    pointerId: number
    startY: number
    lastY: number
    lastT: number
    velocity: number
    active: boolean
    dy: number
    el: HTMLElement
  } | null>(null)

  const setSheetState = useCallback((next: SheetState) => {
    sheetRef.current = next
    setSheet(next)
  }, [])

  // Fresh open always starts collapsed.
  useEffect(() => {
    if (isOpen) setSheetState('collapsed')
  }, [isOpen, setSheetState])

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        close()
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [isOpen, close])

  // Lock background scrolling while the sheet is open. HeroUI's drawer
  // backdrop does not do this on its own, so the page behind would scroll
  // with touch gestures. Restores the previous value on close.
  useEffect(() => {
    if (!isOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [isOpen])

  const collapsedOffset = useCallback(() => {
    const el = dialogRef.current
    if (!el) return 0
    // Distance the collapsed sheet sits below fullscreen == 35% of viewport.
    return Math.round(window.innerHeight * 0.35)
  }, [])

  const onDragPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!isMobile || !isOpen) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (isInteractiveTarget(e.target)) return
      // Own this gesture: keep HeroUI's dialog-level drag from engaging.
      e.stopPropagation()
      e.preventDefault()
      const el = e.currentTarget
      const dialog = el.closest('[data-slot="drawer-dialog"]')
      if (!(dialog instanceof HTMLElement)) return
      dialogRef.current = dialog
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        return
      }
      const y = e.clientY
      drag.current = {
        pointerId: e.pointerId,
        startY: y,
        lastY: y,
        lastT: Date.now(),
        velocity: 0,
        active: false,
        dy: 0,
        el,
      }
    },
    [isMobile, isOpen],
  )

  const onDragPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d || e.pointerId !== d.pointerId) return
      const dialog = dialogRef.current
      if (!dialog) return
      const y = e.clientY
      const rawDy = y - d.startY
      if (!d.active) {
        if (Math.abs(rawDy) < DRAG_ACTIVATE_PX) return
        d.active = true
      }
      const now = Date.now()
      const dt = now - d.lastT
      if (dt > 0) {
        d.velocity = (y - d.lastY) / dt
        d.lastT = now
        d.lastY = y
      }
      const collapsed = collapsedOffset()
      let dy: number
      if (sheetRef.current === 'collapsed') {
        // Up expands toward fullscreen; down is resisted (dismiss decides).
        dy = rawDy < 0 ? Math.max(rawDy, -collapsed) : Math.min(rawDy, collapsed * 0.5)
        dialog.classList.add('support-sheet--dragging')
        dialog.style.transform = `translateY(${Math.round(collapsed + dy)}px)`
      } else {
        // Expanded: only downward travel; slight top overshoot resistance.
        dy = rawDy < 0 ? Math.max(rawDy * 0.2, -TOP_OVERSHOOT_PX) : rawDy
        dialog.classList.add('support-sheet--dragging')
        dialog.style.transform = `translateY(${Math.round(dy)}px)`
      }
      d.dy = dy
    },
    [collapsedOffset],
  )

  const onDragPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current
      drag.current = null
      if (!d) return
      try {
        d.el.releasePointerCapture(e.pointerId)
      } catch {
        // Capture may already be released on cancel.
      }
      if (!d.active) return
      const dialog = dialogRef.current
      const collapsed = collapsedOffset()
      const viewportH = window.innerHeight
      const dy = d.dy
      const velocity = d.velocity

      const snapTo = (next: SheetState | 'dismiss') => {
        if (!dialog) return
        if (next === 'dismiss') {
          // Keep the dragged offset so the exit animation compounds from it.
          close()
          return
        }
        dialog.style.transform = ''
        requestAnimationFrame(() => {
          dialog.classList.remove('support-sheet--dragging')
        })
        setSheetState(next)
      }

      if (sheetRef.current === 'collapsed') {
        if (dy < 0 && (-dy > collapsed * EXPAND_FRACTION || velocity < EXPAND_VELOCITY)) {
          snapTo('expanded')
        } else if (dy > 0 && (dy > collapsed * 0.3 || velocity > 0.5)) {
          snapTo('dismiss')
        } else {
          snapTo('collapsed')
        }
      } else {
        if (dy > viewportH * DISMISS_FRACTION || velocity > DISMISS_VELOCITY) {
          snapTo('dismiss')
        } else if (dy > viewportH * COLLAPSE_FRACTION || velocity > COLLAPSE_VELOCITY) {
          snapTo('collapsed')
        } else {
          snapTo('expanded')
        }
      }
    },
    [close, collapsedOffset, setSheetState],
  )

  const renderContent = () => {
    switch (view) {
      case 'list':
        return <TicketList />
      case 'create':
        return <TicketCreate />
      case 'chat':
        return <TicketChat ticketId={selectedTicketId} />
      case 'home':
      default:
        return <SupportHome />
    }
  }

  const getTitle = () => {
    if (view === 'list') return 'My Tickets'
    if (view === 'create') return 'New Ticket'
    if (view === 'chat') return 'Support Conversation'
    return 'Support'
  }

  return (
    <Drawer isOpen={isOpen} onOpenChange={(open) => { if (!open) close() }}>
      <Drawer.Backdrop>
        <Drawer.Content placement={isMobile ? 'bottom' : 'right'}>
          <Drawer.Dialog
            aria-label="Support"
            className={cn(
              'drawer__dialog--support',
              isMobile && 'support-sheet',
              isMobile && (sheet === 'expanded' ? 'support-sheet--expanded' : 'support-sheet--collapsed'),
            )}
          >
            {isMobile && (
              <Drawer.Handle
                onPointerDown={onDragPointerDown}
                onPointerMove={onDragPointerMove}
                onPointerUp={onDragPointerUp}
                onPointerCancel={onDragPointerUp}
              />
            )}
            <Drawer.Header
              onPointerDown={isMobile ? onDragPointerDown : undefined}
              onPointerMove={isMobile ? onDragPointerMove : undefined}
              onPointerUp={isMobile ? onDragPointerUp : undefined}
              onPointerCancel={isMobile ? onDragPointerUp : undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {view !== 'home' && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      className="min-h-10 min-w-10 shrink-0 text-muted hover:text-foreground"
                      aria-label="Back to support home"
                      onPress={openHome}
                    >
                      <ArrowLeft className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                  <Drawer.Heading className="truncate text-[15px] font-semibold leading-6">
                    {getTitle()}
                  </Drawer.Heading>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {isMobile && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      className="min-h-10 min-w-10 text-muted hover:text-foreground"
                      aria-label={sheet === 'expanded' ? 'Collapse support panel' : 'Expand support panel'}
                      aria-expanded={sheet === 'expanded'}
                      onPress={() => setSheetState(sheet === 'expanded' ? 'collapsed' : 'expanded')}
                    >
                      {sheet === 'expanded' ? (
                        <ChevronDown className="size-4" aria-hidden="true" />
                      ) : (
                        <ChevronUp className="size-4" aria-hidden="true" />
                      )}
                    </Button>
                  )}
                  <Drawer.CloseTrigger
                    aria-label="Close support panel"
                    className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Drawer.CloseTrigger>
                </div>
              </div>
            </Drawer.Header>
            <Drawer.Body>{renderContent()}</Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  )
}
