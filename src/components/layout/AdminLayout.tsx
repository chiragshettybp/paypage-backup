import { AppShell } from './AppShell'
import { adminMobileNav, adminMoreNav, adminNavSections } from '../../lib/nav'

export function AdminLayout() {
  return (
    <AppShell
      sections={adminNavSections}
      mobileItems={adminMobileNav}
      moreItems={adminMoreNav}
      brandTo="/admin"
      moreTitle="Admin menu"
    />
  )
}
