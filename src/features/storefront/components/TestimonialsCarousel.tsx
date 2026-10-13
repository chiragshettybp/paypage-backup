import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type { StorefrontTestimonial } from '../../../lib/types'

interface TestimonialsCarouselProps {
  items: StorefrontTestimonial[]
  /** Show the previous/next arrow controls (builder-toggleable). */
  showArrows?: boolean
  /** Show the "Show all" control (builder-toggleable). */
  showAll?: boolean
}

export function TestimonialsCarousel({
  items,
  showArrows = true,
  showAll: showAllEnabled = true,
}: TestimonialsCarouselProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const trackRef = useRef<HTMLUListElement>(null)

  const step = (dir: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    const card = track.querySelector('li')
    const width = (card?.getBoundingClientRect().width ?? 280) + 12
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    track.scrollBy({ left: width * dir, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (showAll && showAllEnabled) {
    return (
      <section data-purpose="testimonials-section">
        <ul className="grid gap-3 md:grid-cols-2">
          {items.map((t) => (
            <TestimonialCard
              key={t.id}
              item={t}
              fullWidth
              expanded={expanded.has(t.id)}
              onToggle={() => toggleExpand(t.id)}
            />
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between px-0.5">
          <button
            type="button"
            onClick={() => setShowAll(false)}
            className="inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold shadow-xs transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] press-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transform-none"
            style={{
              backgroundColor: 'var(--storefront-card-bg)',
              borderColor: 'var(--storefront-card-border)',
              color: 'var(--storefront-primary-text)',
            }}
          >
            Show carousel
          </button>
        </div>
      </section>
    )
  }

  return (
    <section data-purpose="testimonials-section">
      <div className="relative">
        <ul ref={trackRef} className="carousel-track no-scrollbar -mx-0.5 mt-2 px-0.5 pb-1 pt-0.5">
          {items.map((t, i) => (
            <TestimonialCard
              key={t.id}
              item={t}
              first={i === 0}
              expanded={expanded.has(t.id)}
              onToggle={() => toggleExpand(t.id)}
            />
          ))}
        </ul>
      </div>
      {showArrows || showAllEnabled ? (
        <div className="mt-3 flex items-center justify-between px-0.5">
          {showArrows ? (
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Previous testimonial"
                onClick={() => step(-1)}
                className="flex h-11 w-11 items-center justify-center rounded-full border shadow-xs transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] press-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transform-none"
                style={{
                  backgroundColor: 'var(--storefront-card-bg)',
                  borderColor: 'var(--storefront-card-border)',
                  color: 'var(--storefront-primary-text)',
                }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next testimonial"
                onClick={() => step(1)}
                className="flex h-11 w-11 items-center justify-center rounded-full shadow-xs transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] press-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transform-none"
                style={{
                  backgroundColor: 'var(--storefront-button-bg)',
                  color: 'var(--storefront-button-text)',
                }}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <span />
          )}
          {showAllEnabled ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold shadow-xs transition-[background-color,border-color,color,transform] duration-[var(--motion-fast)] ease-[var(--motion-ease)] press-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus motion-reduce:transform-none"
              style={{
                backgroundColor: 'var(--storefront-card-bg)',
                borderColor: 'var(--storefront-card-border)',
                color: 'var(--storefront-primary-text)',
              }}
            >
              <span>Show all {items.length}</span>
              <ChevronRight className="ml-1.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

interface TestimonialCardProps {
  item: StorefrontTestimonial
  first?: boolean
  fullWidth?: boolean
  expanded: boolean
  onToggle: () => void
}

function TestimonialCard({ item, first, fullWidth, expanded, onToggle }: TestimonialCardProps) {
  const long = item.content.length > 150
  const bodyClamped = expanded || !long
  const hasFooter = Boolean(item.customer_designation) || long

  return (
    <li className={cn('flex-shrink-0 min-w-0', fullWidth ? 'w-full' : first ? 'w-[85%]' : 'w-[75%]')}>
      <article
        className="relative flex h-full flex-col rounded-2xl border px-4 py-3.5 shadow-sm"
        style={{
          backgroundColor: 'var(--storefront-card-bg)',
          borderColor: 'var(--storefront-card-border)',
        }}
      >
        {/* Header: quotation mark on the left, the author's name (replacing the
            old date) aligned to the right. */}
        <div className="flex items-start justify-between gap-3">
          <span
            className="select-none font-serif text-2xl font-bold leading-none"
            style={{ color: 'var(--storefront-badge-text)' }}
            aria-hidden="true"
          >
            &ldquo;
          </span>
          <div className="flex min-w-0 items-center justify-end gap-2">
            {item.is_pinned ? (
              <span
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: 'var(--storefront-badge-bg)',
                  borderColor: 'var(--storefront-badge-text)',
                  color: 'var(--storefront-badge-text)',
                }}
              >
                Pinned
              </span>
            ) : null}
            <p
              className="min-w-0 text-right text-xs font-semibold leading-tight"
              style={{ color: 'var(--storefront-primary-text)' }}
            >
              {item.customer_name}
            </p>
          </div>
        </div>

        <p
          className={cn('mt-1.5 text-xs font-medium leading-5', bodyClamped ? '' : 'line-clamp-3')}
          style={{ color: 'var(--storefront-primary-text)' }}
        >
          {item.content}
        </p>

        {hasFooter ? (
          <div
            className={cn(
              'mt-2.5 flex items-center gap-2 border-t pt-2.5',
              item.customer_designation ? 'justify-between' : 'justify-end',
            )}
            style={{ borderColor: 'var(--storefront-card-border)' }}
          >
            {item.customer_designation ? (
              <span className="min-w-0 text-xs" style={{ color: 'var(--storefront-secondary-text)' }}>
                {item.customer_designation}
              </span>
            ) : null}
            {long ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={expanded}
                className="-mr-1 inline-flex min-h-8 items-center justify-center rounded-lg px-2 text-xs font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                style={{ color: 'var(--storefront-badge-text)' }}
              >
                {expanded ? 'Show less' : 'Read more'}
              </button>
            ) : null}
          </div>
        ) : null}
      </article>
    </li>
  )
}