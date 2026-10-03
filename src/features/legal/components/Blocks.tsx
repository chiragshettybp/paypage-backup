import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleCheck,
  Info,
  Lightbulb,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { Card } from '../../../components/ui/Card'
import { cn } from '../../../lib/utils'

/**
 * Richer blocks used by the public marketing + legal pages.
 * Anything with a border uses `.card`, anything interactive adds
 * `.card-hover` so hover, focus-visible and press stay in parity.
 */

export type CalloutTone = 'info' | 'note' | 'warning' | 'success'

const calloutTone: Record<CalloutTone, { wrap: string; icon: LucideIcon }> = {
  info: { wrap: 'border-accent/50 bg-accent/10', icon: Info },
  note: { wrap: 'border-separator bg-surface-secondary', icon: Lightbulb },
  warning: { wrap: 'border-warning/40 bg-warning/10', icon: TriangleAlert },
  success: { wrap: 'border-success/40 bg-success/10', icon: CircleCheck },
}

interface CalloutProps {
  tone?: CalloutTone
  title?: string
  children: ReactNode
  className?: string
}

export function Callout({ tone = 'info', title, children, className }: CalloutProps) {
  const meta = calloutTone[tone] ?? calloutTone.info
  const Icon = meta.icon
  return (
    <div className={cn('rounded-xl border px-4 py-3.5 sm:px-5', meta.wrap, className)}>
      <div className="flex gap-3">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-foreground" />
        <div className="min-w-0 space-y-1">
          {title ? <p className="text-sm font-semibold leading-5 text-foreground">{title}</p> : null}
          <div className="text-sm leading-6 text-muted">{children}</div>
        </div>
      </div>
    </div>
  )
}

interface FaqItem {
  question: string
  answer: ReactNode
}

export function FaqList({ items, className }: { items: FaqItem[]; className?: string }) {
  return (
    <div className={cn('card divide-y divide-separator overflow-hidden', className)}>
      {items.map((item) => (
        <details key={item.question} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-sm font-medium leading-6 text-foreground transition-colors hover:bg-surface-secondary sm:px-6">
            {item.question}
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted transition-transform duration-[var(--motion-fast)] group-open:rotate-180"
            />
          </summary>
          <div className="space-y-2 px-4 pb-5 text-sm leading-6 text-muted sm:px-6">{item.answer}</div>
        </details>
      ))}
    </div>
  )
}

interface TermTableProps {
  caption?: string
  head: string[]
  rows: ReactNode[][]
  className?: string
}

export function TermTable({ caption, head, rows, className }: TermTableProps) {
  return (
    <div className={cn('card overflow-hidden', className)}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
          {caption ? (
            <caption className="px-4 pt-4 text-left text-xs font-semibold uppercase tracking-wider text-muted sm:px-6">
              {caption}
            </caption>
          ) : null}
          <thead>
            <tr className="border-b border-separator">
              {head.map((cell) => (
                <th
                  key={cell}
                  scope="col"
                  className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted sm:px-6"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator">
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="transition-colors hover:bg-surface-secondary">
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={cn(
                      'px-4 py-3 align-top leading-6 text-muted sm:px-6',
                      cellIndex === 0 && 'font-medium text-foreground',
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

interface StatItem {
  value: string
  label: string
  hint?: string
}

export function StatGrid({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <dl className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-4', className)}>
      {items.map((item) => (
        <Card key={item.label} padding="md" className="space-y-1">
          <dt className="text-xs font-medium uppercase tracking-wider text-muted">{item.label}</dt>
          <dd className="text-2xl font-bold leading-8 tracking-tight text-foreground">{item.value}</dd>
          {item.hint ? <p className="text-xs leading-5 text-muted">{item.hint}</p> : null}
        </Card>
      ))}
    </dl>
  )
}

interface KeyValueItem {
  term: string
  description: ReactNode
}

export function KeyValueList({ items, className }: { items: KeyValueItem[]; className?: string }) {
  return (
    <dl className={cn('card divide-y divide-separator overflow-hidden', className)}>
      {items.map((item) => (
        <div
          key={item.term}
          className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6 sm:px-6"
        >
          <dt className="text-sm font-medium leading-6 text-foreground">{item.term}</dt>
          <dd className="text-sm leading-6 text-muted">{item.description}</dd>
        </div>
      ))}
    </dl>
  )
}

export function CodeBlock({
  code,
  caption,
  className,
}: {
  code: string
  caption?: string
  className?: string
}) {
  return (
    <figure className={cn('card overflow-hidden', className)}>
      {caption ? (
        <figcaption className="border-b border-separator bg-surface-secondary px-4 py-2 text-xs font-medium text-muted">
          {caption}
        </figcaption>
      ) : null}
      <pre className="overflow-x-auto px-4 py-3.5 text-xs leading-5 text-foreground">
        <code>{code}</code>
      </pre>
    </figure>
  )
}

export function CheckList({ items, className }: { items: ReactNode[]; className?: string }) {
  return (
    <ul className={cn('grid gap-2 sm:grid-cols-2', className)}>
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5 rounded-lg bg-surface px-3 py-2.5 text-sm leading-6 text-muted">
          <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-brand-700" />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  )
}

interface LinkCardItem {
  title: string
  description: string
  to: string
  icon?: LucideIcon
}

export function LinkCardGrid({ items, className }: { items: LinkCardItem[]; className?: string }) {
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((item) => {
        const Icon = item.icon
        return (
          <Link
            key={item.to}
            to={item.to}
            className="card card-hover press-subtle group flex flex-col gap-2 p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {Icon ? <Icon aria-hidden="true" className="size-4 text-brand-700" /> : null}
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-foreground">
              {item.title}
              <ArrowRight
                aria-hidden="true"
                className="size-3.5 text-muted transition-transform duration-[var(--motion-fast)] group-hover:translate-x-0.5"
              />
            </span>
            <span className="text-sm leading-6 text-muted">{item.description}</span>
          </Link>
        )
      })}
    </div>
  )
}

interface FeatureItem {
  title: string
  description: ReactNode
  icon?: LucideIcon
}

export function FeatureGrid({ items, className }: { items: FeatureItem[]; className?: string }) {
  return (
    <div className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((item) => {
        const Icon = item.icon
        return (
          <Card key={item.title} padding="md" className="space-y-2">
            {Icon ? (
              <span className="flex size-9 items-center justify-center rounded-lg bg-brand-100">
                <Icon aria-hidden="true" className="size-4 text-brand-900" />
              </span>
            ) : null}
            <h3 className="text-sm font-semibold leading-5 text-foreground">{item.title}</h3>
            <div className="text-sm leading-6 text-muted">{item.description}</div>
          </Card>
        )
      })}
    </div>
  )
}