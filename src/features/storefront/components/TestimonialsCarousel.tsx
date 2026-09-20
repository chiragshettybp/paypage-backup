import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { dayMonthLabel } from '../lib/storefront'
import type { StorefrontTestimonial } from '../../../lib/types'

interface TestimonialsCarouselProps {
  items: StorefrontTestimonial[]
}

export function TestimonialsCarousel({ items }: TestimonialsCarouselProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const trackRef = useRef<HTMLUListElement>(null)

  const step = (dir: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    const card = track.querySelector('li')
    const width = (card?.getBoundingClientRect().width ?? 280) + 12
    track.scrollBy({ left: width * dir, behavior: 'smooth' })
  }

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (showAll) {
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
            className="inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold shadow-xs transition-all hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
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
      <div className="relative overflow-hidden">
        <ul ref={trackRef} className="mt-2 flex space-x-3 overflow-x-hidden pb-1">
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
      <div className="mt-3 flex items-center justify-between px-0.5">
        <div className="flex space-x-2">
          <button
            type="button"
            aria-label="Previous testimonial"
            onClick={() => step(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border shadow-xs transition-all hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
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
            className="flex h-11 w-11 items-center justify-center rounded-full shadow-xs transition-all hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
            style={{
              backgroundColor: 'var(--storefront-button-bg)',
              color: 'var(--storefront-button-text)',
            }}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 text-xs font-semibold shadow-xs transition-all hover:opacity-90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
          style={{
            backgroundColor: 'var(--storefront-card-bg)',
            borderColor: 'var(--storefront-card-border)',
            color: 'var(--storefront-primary-text)',
          }}
        >
          <span>Show all {items.length}</span>
          <ChevronRight className="ml-1.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
        </button>
      </div>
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

  return (
    <li className={cn('flex-shrink-0 min-w-0', fullWidth ? 'w-full' : first ? 'w-[85%]' : 'w-[75%]')}>
      <article
        className="relative flex h-full min-h-[175px] flex-col justify-between rounded-2xl border p-4 shadow-sm"
        style={{
          backgroundColor: 'var(--storefront-card-bg)',
          borderColor: 'var(--storefront-card-border)',
        }}
      >
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span
              className="select-none font-serif text-2xl font-bold leading-none"
              style={{ color: 'var(--storefront-badge-text)' }}
            >
              &ldquo;
            </span>
            {item.is_pinned ? (
              <span
                className="inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: 'var(--storefront-badge-bg)',
                  borderColor: 'var(--storefront-badge-text)',
                  color: 'var(--storefront-badge-text)',
                }}
              >
                Pinned
              </span>
            ) : (
              <span className="whitespace-nowrap text-[10px] font-semibold" style={{ color: 'var(--storefront-secondary-text)' }}>
                {dayMonthLabel(item.created_at)}
              </span>
            )}
          </div>
          <p
            className={cn('text-[12.5px] font-medium leading-relaxed', bodyClamped ? '' : 'line-clamp-3')}
            style={{ color: 'var(--storefront-primary-text)' }}
          >
            {item.content}
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--storefront-card-border)' }}>
          <div>
            <p className="text-xs font-bold leading-none" style={{ color: 'var(--storefront-primary-text)' }}>
              {item.customer_name}
            </p>
            {item.customer_designation ? (
              <span className="mt-1 block text-[10px]" style={{ color: 'var(--storefront-secondary-text)' }}>
                {item.customer_designation}
              </span>
            ) : null}
          </div>
          {long ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              className="cursor-pointer rounded text-[11px] font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              style={{ color: 'var(--storefront-badge-text)' }}
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          ) : null}
        </div>
      </article>
    </li>
  )
}