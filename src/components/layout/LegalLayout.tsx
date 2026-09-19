import { Outlet } from 'react-router-dom'
import { Logo } from '../ui/Logo'
import { PublicFooter } from './PublicFooter'
import { OfflineBanner } from '../ui/OfflineBanner'

export function LegalLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <OfflineBanner />
      <header className="sticky top-0 z-30 border-b border-separator bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-3xl items-center px-4 sm:px-6">
          <Logo />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  )
}
