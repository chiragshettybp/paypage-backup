import { formatInr } from '../../../../lib/format'
import { clipBudgetRemaining, clipBudgetShare } from '../../../clips/lib/clipMeta'

/**
 * Pure display logic for a campaign's budget figures (Phase 7 §12).
 *
 * Everything here renders numbers the server already produced
 * (`admin_clip_list_clips` stats / the approve dry run). It moves no money and
 * decides nothing: the hard ceiling is enforced inside the approve function,
 * and `budget_exceeded` is what actually stops an over-budget credit. This
 * module exists so the tile, the bar and the dialog all say the same sentence
 * about the same two numbers, and so that sentence is testable.
 */
export interface CampaignBudgetView {
  /** 0–100, clamped, guarding a zero/absent total. */
  share: number
  /** Never negative — an over-committed budget reads as 0 left, not −₹X. */
  remaining: number
  /** `budget_remaining <= 0` on a real budget: nothing further can be approved. */
  full: boolean
  /** Committed above the total (server should never allow it; shown, not hidden). */
  over: boolean
}

export function campaignBudgetView(
  committed: number | null | undefined,
  total: number | null | undefined,
): CampaignBudgetView {
  const c = Number(committed ?? 0)
  const t = Number(total ?? 0)
  const remaining = clipBudgetRemaining(committed, total)
  return {
    share: clipBudgetShare(committed, total),
    remaining,
    full: Number.isFinite(t) && t > 0 && remaining <= 0,
    over: Number.isFinite(c) && Number.isFinite(t) && c > t,
  }
}

/**
 * "₹400.00 left of ₹1,000.00", or "Full — ₹1,000.00 committed" once nothing
 * more can be approved. "Full" rather than "₹0.00 left" because a zero balance
 * here is a ceiling being hit, not money being counted.
 */
export function campaignBudgetLeftLabel(
  committed: number | null | undefined,
  total: number | null | undefined,
): string {
  const t = Number(total ?? 0)
  const view = campaignBudgetView(committed, total)
  if (view.full) return `Full — ${formatInr(t)} committed`
  if (!Number.isFinite(t) || t <= 0) return 'No budget set'
  return `${formatInr(view.remaining)} left of ${formatInr(t)}`
}

/** "60% committed", rounded for humans; the bar carries the precise width. */
export function campaignBudgetShareLabel(
  committed: number | null | undefined,
  total: number | null | undefined,
): string {
  return `${Math.round(campaignBudgetView(committed, total).share)}% committed`
}
