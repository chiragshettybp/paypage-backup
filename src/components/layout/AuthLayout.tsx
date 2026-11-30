import { Outlet } from 'react-router-dom'
import { useSeo } from '../../lib/seo'

/**
 * Sign-in / sign-up / account-recovery shell. Not a marketing surface: it is
 * never indexed (also enforced server-side by the X-Robots-Tag header on
 * /login, /signup and /auth in vercel.json).
 */
export function AuthLayout() {
  useSeo({ noindex: true })

  return (
    <main id="main-content" tabIndex={-1} className="min-h-screen bg-background">
      <Outlet />
    </main>
  )
}
