import { ServerCrash } from 'lucide-react'
import { Button } from '@heroui/react'
import { StatusPage } from '../../components/ui/StatusPage'

export function ServerErrorPage() {
  return (
    <StatusPage
      code="500"
      title="Something went wrong"
      description="An unexpected error interrupted this page. Please try again in a moment."
      icon={<ServerCrash className="size-7" aria-hidden="true" />}
      primaryAction={
        <Button variant="primary" onPress={() => window.location.reload()}>
          Reload page
        </Button>
      }
    />
  )
}
