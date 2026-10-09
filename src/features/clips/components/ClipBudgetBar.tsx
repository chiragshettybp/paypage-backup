import { Amount } from '../../../components/ui/Amount'
import { clipBudgetRemaining, clipBudgetShare } from '../lib/clipMeta'

interface ClipBudgetBarProps {
  /** Always 0 until Phase 7 starts paying creators out. */
  committed: number | null | undefined
  total: number | null | undefined
  /** True once the rate is frozen; the bar says so instead of implying headroom. */
  rateLocked?: boolean
  className?: string
}

/**
 * Budget committed against the campaign total. The remaining figure is shown as
 * text next to the bar rather than inferred from its width, so the number is
 * never the only thing carrying the meaning.
 */
export function ClipBudgetBar({ committed, total, rateLocked = false, className }: ClipBudgetBarProps) {
  const share = clipBudgetShare(committed, total)
  const remaining = clipBudgetRemaining(committed, total)
  const committedValue = Number(committed ?? 0)

  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs leading-4">
        <span className="text-muted">
          <Amount value={committedValue} tone={committedValue > 0 ? 'default' : 'muted'} /> committed of{' '}
          <Amount value={Number(total ?? 0)} />
        </span>
        <span className="text-muted">
          {rateLocked ? (
            'Rate frozen'
          ) : (
            <>
              <Amount value={remaining} tone="muted" /> left
            </>
          )}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share)}
        aria-label="Budget committed"
        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width]"
          style={{ width: `${Math.max(share, committedValue > 0 ? 2 : 0)}%` }}
        />
      </div>
    </div>
  )
}