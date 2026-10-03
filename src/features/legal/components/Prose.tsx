import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

/**
 * Text-level primitives for the public marketing + legal pages.
 * Every block here owns its own vertical rhythm so pages can stack
 * `Section`s without repeating spacing utilities.
 */

interface PProps {
  children: ReactNode
  className?: string
}

export function P({ children, className }: PProps) {
  return <p className={cn('text-sm leading-6 text-muted', className)}>{children}</p>
}

interface SectionProps {
  id?: string
  eyebrow?: string
  title: string
  description?: ReactNode
  children?: ReactNode
  className?: string
}

export function Section({ id, eyebrow, title, description, children, className }: SectionProps) {
  return (
    <section id={id} className={cn('space-y-4 scroll-mt-28', className)}>
      <div className="space-y-1.5">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">{eyebrow}</p>
        ) : null}
        <h2 className="text-balance text-xl font-semibold leading-7 tracking-tight text-foreground sm:text-2xl sm:leading-8">
          {title}
        </h2>
        {description ? <div className="max-w-2xl space-y-2 text-sm leading-6 text-muted">{description}</div> : null}
      </div>
      {children}
    </section>
  )
}

interface SubSectionProps {
  id?: string
  title: string
  children?: ReactNode
  className?: string
}

export function SubSection({ id, title, children, className }: SubSectionProps) {
  return (
    <div id={id} className={cn('space-y-3 scroll-mt-28', className)}>
      <h3 className="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h3>
      {children}
    </div>
  )
}

interface ListProps {
  items: ReactNode[]
  className?: string
}

export function BulletList({ items, className }: ListProps) {
  return (
    <ul className={cn('space-y-2', className)}>
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5 text-sm leading-6 text-muted">
          <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500" />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  )
}

export function NumberedList({ items, className }: ListProps) {
  return (
    <ol className={cn('space-y-2', className)}>
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5 text-sm leading-6 text-muted">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[0.6875rem] font-semibold text-brand-950">
            {index + 1}
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ol>
  )
}

/**
 * Legal docs are read in long sittings — bump the measure slightly above the
 * legal baseline without leaving the 8px system.
 */
export function Lede({ children, className }: PProps) {
  return (
    <p className={cn('max-w-2xl text-base leading-7 text-muted', className)}>{children}</p>
  )
}