import { Outlet } from 'react-router-dom'
import { useSeo } from '../../lib/seo'
import { Logo } from '../ui/Logo'
import { PublicFooterWithGradient } from './PublicFooterWithGradient'
import { CrowdSection } from '../ui/CrowdCanvas'

/**
 * Frame for the public marketing + legal pages. Same footer as PublicLayout so
 * a visitor never lands on a page with a different footer than the one they
 * clicked from. Width is owned per page by `LegalShell`.
 */
export function LegalLayout() {
  // Public, indexable frame: give each legal route a self-referential canonical
  // (derived from the current location) and clear any stale noindex. Per-page
  // titles/descriptions live on the individual page components.
  useSeo({})

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-separator bg-surface/90 backdrop-blur">
        <div className="container-marketing flex h-16 items-center justify-between gap-4">
          <Logo />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex-1">
        <Outlet />
      </main>
      <PublicFooterWithGradient />
      <CrowdSection />
    </div>
  )
}