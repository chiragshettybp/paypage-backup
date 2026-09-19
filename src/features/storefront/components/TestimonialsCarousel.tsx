import { useEffect, useMemo, useState } from 'react'
import { Quote, Star } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { fetchPublishedTestimonialsByCreator } from '../../../lib/api'
import type { BlurredComponentToken, StorefrontTestimonial } from '../../../lib/types'
import { StorefrontSection } from './StorefrontSection'

interface TestimonialsCarouselProps {
  creatorId: string
  username: string
  heading?: string
  hostTheme: BlurredComponentToken
}

const VISIBLE_SLIDES = 6

export function TestimonialsCarousel({
  creatorId,
  username,
  heading = 'What students and buyers say · ',
  hostTheme,
}: TestimonialsCarouselProps) {
  const [items, setItems] = useState<StorefrontTestimonial[]>([])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(false)
    fetchPublishedTestimonialsByCreator(creatorId)
      .then((rows) => {
        if (cancelled) return
        setItems(rows)
        setLoading(false)
      })
      .catch(() => {
        if (can F_()) return
        setError(true)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [creatorId])

  const pinned = useMemo(() => items.filter((t) => t.is_pinned), [items])
  const unpinned = useMemo(() => items.filter((t) => !t.is_pinned), [items])
  const showMore =
    !showAll && (pinned.length + unpinned.length) > VISIBLE_SLIDES

  if (loading) {
    return (
      <StorefrontSection id="testimonials" heading={heading + `@${username}`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: VISIBLE_SLIDES }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse rounded-2xl border border-border bg-surface p-5"
              aria-hidden="true"
            >
              <div className="h-4 w-24 rounded bg-muted" />
              <div className="mt-3 h-3 w-full rounded bg-muted" />
              <div className="mt-2 h-3 w-4/5 rounded bg-muted" />
            </div>
          ))}
        </div>
      </StorefrontSection>
    )
  }

  if (error) {
    return (
      <StorefrontSection id="testimonials" heading={heading + `@${username}`}>
        <p className="text-sm text-muted">
          Testimonials could not be loaded right now. Please refresh.
        </p>
      </StorefrontSection>
    )
  }

  if (items.length === 0) {
    return (
      <StorefrontSection id="testimonials" heading={heading + `@${username}`}>
        <p className="text-sm text-muted">
          No testimonials yet — this creator hasn’t shared customer stories.
        </p>
      </StorefrontSection>
    )
  }

  const visible = showAll ? [...pinned, ...unpinned] : [...pinned, ...unpinned].slice(0, VISIBLE_SLIDES)

  return (
    <StorefrontSection id="testimonials" heading={heading + `@${username}`}>
      <ul id={`testimonials-${username}`} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((t) => (
          <TestimonialCard
            key={t.id}
            item={t}
            expanded={expanded.has(t.id)}
            hostTheme={hostTheme}
            onToggle={() =>
              setExpanded((prev) => {
                const next = new Set(prev)
                if (next.has(t.id)) next.delete(t.id)
                else next.add(t.id)
                return next
              })
            }
          />
        ))}
      </ul>

      {showMore ? (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-accent/40 hover:text-accent"
          >
            Show all {pinned.length + unpinned.length}
          </button>
        </div>
      ) : null}
    </StorefrontSection>
  )
}

function clamps(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max).trimEnd() + '…'
}

interface TestimonialCardProps {
  item: StorefrontTestimonial
  expanded: boolean
  hostTheme: BlurredComponentToken
  onToggle: () => void
}

function TestimonialCard({ item, expanded, hostTheme, onToggle }: TestimonialCardProps) {
  const { is_pinned: pinned, customer_name: name, customer_designation: designation } = item
  const LONG = 180
  const truncatable = item.content.length > LONG
  const body = expanded ? item.content : clamps(item.content, LONG)

  return (
    <li
      className={cn(
        'flex flex-col gap-3 rounded-2xl border bg-surface p-5',
        pinned ? 'border-primary/40 shadow-sm' : 'border-border',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {item.rating ? (
          <div className="flex items-center gap-1" aria-label={`${item.rating} out of 5`}>
            <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="text-sm font-semibold">{item.rating.toFixed(1)}</span>
          </div>
        ) : (
          <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Quote className="size-3.5" aria-hidden="true" />
          </span>
        )}
        {pinned ? (
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
            style={{
              backgroundColor: hostTheme.badgeBackground,
              color: hostTheme.badgeText,
            }}
          >
            PINNED
          </span>
        ) : null}
      </div>

      <p
        className={cn(
          'text-sm leading-relaxed text-foreground',
          expanded ? '' : 'line-clamp-*-none',
        )}
      >
        {body}
        {!expanded && truncatable ? (
          <>
            {' '}
            <button
              type="button"
              onClick={onToggle}
              className="whitespace-nowrap font-semibold text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
            >
              read more
            </button>
          </>
        ) : null}
      </p>

      <div className="mt-auto flex items-center gap-2.5">
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
          style={{ backgroundColor: hostTheme.badgeBackground, color: hostTheme.badgeText }}
        >
          {nameTrimmed(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{name}</p>
          {designation ? (
            <p className="truncate text-xs text-muted">{designation}</p>
          ) : null}
        </div>
      </div>
    </li>
  )
}

function nameTrimmed(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return '—'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
