import type { ReactNode } from 'react'

interface StorefrontSectionProps {
  id: string
  title: string
  subtitle?: string
  children: ReactNode
}

export function StorefrontSection({ id, title, subtitle, children }: StorefrontSectionProps) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-heading`} className="text-lg font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {children}
    </section>
  )
}
