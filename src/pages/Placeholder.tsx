import { Compass } from 'lucide-react'
import { Card } from '@heroui/react'
import { PageHeader } from '../components/ui/PageHeader'

interface PlaceholderProps {
  title: string
  description?: string
}

export function Placeholder({ title, description }: PlaceholderProps) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader title={title} description={description} />
      <Card variant="secondary">
        <Card.Content className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-full bg-surface text-muted">
            <Compass className="size-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold leading-5 text-foreground">This page isn't available</p>
          <p className="max-w-sm text-xs leading-4 text-muted">
            This area isn't part of PayPage. Use the admin menu to find what you need.
          </p>
        </Card.Content>
      </Card>
    </div>
  )
}
