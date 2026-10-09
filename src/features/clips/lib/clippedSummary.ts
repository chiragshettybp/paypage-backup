import { formatInr } from '../../../lib/format'
import type { ClipClippedSummary } from './types'

/**
 * Phase 8 earnings summary helpers (docs §10§9/§16). Pure functions only: the
 * header tiles, the per-campaign money cells and the stop dialog all derive
 * their figures from `creator_clipped_summary`, which reads `clip_rewards` at
 * call time — a client may format, never re-compute, money that moves.
 */

/** What the Clips earnings header renders from the summary payload. */
export interface ClipEarningsTotals {
  campaignsJoined: number
  clipsSubmitted: number
  clipsApproved: number
  clipsRejected: number
  earned: number
  locked: number
  available: number
}

export function clipEarningsTotals(summary: ClipClippedSummary): ClipEarningsTotals {
  return {
    campaignsJoined: summary.campaigns_joined ?? 0,
    clipsSubmitted: summary.clips_submitted ?? 0,
    clipsApproved: summary.clips_approved ?? summary.approved_clips ?? 0,
    clipsRejected: summary.clips_rejected ?? 0,
    earned: summary.earned_total ?? summary.total_earned ?? 0,
    locked: summary.locked_total ?? 0,
    available: summary.spendable_balance ?? 0,
  }
}

/** True once the creator has joined anything — gates the header's empty state. */
export function clipHasClippingHistory(summary: ClipClippedSummary | undefined | null): boolean {
  return Boolean(summary && (summary.campaigns_joined ?? 0) > 0)
}

/** Per-participation money for one My-campaigns card, defaulting to zero when
 *  the summary carries no row (nothing approved yet in that campaign). */
export interface ClipParticipationMoney {
  earned: number
  locked: number
  unlocked: number
}

export function clipParticipationMoney(
  summary: ClipClippedSummary | undefined | null,
  participationId: string,
): ClipParticipationMoney {
  const row = summary?.campaigns?.find((campaign) => campaign.participation_id === participationId)
  return { earned: row?.earned ?? 0, locked: row?.locked ?? 0, unlocked: row?.unlocked ?? 0 }
}

/**
 * The stop dialog's consequence copy (docs §10§9). Names the exact server-sourced
 * locked amount and the two hard facts, because a dialog that says "this cannot
 * be undone" without saying what it does to the money is a dialog that has not
 * explained anything. `locked` comes from the summary, never from a client sum.
 *
 * Phase 8 wording: the money becomes unlocked now and withdrawable with the
 * balance update — Phase 9 wires the withdrawal gate in the same train, so the
 * copy does not claim a withdrawal surface that does not exist yet.
 */
export function clipStopDialogCopy(lockedAmount: number, title: string): string {
  return lockedAmount > 0
    ? `Your ${formatInr(lockedAmount)} locked from ${title} will unlock, and becomes withdrawable with the balance update. You cannot submit more videos to this campaign, and stopping cannot be undone.`
    : `Stopping this campaign releases no locked money right now. You cannot submit more videos to this campaign, and stopping cannot be undone.`
}