import { Chip } from '@heroui/react'
import { cn } from '../../lib/utils'

export type StatusTone = 'green' | 'amber' | 'red' | 'blue' | 'slate'

const toneToChip: Record<StatusTone, { color: 'success' | 'warning' | 'danger' | 'accent' | 'default'; dot: string }> = {
  green: { color: 'success', dot: 'bg-success' },
  amber: { color: 'warning', dot: 'bg-warning' },
  red: { color: 'danger', dot: 'bg-danger' },
  blue: { color: 'accent', dot: 'bg-accent' },
  slate: { color: 'default', dot: 'bg-muted' },
}

interface StatusPillProps {
  tone: StatusTone
  label: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function StatusPill({ tone, label, size = 'sm', className }: StatusPillProps) {
  const meta = toneToChip[tone] ?? toneToChip.slate
  return (
    <Chip color={meta.color} variant="soft" size={size} className={className}>
      <Chip.Label className="inline-flex items-center gap-1.5 text-xs font-medium leading-4">
        <span className={cn('size-1.5 shrink-0 rounded-full', meta.dot)} aria-hidden="true" />
        {label}
      </Chip.Label>
    </Chip>
  )
}
