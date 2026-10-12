import { Outlet } from 'react-router-dom'
import { PublicNavbar } from './PublicNavbar'
import { PublicFooterWithGradient } from './PublicFooterWithGradient'
import { CrowdSection } from '../ui/CrowdCanvas'
import { VerifyEmailNotice } from '../../features/auth/components/VerifyEmailNotice'

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <VerifyEmailNotice />
      <PublicNavbar />
      <main className="flex-1">
        <Outlet />
      </main>
      <PublicFooterWithGradient />
      <CrowdSection />
    </div>
  )
}
