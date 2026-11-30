import { Outlet } from 'react-router-dom'
import { PublicNavbar } from './PublicNavbar'
import { VerifyEmailNotice } from '../../features/auth/components/VerifyEmailNotice'

/**
 * Landing-only chrome: the shared public header over the landing composition,
 * with no marketing footer. The viewport-tall flex column lets the landing
 * distribute its own vertical space (hero up top, phone + panel anchored to the
 * bottom) and scroll naturally when the viewport is short. The marketing footer
 * belongs to the other public routes via PublicLayout.
 */
export function LandingLayout() {
  return (
    <div className="flex min-h-svh flex-col bg-[#F5F6F7]">
      <VerifyEmailNotice />
      <PublicNavbar />
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  )
}
