import { useEffect, useState } from 'react'
import { cn } from '../../lib/utils'

export interface ImageItem {
  src: string
  alt?: string
}

interface PhoneCarouselProps {
  images: ImageItem[]
  className?: string
  /** Auto-advance cadence in milliseconds. */
  intervalMs?: number
}

type PhoneSide = 'left' | 'center' | 'right'

const VISIBLE_PHONES = 3

const SIDE_CLASS: Record<PhoneSide, string> = {
  left: 'z-0 -mr-[clamp(22px,7vw,46px)] -rotate-6 scale-[0.8] opacity-80',
  center: 'z-10',
  right: 'z-0 -ml-[clamp(22px,7vw,46px)] rotate-6 scale-[0.8] opacity-80',
}

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function shuffle<T>(input: readonly T[]): T[] {
  const next = [...input]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const swap = next[i]
    next[i] = next[j]
    next[j] = swap
  }
  return next
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const query = window.matchMedia(reducedMotionQuery)
    const sync = () => setReduced(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  return reduced
}

interface PhoneFrameProps {
  item: ImageItem
  side: PhoneSide
}

function PhoneFrame({ item, side }: PhoneFrameProps) {
  return (
    <div
      className={cn(
        'relative aspect-[9/19.5] w-[clamp(104px,32vw,200px)] overflow-hidden rounded-[clamp(18px,6vw,34px)] border-[clamp(4px,1.1vw,7px)] border-neutral-900 bg-black shadow-[0_24px_60px_-18px_rgba(0,0,0,0.5)] transition-transform duration-[var(--motion-slow)] ease-[var(--motion-ease-out)]',
        SIDE_CLASS[side],
      )}
    >
      <img
        key={item.src}
        src={item.src}
        alt={item.alt ?? ''}
        className="fade-up h-full w-full object-cover"
        draggable={false}
        loading="lazy"
      />
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1.5 z-10 h-1.5 w-[26%] -translate-x-1/2 rounded-full bg-black/90"
      />
    </div>
  )
}

/**
 * Fan of three iPhone frames. The supplied images are shuffled, then the row
 * advances one slide at a time (re-shuffling on wrap) so both the middle phone
 * and the flanking phones cycle through the set. Auto-advance and transforms
 * stop under `prefers-reduced-motion`.
 */
export function PhoneCarousel({ images, className, intervalMs = 2600 }: PhoneCarouselProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [order, setOrder] = useState<ImageItem[]>(() => shuffle(images))
  const [step, setStep] = useState(0)

  useEffect(() => {
    if (reducedMotion || images.length <= VISIBLE_PHONES) return
    const id = window.setInterval(() => {
      setStep((prev) => {
        const next = prev + 1
        if (next % images.length === 0) {
          setOrder((current) => shuffle(current))
        }
        return next
      })
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [reducedMotion, images, intervalMs])

  const pool = order.length > 0 ? order : images
  if (pool.length === 0) return null

  const visible = Array.from(
    { length: Math.min(VISIBLE_PHONES, pool.length) },
    (_, index) => pool[(step + index) % pool.length],
  ).filter((item): item is ImageItem => Boolean(item))

  const [left, center, right] = visible

  return (
    <div
      className={cn('relative flex select-none items-center justify-center', className)}
      data-purpose="phone-carousel"
    >
      {left ? <PhoneFrame item={left} side="left" /> : null}
      {center ? <PhoneFrame item={center} side="center" /> : null}
      {right ? <PhoneFrame item={right} side="right" /> : null}
    </div>
  )
}
