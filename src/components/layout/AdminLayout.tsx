import { AppShell } from './AppShell'
import { adminMobileNav, adminMoreNav, adminNavSections } from '../../lib/nav'
import { useAdminRealtime } from '../../features/admin/hooks/useAdminRealtime'
import { RealtimeNotice } from '../../features/finance/components/RealtimeNotice'
import { AdminPinProvider } from '../../features/admin/pin/context/AdminPinProvider'

export function AdminLayout() {
  useAdminRealtime()

  return (
    <AdminPinProvider>
      <AppShell
        sections={adminNavSections}
        mobileItems={adminMobileNav}
        moreItems={adminMoreNav}
        brandTo="/admin"
        moreTitle="Admin menu"
      />
      <RealtimeNotice />
    </AdminPinProvider>
  )
}
