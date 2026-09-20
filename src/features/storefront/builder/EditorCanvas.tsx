import { useEffect, useRef } from 'react'
import { cn } from '../../../lib/utils'
import type { PublicStorefront, StorefrontConfig } from '../../../lib/types'
import { CANVAS_DEVICES, SECTION_META, type CanvasDevice, type ComponentKind } from '../lib/sections'
import { StorefrontRenderer } from '../components/StorefrontRenderer'
import { StorefrontTheme } from '../components/StorefrontTheme'

interface EditorCanvasProps {
  data: PublicStorefront
  config: StorefrontConfig
  device: CanvasDevice
  selectedKind: ComponentKind | null
  onSelectKind: (kind: ComponentKind) => void
  /** Incremented {kind,n} request from the structure panel — canvas scrolls it into view. */
  focusSignal: { kind: ComponentKind; n: number } | null
}

/**
 * The visual canvas: neutral workspace, centered device frame, live
 * storefront rendered through the SAME renderer as the public page.
 * One intentional scroll container; the frame caps width per device so
 * nothing ever overflows horizontally.
 */
export function EditorCanvas({ data, config, device, selectedKind, onSelectKind, focusSignal }: EditorCanvasProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const frameWidth = CANVAS_DEVICES.find((d) => d.id === device)?.width ?? '390px'

  useEffect(() => {
    if (!focusSignal) return
    const container = scrollRef.current
    if (!container) return
    const anchor = SECTION_META[focusSignal.kind].anchor
    const target = container.querySelector(`[data-section="${anchor}"]`)
    if (!target) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }, [focusSignal])

  return (
    <div ref={scrollRef} className="editor-canvas-bg h-full min-h-0 flex-1 overflow-y-auto overscroll-contain" data-canvas-scroll>
      <div className="mx-auto w-full px-6 py-8" style={{ maxWidth: `calc(${frameWidth} + 3rem)` }}>
        <div
          className={cn(
            'mx-auto w-full overflow-hidden border border-border bg-surface shadow-xl',
            device === 'mobile' ? 'rounded-[2rem]' : 'rounded-2xl',
          )}
        >
          <div className="flex items-center justify-between border-b border-border bg-surface-secondary px-4 py-2">
            <span className="text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
              {device === 'mobile' ? 'Mobile' : device === 'tablet' ? 'Tablet' : 'Desktop'}
            </span>
            <span className="text-xs tabular-nums leading-4 text-muted">{frameWidth.replace('px', '')}px</span>
          </div>
          <StorefrontTheme accentColor={config.accentColor}>
            <StorefrontRenderer
              data={data}
              config={config}
              interactive={false}
              editor={{ selectedKind, onSelect: onSelectKind }}
            />
          </StorefrontTheme>
        </div>
        <p className="mt-3 text-center text-xs leading-4 text-muted">
          Preview updates as you edit. Click any section to select it.
        </p>
      </div>
    </div>
  )
}
