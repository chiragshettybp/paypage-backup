import { formatInr } from '../../lib/format'
import { cn } from '../../lib/utils'

export type AmountTone = 'default' | 'positive' | 'negative' | 'muted'

interface AmountProps {
  value: number | null | undefined
  decimals?: number
  tone?: AmountTone
  signed?: boolean
  className?: string
  title?: string
}

const toneClass: Record<AmountTone, string> = {
  default: 'text-foreground',
  positive: 'text-success',
  negative: 'text-danger',
  muted: 'text-muted',
}

export function Amount({ value, decimals = 2, tone = 'default', signed = false, className, title }: AmountProps) {
  const n = Number(value ?? 0)
  const prefix = signed && n > 0 ? '+' : ''
  return (
    <span
      className={cn('tabular-nums', toneClass[tone], className)}
      title={title ?? (signed && n !== 0 ? formatInr(Math.abs(n), decimals) : undefined)}
    >
      {prefix}
      {formatInr(n, decimals)}
    </span>
  )
}
