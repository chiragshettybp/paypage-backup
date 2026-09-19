import { Construction } from 'lucide-react'
import { Card } from '@heroui/react'
import { PageHeader } from '../components/ui/PageHeader'

interface PlaceholderProps {
  title: string
  phase: number
  description?: string
}

export function Placeholder({ title, phase, description }: PlaceholderProps) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 py-4">
      <PageHeader title={title} description={description} />
      <Card variant="secondary">
        <Card.Content className="flex flex-col items-center gap-2 py-14 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-surface text-muted">
            <Construction className="size-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold text-foreground">Coming in Phase {phase}</p>
          <p className="max-w-sm text-xs text-muted">
            This route is registered and wired. The full experience is built in an upcoming phase.
          </p>
        </Card.Content>
      </Card>
    </div>
  )
}
