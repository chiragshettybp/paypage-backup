import { Outlet } from 'react-router-dom'
import { OfflineBanner } from '../ui/OfflineBanner'

export function AuthLayout() {
  return (
    <div className="min-h-screen bg-background">
      <OfflineBanner />
      <Outlet />
    </div>
  )
}
