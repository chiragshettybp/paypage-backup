import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@heroui/react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Eyebrow } from '../../../components/ui/Eyebrow'
import { cn } from '../../../lib/utils'

export interface TocItem {
  id: string
  label: string
}

export interface PageLink {
  title: string
  description?: string
  to: string
}

interface LegalShellProps {
  eyebrow?: string
  title: string
  description?: ReactNode
  updated?: string
  actions?: ReactNode
  toc?: TocItem[]
  prev?: PageLink
  next?: PageLink
  children: ReactNode
}

/**
 * Shared frame for every public marketing + legal page.
 *
 * Owns the page header, the "on this page" rail (sticky on desktop, a
 * swipeable chip row on mobile) and the prev/next pager. Every `Section` id
 * listed in `toc` gets scroll-margin clearance so anchor links from the footer
 * do not land underneath the sticky header.
 */
export function LegalShell({
  eyebrow,
  title,
  description,
  updated,
  actions,
  toc,
  prev,
  next,
  children,
}: LegalShellProps) {
  const navigate = useNavigate()
  const tocKey = toc?.map((item) => item.id).join('|') ?? ''
  const [activeId, setActiveId] = useState<string>(toc?.[0]?.id ?? '')

  useEffect(() => {
    const ids = tocKey ? tocKey.split('|') : []
    if (!ids.length) return
    const targets = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el))
    if (!targets.length) return

    const visible = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).id
          if (entry.isIntersecting) visible.add(id)
          else visible.delete(id)
        }
        const first = ids.find((id) => visible.has(id))
        if (first) setActiveId(first)
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: 0 },
    )
    for (const target of targets) observer.observe(target)
    return () => observer.disconnect()
  }, [tocKey])

  return (
    <>
      <div className="border-b border-separator bg-surface">
        <div className="container-marketing page-pad-comfort space-y-4">
          {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
          <div className="space-y-3">
            <h1 className="text-balance text-3xl font-bold leading-9 tracking-tight text-foreground sm:text-4xl sm:leading-11">
              {title}
            </h1>
            {description ? (
              <div className="max-w-2xl space-y-2 text-base leading-7 text-muted">{description}</div>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {updated ? <p className="text-xs leading-4 text-muted">Last updated: {updated}</p> : null}
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </div>
      </div>

      {toc?.length ? (
        <div className="container-marketing pt-6 lg:hidden">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">On this page</p>
          <div className="carousel-track">
            {toc.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeId === item.id ? 'true' : undefined}
                className={cn(
                  'inline-flex min-h-9 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors',
                  activeId === item.id
                    ? 'border-brand-500 bg-brand-100 text-brand-950'
                    : 'border-border bg-surface text-muted',
                )}
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      ) : null}

      <div className="container-marketing page-pad-comfort">
        <div className={cn('lg:grid lg:gap-12', toc?.length ? 'lg:grid-cols-[13.5rem_minmax(0,1fr)]' : undefined)}>
          {toc?.length ? (
            <aside className="hidden lg:block">
              <nav aria-label="On this page" className="sticky top-24 space-y-1">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">On this page</p>
                {toc.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    aria-current={activeId === item.id ? 'true' : undefined}
                    className={cn(
                      'link-comfort block border-l-2 pl-3 text-sm leading-5 transition-colors',
                      activeId === item.id
                        ? 'border-brand-500 font-medium text-foreground'
                        : 'border-transparent text-muted hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </aside>
          ) : null}

          <div className="min-w-0">{children}</div>
        </div>
      </div>

      {prev || next ? (
        <div className="container-marketing pb-12">
          <nav aria-label="Page navigation" className="grid gap-3 sm:grid-cols-2">
            {prev ? (
              <button
                type="button"
                onClick={() => navigate(prev.to)}
                className="card card-hover press-subtle flex flex-col gap-1 p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                  <ArrowLeft aria-hidden="true" className="size-3.5" />
                  Previous
                </span>
                <span className="text-sm font-semibold text-foreground">{prev.title}</span>
                {prev.description ? (
                  <span className="text-xs leading-5 text-muted">{prev.description}</span>
                ) : null}
              </button>
            ) : (
              <span aria-hidden="true" className="hidden sm:block" />
            )}
            {next ? (
              <button
                type="button"
                onClick={() => navigate(next.to)}
                className="card card-hover press-subtle flex flex-col gap-1 p-4 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <span className="inline-flex items-center justify-end gap-1 text-xs font-medium text-muted">
                  Next
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </span>
                <span className="text-sm font-semibold text-foreground">{next.title}</span>
                {next.description ? (
                  <span className="text-xs leading-5 text-muted">{next.description}</span>
                ) : null}
              </button>
            ) : null}
          </nav>
        </div>
      ) : null}
    </>
  )
}

interface CtaBannerProps {
  title: string
  description: string
  primary?: { label: string; onPress: () => void }
  secondary?: { label: string; onPress: () => void }
}

/** Closing conversion block reused at the foot of the marketing pages. */
export function CtaBanner({ title, description, primary, secondary }: CtaBannerProps) {
  return (
    <section className="card overflow-hidden">
      <div className="page-pad-comfort space-y-4 bg-brand-100">
        <div className="space-y-1.5">
          <h2 className="text-balance text-xl font-bold leading-8 tracking-tight text-brand-950">
            {title}
          </h2>
          <p className="max-w-2xl text-sm leading-6 text-brand-900">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {primary ? (
            <Button variant="primary" size="md" className="min-h-11" onPress={primary.onPress}>
              {primary.label}
            </Button>
          ) : null}
          {secondary ? (
            <Button variant="ghost" size="md" className="min-h-11" onPress={secondary.onPress}>
              {secondary.label}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  )
}
