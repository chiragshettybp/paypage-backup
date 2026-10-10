import { Compass } from 'lucide-react'
import { StatusPage } from '../../components/ui/StatusPage'

export function NotFoundPage() {
  return (
    <StatusPage
      code="404"
      title="Page not found"
      description="This link does not exist or was moved. Check the address or return home."
      icon={<Compass className="size-7" aria-hidden="true" />}
    />
  )
}
