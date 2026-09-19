import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

interface AuthCardProps {
  children: ReactNode
  className?: string
}

export function AuthCard({ children, className }: AuthCardProps) {
  return (
    <section className={cn('w-full rounded-2xl border border-border/60 bg-surface p-5 shadow-sm', className)}>
      {children}
    </section>
  )
}
