import { useEffect, useRef, useState } from 'react'

type GsapInstance = typeof import('gsap').gsap

/**
 * Crowd canvas (Skiper 39 style) — a decorative strip of illustrated people
 * walking across the bottom of the page, rendered below the public footer.
 *
 * Performance: the canvas (and the gsap chunk) only load once the section is
 * near the viewport, and the animation pauses whenever it scrolls out of view,
 * so it costs nothing on initial page load and never janks scrolling.
 *
 * Inspired by and adapted from https://codepen.io/zadvorsky/pen/xxwbBQV
 * (illustration by https://www.openpeeps.com/). Independent recreation for
 * studying interaction design; no ownership claimed over the originals.
 */

interface CrowdCanvasProps {
  /** Sprite-sheet URL: a rows x cols grid of characters. */
  src: string
  rows?: number
  cols?: number
  /** Draw scale for each character (keeps the band compact). */
  scale?: number
  className?: string
}

interface ResetProps {
  startX: number
  startY: number
  endX: number
}

interface Stage {
  width: number
  height: number
}

type GsapTimeline = ReturnType<GsapInstance['timeline']>

interface Peep {
  image: HTMLImageElement
  rect: number[]
  width: number
  height: number
  x: number
  y: number
  anchorY: number
  scaleX: number
  walk: GsapTimeline | null
  setRect: (rect: number[]) => void
  render: (ctx: CanvasRenderingContext2D) => void
}

const randomRange = (min: number, max: number): number => min + Math.random() * (max - min)
const randomIndex = <T,>(array: T[]): number => randomRange(0, array.length) | 0
const removeFromArray = <T,>(array: T[], i: number): T => array.splice(i, 1)[0] as T
const removeItemFromArray = <T,>(array: T[], item: T): T => removeFromArray(array, array.indexOf(item))
const removeRandomFromArray = <T,>(array: T[]): T => removeFromArray(array, randomIndex(array))
const getRandomFromArray = <T,>(array: T[]): T => array[randomIndex(array)] as T

