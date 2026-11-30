import { Outlet } from 'react-router-dom'

/**
 * Bare layout for the reference-exact storefront pages. Unlike PublicLayout it
 * has no global navbar/footer — the storefront renders its own PayPage nav,
 * profile header and footer exactly as designed, so the page is self-contained.
 * (The global offline banner lives in main.tsx and covers this layout too.)
 */
export function StorefrontLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main id="main-content" tabIndex={-1} className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}