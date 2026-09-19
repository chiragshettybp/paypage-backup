import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '../../../components/ui/Logo'

interface AuthScaffoldProps {
  title: string
  children: ReactNode
  backTo?: string
  showBack?: boolean
}

export function AuthScaffold({
  title,
  children,
  backTo = '/login',
  showBack = true,
}: AuthScaffoldProps) {
  const navigate = useNavigate()

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur-md sm:hidden">
        <div className="mx-auto flex h-14 w-full max-w-[440px] items-center justify-between gap-2 px-4">
          {showBack ? (
            <button
              type="button"
              onClick={() => navigate(backTo)}
              aria-label="Go back"
              className="-ml-2 inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-surface-secondary active:bg-default"
            >
              <ArrowLeft className="size-5" />
            </button>
          ) : (
            <span className="size-10" aria-hidden="true" />
          )}
          <h1 className="text-base font-semibold tracking-tight text-foreground">{title}</h1>
          <span className="size-10" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-5 pb-12 pt-6 sm:max-w-md sm:px-6 sm:pb-16 sm:pt-10">
        <div className="hidden sm:mb-8 sm:flex sm:flex-col sm:items-center sm:gap-3">
          <Logo size="lg" to="/" />
          {showBack ? (
            <Link
              to={backTo}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              Back
            </Link>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col">{children}</div>

        <p className="mt-8 text-center text-xs leading-relaxed text-muted">
          By continuing you agree to our{' '}
          <Link to="/terms" className="font-medium text-accent hover:underline">
            Terms &amp; Conditions
          </Link>{' '}
          and{' '}
          <Link to="/privacy" className="font-medium text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </main>
    </div>
  )
}
