import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

interface AuthHeroProps {
  icon?: ReactNode
  title: string
  subtitle?: string
  className?: string
}

export function AuthHero({ icon, title, subtitle, className }: AuthHeroProps) {
  return (
    <div className={cn('mb-6 flex flex-col items-center text-center', className)}>
      {icon ? (
        <div className="relative mb-4 flex items-center justify-center">
          <span
            className="absolute inset-0 scale-125 rounded-3xl bg-accent/20 blur-xl"
            aria-hidden="true"
          />
          <span className="relative inline-flex size-16 items-center justify-center rounded-2xl border border-border/50 bg-gradient-to-tr from-surface-secondary to-surface text-accent shadow-sm [&>svg]:size-8">
            {icon}
          </span>
        </div>
      ) : null}
      <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
      {subtitle ? (
        <p className="mt-1.5 max-w-[300px] text-sm leading-relaxed text-muted">{subtitle}</p>
      ) : null}
    </div>
  )
}
