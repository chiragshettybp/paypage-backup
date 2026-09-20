import type { ReactNode } from 'react'
import { Card } from '../../../components/ui/Card'

interface SettingsSectionProps {
  title: string
  description?: string
  children: ReactNode
}

export function SettingsSection({ title, description, children }: SettingsSectionProps) {
  return (
    <Card>
      <div className="space-y-1.5 border-b border-separator pb-4">
        <h2 className="text-base font-semibold leading-6 tracking-tight text-foreground">{title}</h2>
        {description ? <p className="text-sm leading-5 text-muted">{description}</p> : null}
      </div>
      <div className="space-y-5 pt-4">{children}</div>
    </Card>
  )
}
