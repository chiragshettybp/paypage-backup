import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { copyClipCode, formatClipCodeGrouped } from '../lib/codeFormat'

interface ClipCodeBadgeProps {
  code: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

/**
 * The six-digit code with a copy button. Shared by the creator's My-campaigns
 * row and the Admin Participants table (docs §9/§10).
 *
 * The code is displayed uppercase and grouped for legibility, but what is copied
 * is always the raw six digits. A clipboard failure never hides the code: the
 * text stays selectable and the status line says so.
 */
export function ClipCodeBadge({ code, className, size = 'sm' }: ClipCodeBadgeProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const handleCopy = useCallback(async () => {
    const result = await copyClipCode(code)
    setState(result.ok ? 'copied' : 'failed')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2500)
  }, [code])

  const grouped = formatClipCodeGrouped(code)
  const padding = size === 'lg' ? 'px-3 py-1.5 text-base' : 'px-2 py-1 text-sm'

  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <code
        data-clip-code={code}
        className={cn(
          'select-all rounded-lg border border-border bg-surface-secondary font-mono tabular-nums',
          padding,
          size === 'lg' && 'tracking-widest',
        )}
        aria-label={`Clip code ${code.split('').join(' ')}`}
      >
        {grouped}
      </code>
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label="Copy code to clipboard"
        data-copy-state={state}
        className={cn(
          // 44px minimum touch target (docs §9).
          'inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          state === 'copied' && 'text-success',
          state === 'failed' && 'text-amber',
        )}
      >
        {state === 'copied' ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      </button>
      {/* Announces the outcome to screen readers (docs §9). */}
      <span role="status" aria-live="polite" className="sr-only">
        {state === 'copied' ? `Code ${code} copied to clipboard` : null}
        {state === 'failed' ? `Copy failed. Select code ${code} and copy it manually.` : null}
      </span>
    </div>
  )
}
