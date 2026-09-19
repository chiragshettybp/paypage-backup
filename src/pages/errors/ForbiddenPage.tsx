import { ShieldX } from 'lucide-react'
import { StatusPage } from '../../components/ui/StatusPage'

export function ForbiddenPage() {
  return (
    <StatusPage
      code="403"
      title="Access denied"
      description="You do not have permission to view this page. If you think this is a mistake, contact support."
      icon={<ShieldX className="size-7" aria-hidden="true" />}
    />
  )
}
