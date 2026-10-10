import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '../../../components/ui/Logo'

interface AuthScaffoldProps {
  title: string
  children: ReactNode
  backTo?: string
  showBack?: boolean
  showLegal?: boolean
}

export function AuthScaffold({
  title,
  children,
  backTo = '/login',
  showBack = true,
  showLegal = true,
}: AuthScaffoldProps) {
  const navigate = useNavigate()

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur-md sm:hidden">
        <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-2 px-4">
          {showBack ? (
            <button
              type="button"
              onClick={() => navigate(backTo)}
              aria-label="Back to log in"
              className="-ml-2 inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-surface-secondary active:bg-default"
            >
              <ArrowLeft className="size-5" />
            </button>
          ) : (
            <span className="size-10" aria-hidden="true" />
          )}
          <p className="text-base font-semibold tracking-tight text-foreground">{title}</p>
          <span className="size-10" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-12 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
        <div className="hidden sm:mb-8 sm:flex sm:flex-col sm:items-center sm:gap-3">
          <Logo size="lg" to="/" />
          {showBack ? (
            <Link
              to={backTo}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium leading-5 text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <ArrowLeft className="size-4" />
              Back to log in
            </Link>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col">{children}</div>

        {showLegal ? (
          <p className="mt-8 text-center text-xs leading-5 text-muted">
            By continuing, you agree to our{' '}
            <Link to="/terms" className="rounded font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
              Terms &amp; Conditions
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="rounded font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
              Privacy Policy
            </Link>
            .
          </p>
        ) : null}
      </main>
    </div>
  )
}
