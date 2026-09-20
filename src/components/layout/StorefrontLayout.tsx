import { Outlet } from 'react-router-dom'
import { OfflineBanner } from '../ui/OfflineBanner'

/**
 * Bare layout for the reference-exact storefront pages. Unlike PublicLayout it
 * has no global navbar/footer — the storefront renders its own PayPage nav,
 * profile header and footer exactly as designed, so the page is self-contained.
 */
export function StorefrontLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <OfflineBanner />
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}