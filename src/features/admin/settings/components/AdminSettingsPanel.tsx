import { PageHeader } from '../../../../components/ui/PageHeader'
import { useAuth } from '../../../../hooks/useAuth'
import { AdminPinPanel } from '../../pin/components/AdminPinPanel'

export function AdminSettingsPanel() {
  const { email } = useAuth()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin settings"
        description={email ? `Signed in as ${email}` : 'Platform administration settings and security controls.'}
      />
      <div className="space-y-6">
        <AdminPinPanel />
      </div>
    </div>
  )
}