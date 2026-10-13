import { useEffect, useRef, useState } from 'react'

interface ClampTextProps {
  text: string
  lines?: number
  className?: string
}

/**
 * Description renderer: shows a `lines`-line clamp and reveals "Show more"
 * only when the text genuinely overflows. The full text always stays in the
 * DOM (React-escaped), so links/paragraphs survive and nothing is truncated
 * in storage — only visually collapsed.
 */
export function ClampText({ text, lines = 3, className }: ClampTextProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)

  useEffect(() => {
    setExpanded(false)
  }, [text])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      if (expanded) return
      setOverflowing(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text, expanded, lines])

  return (
    <div>
      <div
        ref={ref}
        className={className}
        style={
          expanded
            ? { whiteSpace: 'pre-line' }
            : {
                whiteSpace: 'pre-line',
                display: '-webkit-box',
                WebkitLineClamp: lines,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }
        }
      >
        {text}
      </div>
      {overflowing || expanded ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="mt-1 inline-flex min-h-6 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ color: 'var(--page-primary)' }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  )
}
