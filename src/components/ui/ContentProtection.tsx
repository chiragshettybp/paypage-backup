import { useEffect } from 'react'

/**
 * ContentProtection — one global interaction layer for casual content
 * protection. Mounted once at the app root; listeners live on `document`
 * so route changes, portals (modals/drawers) and dynamically rendered
 * content are covered with no per-component handlers and no leaks.
 *
 * Blocks (outside editable fields only):
 * - context menu: desktop right-click, mobile long-press, image/text menus
 * - image drag-out via dragstart on <img>
 * - Ctrl/Cmd+C, X, U, S (copy / cut / view-source / save shortcuts)
 * - copy/cut events (menu-driven or programmatic copy on protected surfaces)
 * - text selection is additionally disabled via CSS (body user-select:none,
 *   re-enabled for editable fields)
 *
 * Never blocks:
 * - inputs, textareas, selects, contenteditable (type/edit/paste + their
 *   native menus keep working)
 * - keyboard navigation, focus, form submission
 * - DevTools/debug shortcuts (F12, Ctrl+Shift+I/J/...)
 *
 * This deters casual copying only. Screenshots, DevTools, OS-level capture
 * and other extraction methods cannot be technically prevented.
 */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'))
}

export function ContentProtection() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      if (isEditableTarget(event.target)) return
      event.preventDefault()
    }

    const onDragStart = (event: DragEvent) => {
      if (event.target instanceof HTMLImageElement) event.preventDefault()
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (isEditableTarget(event.target)) return
      const key = event.key.toLowerCase()
      if (key === 'c' || key === 'x' || key === 'u' || key === 's') {
        event.preventDefault()
      }
    }

    const onCopyCut = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target)) return
      event.preventDefault()
    }

    document.addEventListener('contextmenu', onContextMenu)
    document.addEventListener('dragstart', onDragStart)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('copy', onCopyCut)
    document.addEventListener('cut', onCopyCut)
    return () => {
      document.removeEventListener('contextmenu', onContextMenu)
      document.removeEventListener('dragstart', onDragStart)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('copy', onCopyCut)
      document.removeEventListener('cut', onCopyCut)
    }
  }, [])

  return null
}
