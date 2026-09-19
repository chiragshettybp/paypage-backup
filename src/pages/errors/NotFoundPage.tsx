import { Compass } from 'lucide-react'
import { StatusPage } from '../../components/ui/StatusPage'

export function NotFoundPage() {
  return (
    <StatusPage
      code="404"
      title="Page not found"
      description="The page you are looking for does not exist or may have been moved."
      icon={<Compass className="size-7" aria-hidden="true" />}
    />
  )
}
