import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Logo } from './Logo'
import { cn } from '../../lib/utils'

interface StatusPageProps {
  code: string
  title: string
  description: string
  icon?: ReactNode
  primaryAction?: ReactNode
  secondaryAction?: ReactNode
  className?: string
}

export function StatusPage({
  code,
  title,
  description,
  icon,
  primaryAction,
  secondaryAction,
  className,
}: StatusPageProps) {
  const navigate = useNavigate()

  return (
    <div className={cn('flex min-h-screen flex-col bg-background', className)}>
      <header className="flex h-16 items-center px-4 sm:px-6">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 text-center">
          {icon ? (
            <span className="inline-flex size-14 items-center justify-center rounded-xl border border-border bg-surface text-muted shadow-sm">
              {icon}
            </span>
          ) : null}
          <p className="text-xs font-semibold uppercase leading-4 tracking-widest text-muted">{code}</p>
          <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">{title}</h1>
          <p className="max-w-md text-sm leading-5 text-muted">{description}</p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {primaryAction ?? (
              <Button variant="primary" className="min-h-11" onPress={() => navigate('/')}>
                Go to home
              </Button>
            )}
            {secondaryAction}
          </div>
        </div>
      </main>
    </div>
  )
}
