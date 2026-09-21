import { useCallback, useEffect, useRef, type KeyboardEvent } from 'react'
import { cn } from '../../lib/utils'

export interface SlidingTabsItem {
  key: string
  label: string
}

interface SlidingTabsProps {
  items: readonly SlidingTabsItem[]
  selectedKey: string
  onSelectionChange: (key: string) => void
  'aria-label': string
  className?: string
  size?: 'md' | 'lg'
  variant?: 'default' | 'storefront'
  scrollable?: boolean
  getTabId?: (key: string) => string
  getPanelId?: (key: string) => string
}

export function SlidingTabs({
  items,
  selectedKey,
  onSelectionChange,
  'aria-label': ariaLabel,
  className,
  size = 'md',
  variant = 'default',
  scrollable = false,
  getTabId,
  getPanelId,
}: SlidingTabsProps) {
  const barRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const firstRender = useRef(true)

  const updatePill = useCallback(
    (animate: boolean) => {
      const pill = pillRef.current
      const active = tabRefs.current.get(selectedKey)
      if (!pill || !active) return
      const left = active.offsetLeft
      const width = active.offsetWidth
      pill.style.transition = animate ? '' : 'none'
      pill.style.transform = `translate3d(${left}px, 0, 0)`
      pill.style.width = `${width}px`
      if (!animate) {
        window.requestAnimationFrame(() => {
          if (pillRef.current) pillRef.current.style.transition = ''
        })
      }
    },
    [selectedKey],
  )

  useEffect(() => {
    updatePill(!firstRender.current)
    firstRender.current = false
  }, [selectedKey, updatePill])

  useEffect(() => {
    const snapPill = () => updatePill(false)
    window.addEventListener('resize', snapPill)
    let observer: ResizeObserver | undefined
    const bar = barRef.current
    if (bar && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updatePill(false))
      observer.observe(bar)
    }
    return () => {
      window.removeEventListener('resize', snapPill)
      observer?.disconnect()
    }
  }, [updatePill])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const currentIndex = items.findIndex((item) => item.key === selectedKey)
    let next: number
    switch (event.key) {
      case 'ArrowRight':
        next = currentIndex + 1
        break
      case 'ArrowLeft':
        next = currentIndex - 1
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      default:
        return
    }
    if (next < 0 || next >= items.length) return
    event.preventDefault()
    const key = items[next].key
    onSelectionChange(key)
    tabRefs.current.get(key)?.focus()
  }

  return (
    <div
      ref={(el) => {
        barRef.current = el
      }}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn(
        't-tabs',
        size === 'lg' && 't-tabs-lg',
        variant === 'storefront' && 't-tabs-storefront',
        scrollable && 't-tabs-scroll',
        className,
      )}
    >
      <span ref={pillRef} aria-hidden="true" className="t-tabs-pill" />
      {items.map((item) => {
        const selected = item.key === selectedKey
        return (
          <button
            key={item.key}
            ref={(el) => {
              if (el) tabRefs.current.set(item.key, el)
              else tabRefs.current.delete(item.key)
            }}
            type="button"
            role="tab"
            id={getTabId?.(item.key)}
            aria-selected={selected}
            aria-controls={getPanelId?.(item.key)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelectionChange(item.key)}
            className="t-tab"
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}