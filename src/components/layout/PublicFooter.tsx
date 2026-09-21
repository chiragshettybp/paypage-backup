import { Link } from 'react-router-dom'
import { Logo } from '../ui/Logo'
import { APP_NAME, TAGLINE } from '../../lib/constants'

export function PublicFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-separator bg-surface">
      <div className="container-marketing w-full py-10 sm:py-12">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <Logo />
            <p className="max-w-xs text-sm leading-5 text-muted">{TAGLINE}</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-1 text-sm leading-5 sm:flex sm:items-center sm:gap-2">
            <Link to="/terms" className="link-comfort rounded-md px-1 text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Terms
            </Link>
            <Link to="/privacy" className="link-comfort rounded-md px-1 text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Privacy
            </Link>
            <Link to="/login" className="link-comfort rounded-md px-1 text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Log in
            </Link>
            <Link to="/signup" className="link-comfort rounded-md px-1 text-muted transition-colors duration-[var(--motion-fast)] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              Sign up
            </Link>
          </nav>
        </div>
        <p className="mt-8 border-t border-separator pt-6 text-xs leading-4 text-muted">
          © {year} {APP_NAME}. All rights reserved.
        </p>
      </div>
    </footer>
  )
}
