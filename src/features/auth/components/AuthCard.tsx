import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils'

interface AuthCardProps {
  children: ReactNode
  className?: string
}

export function AuthCard({ children, className }: AuthCardProps) {
  return (
    <section className={cn('card p-5 sm:p-6', className)}>
      {children}
    </section>
  )
}
