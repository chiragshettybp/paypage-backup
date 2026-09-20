import { AppShell } from './AppShell'
import { adminMobileNav, adminMoreNav, adminNavSections } from '../../lib/nav'
import { useAdminRealtime } from '../../features/admin/hooks/useAdminRealtime'
import { RealtimeNotice } from '../../features/finance/components/RealtimeNotice'

export function AdminLayout() {
  useAdminRealtime()

  return (
    <>
      <AppShell
        sections={adminNavSections}
        mobileItems={adminMobileNav}
        moreItems={adminMoreNav}
        brandTo="/admin"
        moreTitle="Admin menu"
      />
      <RealtimeNotice />
    </>
  )
}
