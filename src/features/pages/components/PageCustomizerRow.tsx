import { Button } from '@heroui/react'
import { ExternalLink, Palette } from 'lucide-react'
import { StatusPill, type StatusTone } from '../../../components/ui/StatusPill'
import { timeAgo } from '../../../lib/format'
import type { PageCustomizationSummary, PageEntityType } from '../../../lib/types'

export interface PageCustomizerRowData {
  entityType: PageEntityType
  entityId: string
  title: string
  isLive: boolean
  liveLabel: string
  liveTone: StatusTone
}

interface PageCustomizerRowProps {
  data: PageCustomizerRowData
  customization: PageCustomizationSummary | null
  onCustomize: () => void
  publicUrl: string | null
}

export function PageCustomizerRow({ data, customization, onCustomize, publicUrl }: PageCustomizerRowProps) {
  const typeLabel = data.entityType === 'product' ? 'Product' : 'Session'

  const customizationTone: StatusTone = customization?.status === 'published' ? 'green' : customization ? 'amber' : 'slate'
  const customizationLabel =
    customization?.status === 'published'
      ? 'Customized · Published'
      : customization
        ? 'Customized · Draft'
        : 'Not customized'

  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-secondary text-foreground ring-1 ring-border"
          aria-hidden="true"
        >
          <Palette className="size-5" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <p className="truncate text-sm font-semibold leading-5 text-foreground">{data.title}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill tone="slate" label={typeLabel} />
            <StatusPill tone={data.liveTone} label={data.liveLabel} />
            <StatusPill tone={customizationTone} label={customizationLabel} />
          </div>
          <p className="text-xs leading-4 text-muted">
            {customization
              ? `Last updated ${timeAgo(customization.updated_at)}`
              : 'Uses the default page layout'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {publicUrl ? (
          <Button
            variant="secondary"
            size="sm"
            className="min-h-10"
            onPress={() => window.open(publicUrl, '_blank', 'noopener,noreferrer')}
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            View page
          </Button>
        ) : null}
        <Button size="sm" className="min-h-10" onPress={onCustomize}>
          <Palette className="size-4" aria-hidden="true" />
          {customization ? 'Edit design' : 'Customize'}
        </Button>
      </div>
    </li>
  )
}
