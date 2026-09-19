import { Link } from 'react-router-dom'
import { Logo } from '../ui/Logo'
import { APP_NAME, TAGLINE } from '../../lib/constants'

export function PublicFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-separator bg-surface">
      <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm text-muted">{TAGLINE}</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-2 text-sm sm:flex sm:gap-8">
            <Link to="/terms" className="text-muted transition-colors hover:text-foreground">
              Terms
            </Link>
            <Link to="/privacy" className="text-muted transition-colors hover:text-foreground">
              Privacy
            </Link>
            <Link to="/login" className="text-muted transition-colors hover:text-foreground">
              Log in
            </Link>
            <Link to="/signup" className="text-muted transition-colors hover:text-foreground">
              Sign up
            </Link>
          </nav>
        </div>
        <p className="mt-8 text-xs text-muted">
          © {year} {APP_NAME}. All rights reserved.
        </p>
      </div>
    </footer>
  )
}