/** Mounts the crowd engine. Returns a cleanup function. */
function startCrowd({
  gsap,
  canvas,
  ctx,
  src,
  rows,
  cols,
  scale,
}: {
  gsap: GsapInstance
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  src: string
  rows: number
  cols: number
  scale: number
}): () => void {
  type WalkFactory = (args: { peep: Peep; props: ResetProps }) => GsapTimeline

  // Cap pixel ratio: full DPR on 3x+ phones costs far more than it shows.
  const DPR = Math.min(window.devicePixelRatio || 1, 2)

  const resetPeep = ({ stage, peep }: { stage: Stage; peep: Peep }): ResetProps => {
    const direction = Math.random() > 0.5 ? 1 : -1
    const offsetY = (100 - 250 * gsap.parseEase('power2.in')(Math.random())) * scale
    const startY = stage.height - peep.height + offsetY
    let startX: number
    let endX: number

    if (direction === 1) {
      startX = -peep.width
      endX = stage.width
      peep.scaleX = 1
    } else {
      startX = stage.width + peep.width
      endX = 0
      peep.scaleX = -1
    }

    peep.x = startX
    peep.y = startY
    peep.anchorY = startY

    return { startX, startY, endX }
  }

  const normalWalk: WalkFactory = ({ peep, props }) => {
    const { startY, endX } = props
    const xDuration = 10
    const yDuration = 0.25

    const tl = gsap.timeline()
    tl.timeScale(randomRange(0.5, 1.5))
    tl.to(peep, { duration: xDuration, x: endX, ease: 'none' }, 0)
    tl.to(
      peep,
      {
        duration: yDuration,
        repeat: xDuration / yDuration,
        yoyo: true,
        y: startY - 10 * scale,
      },
      0,
    )

    return tl
  }

  const walks: WalkFactory[] = [normalWalk]

  const createPeep = ({ image, rect }: { image: HTMLImageElement; rect: number[] }): Peep => {
    const peep: Peep = {
      image,
      rect: [],
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      anchorY: 0,
      scaleX: 1,
      walk: null,
      setRect: (next: number[]) => {
        peep.rect = next
        peep.width = (next[2] as number) * scale
        peep.height = (next[3] as number) * scale
      },
      render: (renderCtx: CanvasRenderingContext2D) => {
        renderCtx.save()
        renderCtx.translate(peep.x, peep.y)
        renderCtx.scale(peep.scaleX, 1)
        renderCtx.drawImage(
          peep.image,
          peep.rect[0] as number,
          peep.rect[1] as number,
          peep.rect[2] as number,
          peep.rect[3] as number,
          0,
          0,
          peep.width,
          peep.height,
        )
        renderCtx.restore()
      },
    }

    peep.setRect(rect)
    return peep
  }

  const stage: Stage = { width: 0, height: 0 }
  const allPeeps: Peep[] = []
  const availablePeeps: Peep[] = []
  const crowd: Peep[] = []
  const img = document.createElement('img')
  img.decoding = 'async'

  const createPeeps = (): void => {
    const { naturalWidth: width, naturalHeight: height } = img
    const total = rows * cols
    const rectWidth = width / rows
    const rectHeight = height / cols

    for (let i = 0; i < total; i++) {
      allPeeps.push(
        createPeep({
          image: img,
          rect: [(i % rows) * rectWidth, ((i / rows) | 0) * rectHeight, rectWidth, rectHeight],
        }),
      )
    }
  }

  const removePeepFromCrowd = (peep: Peep): void => {
    removeItemFromArray(crowd, peep)
    availablePeeps.push(peep)
  }

  const addPeepToCrowd = (): Peep => {
    const peep = removeRandomFromArray(availablePeeps)
    const walk = getRandomFromArray(walks)({
      peep,
      props: resetPeep({ peep, stage }),
    }).eventCallback('onComplete', () => {
      removePeepFromCrowd(peep)
      addPeepToCrowd()
    })

    peep.walk = walk
    crowd.push(peep)
    crowd.sort((a, b) => a.anchorY - b.anchorY)

    return peep
  }

  const initCrowd = (): void => {
    while (availablePeeps.length) {
      addPeepToCrowd().walk?.progress(Math.random())
    }
  }

  const render = (): void => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.save()
    ctx.scale(DPR, DPR)

    crowd.forEach((peep) => {
      peep.render(ctx)
    })

    ctx.restore()
  }

  // Pause the render loop AND the walk tweens while off-screen so background
  // tabs of the page never burn CPU on an invisible canvas.
  let tickerOn = false
  const setRunning = (on: boolean): void => {
    if (on === tickerOn) return
    tickerOn = on
    if (on) {
      crowd.forEach((peep) => {
        peep.walk?.play()
      })
      gsap.ticker.add(render)
    } else {
      crowd.forEach((peep) => {
        peep.walk?.pause()
      })
      gsap.ticker.remove(render)
    }
  }

  const resize = (): void => {
    stage.width = canvas.clientWidth
    stage.height = canvas.clientHeight
    canvas.width = Math.max(1, Math.round(stage.width * DPR))
    canvas.height = Math.max(1, Math.round(stage.height * DPR))

    crowd.forEach((peep) => {
      peep.walk?.kill()
    })

    crowd.length = 0
    availablePeeps.length = 0
    availablePeeps.push(...allPeeps)

    initCrowd()
  }

  const visibilityObserver = new IntersectionObserver(
    (entries) => {
      setRunning(entries.some((entry) => entry.isIntersecting))
    },
    { threshold: 0 },
  )

  const init = (): void => {
    createPeeps()
    resize()
    // Visitors who prefer reduced motion get one static frame instead of a loop.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      render()
    } else {
      // Fires immediately with the current state, so the loop starts iff visible.
      visibilityObserver.observe(canvas)
    }
  }

  img.onload = init
  img.src = src

  const handleResize = (): void => resize()
  window.addEventListener('resize', handleResize)

  return () => {
    window.removeEventListener('resize', handleResize)
    visibilityObserver.disconnect()
    gsap.ticker.remove(render)
    crowd.forEach((peep) => {
      peep.walk?.kill()
    })
  }
}

export function CrowdCanvas({ src, rows = 15, cols = 7, scale = 1, className }: CrowdCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // gsap is split into its own chunk and fetched only when this canvas
    // actually mounts (i.e. the user scrolled near the footer).
    let cancelled = false
    let cleanup: (() => void) | undefined
    void import('gsap').then(({ gsap }) => {
      if (cancelled) return
      cleanup = startCrowd({ gsap, canvas, ctx, src, rows, cols, scale })
    })

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [src, rows, cols, scale])

  return <canvas ref={canvasRef} className={className ?? 'absolute inset-0 h-full w-full'} />
}

/** True once the element is within `rootMargin` of the viewport. Sticky. */
function useNearViewport<T extends HTMLElement>(rootMargin: string): {
  ref: React.RefObject<T | null>
  near: boolean
} {
  const ref = useRef<T | null>(null)
  const [near, setNear] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin, threshold: 0 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [rootMargin])

  return { ref, near }
}

interface CrowdSectionProps {
  src?: string
  rows?: number
  cols?: number
  scale?: number
  className?: string
}

/**
 * Decorative crowd strip rendered below the footer. Uses `bg-background` —
 * the same background the footer sits on — so the two read as one block.
 * The canvas only mounts once the user scrolls near it.
 */
export function CrowdSection({
  src = '/crowd-sprites.png',
  rows = 15,
  cols = 7,
  scale = 0.5,
  className,
}: CrowdSectionProps) {
  const { ref, near } = useNearViewport<HTMLElement>('700px 0px')

  return (
    <section
      ref={ref}
      aria-hidden="true"
      className={`relative h-[320px] w-full overflow-hidden bg-background text-foreground ${className ?? ''}`}
    >
      {near ? <CrowdCanvas src={src} rows={rows} cols={cols} scale={scale} /> : null}
    </section>
  )
}

export default CrowdSection
