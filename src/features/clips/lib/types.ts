import type { ClipCampaignStatus, ClipParticipationStatus, ClipPlatform, ClipReviewAction, ClipStatus } from '../../../lib/types'

/** Why the Join button is disabled. Order mirrors clip_browse_campaigns. */
export type ClipJoinReason = 'already_joined' | 'starts_on' | 'ended' | 'campaign_full'

// ClipParticipationStatus is imported above to satisfy ClipMyCampaignRow. It is
// also re-exported so other creator-side modules can reach it from this barrel
// without importing directly from `../../../lib/types`.
export type { ClipParticipationStatus } from '../../../lib/types'

/**
 * One row of clip_browse_campaigns(). The SQL projection is deliberately NOT
 * the full campaign: there is no clip_count, pending_review_count, rate_locked_at
 * or created_by here, because a creator browsing has no business seeing them.
 * budget_remaining is DERIVED server-side (total - committed).
 */
export interface ClipCampaignBrowseRow {
  id: string
  title: string
  banner_url: string | null
  description: string
  instructions: string
  drive_url: string
  platforms: ClipPlatform[]
  budget_total: number
  budget_remaining: number
  payout_per_1k_views: number
  min_reward_threshold: number
  max_reward_per_submission: number | null
  participant_limit: number | null
  max_clips_per_creator: number | null
  starts_at: string
  ends_at: string | null
  published_at: string | null
  participant_count: number
  can_join: boolean
  reason_unavailable: ClipJoinReason | null
}

/** clip_join_campaign() success arm. unchanged=true means a repeat join. */
export interface ClipJoinResult {
  campaign_id: string
  clip_code: string
  joined_at: string
  unchanged: boolean
}

/**
 * One row of clip_my_campaigns(): the participation plus the campaign snapshot
 * a creator needs. Earned and locked are intentionally ABSENT - no reward can
 * exist before Phase 7, so the UI renders a hard-coded 0.00 through Amount
 * rather than inventing a field.
 */
export interface ClipMyCampaignRow {
  participation_id: string
  campaign_id: string
  clip_code: string
  participation_status: ClipParticipationStatus
  joined_at: string
  stopped_at: string | null
  stop_reason: string | null
  code_rotated_at: string | null
  title: string
  banner_url: string | null
  description: string
  /** The campaign brief — projected so a paused campaign's joined creator can still read it. */
  instructions: string
  drive_url: string
  platforms: ClipPlatform[]
  budget_total: number
  budget_committed: number
  budget_remaining: number
  payout_per_1k_views: number
  min_reward_threshold: number
  max_reward_per_submission: number | null
  participant_limit: number | null
  max_clips_per_creator: number | null
  starts_at: string
  ends_at: string | null
  campaign_status: ClipCampaignStatus
  published_at: string | null
  closed_at: string | null
  clip_count: number
  pending_clips: number
  under_review_clips: number
  deferred_clips: number
  approved_clips: number
  rejected_clips: number
  lapsed_clips: number
}

/**
 * One row of clip_my_clips() - the creator's own submission.
 *
 * `payout_per_1k_views` / `max_reward_per_submission` / `min_reward_threshold`
 * travel with the row so the documented preview can be computed from real inputs
 * instead of a guess. They are read-only inputs to a DISPLAY calculation.
 *
 * `reward_amount` is null throughout Phase 4 because Phase 7 writes
 * clip_rewards; until then the UI shows the "pending review" placeholder and
 * never a fabricated number.
 */
export interface ClipMyClipRow {
  id: string
  participation_id: string
  campaign_id: string
  campaign_title: string
  platform: ClipPlatform
  /** The link exactly as the creator typed it. */
  url: string
  /** Server-derived dedupe key: folded host, no query/fragment/www. */
  canonical_url: string
  status: ClipStatus
  /** Null until Phase 6 exists. Nothing in Phase 4 can write it. */
  valid_views: number | null
  /** The participation's code at submission, immune to a later rotation. */
  clip_code_snapshot: string
  submitted_at: string
  rejection_reason: string | null
  lapse_reason: string | null
  /**
   * Who holds the review claim, and since when. Not exposed to the creator as an
   * identity - only the pair is rendered, as the lock badge and its tooltip.
   */
  reviewer_id: string | null
  review_started_at: string | null
  reviewed_by: string | null
  /** True while an admin holds the claim (Phase 5). Renders the lock badge. */
  is_claimed: boolean
  reviewed_at: string | null
  payout_per_1k_views: number
  max_reward_per_submission: number | null
  min_reward_threshold: number
  reward_amount: number | null
  reward_capped: boolean | null
  /** The rate the credit was actually priced at — the snapshot taken at
   *  approval, not today's `payout_per_1k_views`. Null until approved. */
  reward_rate: number | null
  /** 'locked' until Phase 8 unlocks it; null until approved. */
  reward_status: 'locked' | 'unlocked' | null
}

