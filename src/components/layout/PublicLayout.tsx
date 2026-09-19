import { Outlet } from 'react-router-dom'
import { PublicNavbar } from './PublicNavbar'
import { PublicFooter } from './PublicFooter'
import { OfflineBanner } from '../ui/OfflineBanner'
import { VerifyEmailNotice } from '../../features/auth/components/VerifyEmailNotice'

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <OfflineBanner />
      <VerifyEmailNotice />
      <PublicNavbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  )
}