/** clip_submit_clip() success arm. status is always 'pending' in Phase 4. */
export interface ClipSubmitResult {
  clip_id: string
  status: ClipStatus
  submitted_at: string
  code_snapshot: string
}

/** One entry of the append-only verification trail, from clip_clip_history(). */
export interface ClipReviewTrailRow {
  id: string
  action: ClipReviewAction
  admin_id: string
  admin_username: string | null
  valid_views_before: number | null
  valid_views_after: number | null
  reward_amount: number | null
  rejection_reason: string | null
  note: string | null
  created_at: string
}

/**
 * clip_clip_history() success arm.
 *
 * The `clip` is the raw `clips` row with the reward keys merged on top
 * (`reward_amount` / `reward_capped` / `reward_rate` / `reward_status`, all
 * null until Phase 7 approves), so the history header can render the credited
 * amount and its lock state without a second round trip. It carries no
 * campaign title and no live rate fields. `reviews` is empty until an admin
 * acts.
 */
export interface ClipHistoryResult {
  clip: ClipHistoryClipRow
  reviews: ClipReviewTrailRow[]
}

/** The bare `clips` row as clip_clip_history() returns it, plus its reward. */
export interface ClipHistoryClipRow {
  id: string
  campaign_id: string
  participation_id: string
  creator_id: string
  clip_code_snapshot: string
  platform: ClipPlatform
  url: string
  canonical_url: string
  status: ClipStatus
  valid_views: number | null
  rejection_reason: string | null
  lapse_reason: string | null
  reviewer_id: string | null
  review_started_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  submitted_at: string
  created_at: string
  updated_at: string
  reward_amount: number | null
  reward_capped: boolean | null
  reward_rate: number | null
  reward_status: 'locked' | 'unlocked' | null
}

/**
 * One row of creator_clipped_summary()'s per-participation array (docs §10).
 *
 * The money fields are called `earned` / `locked` / `unlocked` — the migration's
 * exact names — and are derived from `clip_rewards` at read time. This is also
 * the server-sourced locked figure the stop dialog must show, never a client
 * sum.
 */
export interface ClipClippedSummaryCampaign {
  participation_id: string
  campaign_id: string
  title: string
  campaign_status: ClipCampaignStatus
  participation_status: ClipParticipationStatus
  payout_per_1k_views: number
  joined_at: string
  stopped_at: string | null
  clip_count: number
  pending_clips: number
  approved_clips: number
  rejected_clips: number
  lapsed_clips: number
  earned: number
  locked: number
  unlocked: number
}

/**
 * creator_clipped_summary() success arm (docs §10§7): totals plus the
 * per-participation array. `earned_total` / `total_earned` are the same figure
 * under both the phase's and the feature's key names, and the header renders
 * whichever the summary's current projection provides.
 */
export interface ClipClippedSummary {
  ok: true
  creator_id: string
  campaigns_joined: number
  active_campaigns: number
  clips_submitted: number
  clips_approved: number
  approved_clips: number
  clips_rejected: number
  pending_clips: number
  earned_total: number
  total_earned: number
  locked_total: number
  unlocked_total: number
  spendable_balance: number
  campaigns: ClipClippedSummaryCampaign[]
}

/**
 * clip_stop_campaign() success envelope (docs §10§7).
 *
 * `unchanged: true` carries one of two flags: `already_closed` (the campaign
 * close did the unlock) or `already_stopped` (nothing was unlocked twice). The
 * fresh arm additionally reports `participation_id`, `spendable_balance` and the
 * exact unlock figures, so the confirmation can name what moved.
 */
export interface ClipStopResult {
  ok: true
  unchanged: boolean
  already_stopped?: boolean
  already_closed?: boolean
  status: string
  participation_status?: string
  campaign_id: string
  participation_id?: string
  closed_at?: string | null
  unlocked_count: number
  unlocked_amount: number
  spendable_balance?: number
}
