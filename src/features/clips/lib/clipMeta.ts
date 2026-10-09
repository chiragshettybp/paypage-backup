import type { StatusTone } from '../../../components/ui/StatusPill'
import type {
  ClipCampaignStatus,
  ClipPlatform,
  ClipRejectionReason,
  ClipReviewAction,
  ClipStatus,
} from '../../../lib/types'
import type { ClipJoinReason, ClipParticipationStatus } from './types'

/**
 * Presentation + policy metadata for the creator Clipping surfaces. Pure
 * functions only, so both the browse grid and the my-campaigns list can rely on
 * them and the behaviour is testable without React (docs §16 `clipMeta.test.ts`).
 *
 * Platform labels/budget maths are NOT redefined here: those already live in
 * features/admin/clips/lib/campaignMeta.ts and are shared, so creator and Admin
 * copy cannot drift apart.
 */

export interface ClipParticipationStatusMeta {
  label: string
  tone: StatusTone
}

/**
 * Docs §4 fixes the pill labels as Active / Paused / Stopped / Removed /
 * Completed. "Paused" is not a participation status - a participation stays
 * active while its campaign is paused - so it is derived from the campaign's
 * state and only wins while the participation itself is active.
 */
export const CLIP_PARTICIPATION_STATUS_META: Record<ClipParticipationStatus, ClipParticipationStatusMeta> = {
  active: { label: 'Active', tone: 'green' },
  stopped: { label: 'Stopped', tone: 'amber' },
  removed_by_admin: { label: 'Removed', tone: 'red' },
  completed: { label: 'Completed', tone: 'blue' },
}

const PAUSED_META: ClipParticipationStatusMeta = { label: 'Paused', tone: 'amber' }

/**
 * Status pill for one participation. A stopped/removed/completed row keeps its
 * own label; only an active participation inside a paused or closed campaign
 * reads "Paused".
 */
export function clipParticipationStatusMeta(
  status: ClipParticipationStatus,
  campaignStatus?: ClipCampaignStatus,
): ClipParticipationStatusMeta {
  if (status === 'active' && (campaignStatus === 'paused' || campaignStatus === 'closed')) {
    return PAUSED_META
  }
  return CLIP_PARTICIPATION_STATUS_META[status] ?? CLIP_PARTICIPATION_STATUS_META.active
}

export const PARTICIPATION_STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All statuses' },
  ...(['active', 'stopped', 'removed_by_admin', 'completed'] satisfies ClipParticipationStatus[]).map(
    (status) => ({ value: status, label: CLIP_PARTICIPATION_STATUS_META[status].label }),
  ),
]

/**
 * Join reason -> the copy shown on a disabled Join button (docs §4/§15). Kept
 * deliberately terse because it renders under the button: "Starts on 12 Oct",
 * "Ended — awaiting close", "Full", "Already joined".
 */export function clipJoinReasonLabel(reason: ClipJoinReason, startsAt?: string | null): string {
  switch (reason) {
    case 'already_joined':
      return 'Already joined'
    case 'starts_on':
      return startsAt
        ? `Starts on ${new Date(startsAt).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
          })}`
        : 'Starts soon'
    case 'ended':
      return 'Ended — awaiting close'
    case 'campaign_full':
      return 'Full'
  }
}

/** Tone per join reason so the card badge always has a colour, keyed by the
 *  same value the RPC returns. */
export const CLIP_JOIN_REASON_META: Record<ClipJoinReason, { label: string; tone: StatusTone }> = {
  already_joined: { label: 'Already joined', tone: 'blue' },
  starts_on: { label: 'Starts soon', tone: 'amber' },
  ended: { label: 'Ended - awaiting close', tone: 'slate' },
  campaign_full: { label: 'Full', tone: 'red' },
}

/**
 * Creator-facing copy per RPC refusal. Re-exported from the error mapper's
 * source of truth rather than duplicated: docs §15 fixes the wording, and two
 * copies of a user-visible string is how they drift.
 */
export { CLIP_JOIN_ERROR_COPY } from './errors'

/**
 * A code collision that escaped the RPC's retry budget is mapped to real copy by
 * `clipRpcError` itself, so it needs no separate path here - these are
 * re-exported from the mapper, which owns the wording.
 */
export { CLIP_DUPLICATE_CODE_ERROR_COPY, isDuplicateCodeError } from './errors'

/**
 * The obligation copy shown in the join confirm dialog (docs §11): the code is
 * the creator's fingerprint, PayPage never edits their video and never sees a
 * draft.
 */
export const CLIP_CODE_OBLIGATION_COPY =
  'This code is your fingerprint — put it in your video caption or description. ' +
  'PayPage never edits your video and never sees a draft. Publish only after the code is visible.'

/**
 * Creator-side platform map. Docs §16 requires a platform label map in this
 * module so it can be unit-tested with the rest of the creator meta, and the
 * creator card must not import from the Admin feature. The stored values are the
 * Phase 1 constraint (`platforms <@ {instagram,youtube,tiktok}`), so these can
 * never drift from the database even though the map is declared twice.
 */
export const CLIP_PLATFORM_LABELS: Record<ClipPlatform, string> = {
  instagram: 'Instagram Reels',
  youtube: 'YouTube Shorts',
  tiktok: 'TikTok',
}

export function clipPlatformLabel(platform: ClipPlatform): string {
  return CLIP_PLATFORM_LABELS[platform] ?? platform
}

/**
 * A submitted clip's pill label and tone.
 *
 * Distinct from the participation map above on purpose: "Removed" for a stopped
 * participation and "Rejected" for a clip are different sentences to a creator,
 * and `under_review` / `deferred` have no participation equivalent at all.
 *
 * The key set is the `clips_status_check` constraint, so a status the database
 * allows can never render as an unknown pill - and the fallback below means a
 * status the database does NOT allow still renders as Pending rather than
 * rendering a blank or crashing.
 */
export const CLIP_STATUS_META: Record<ClipStatus, { label: string; tone: StatusTone }> = {
  pending: { label: 'Pending review', tone: 'slate' },
  under_review: { label: 'In review', tone: 'blue' },
  deferred: { label: 'Deferred', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
  lapsed: { label: 'Lapsed', tone: 'slate' },
}

export function clipStatusMeta(status: ClipStatus | null | undefined): { label: string; tone: StatusTone } {
  return CLIP_STATUS_META[status as ClipStatus] ?? CLIP_STATUS_META.pending
}

/**
 * Past-tense copy for one review action, used in the trail.
 *
 * The trail is a record of what an operator did, so it reads as a past-tense
 * action rather than a status. `set_views` carries the before -> after pair
 * instead, which is more informative than a verb.
 */
export const CLIP_REVIEW_ACTION_LABELS: Record<ClipReviewAction, string> = {
  claim: 'Started review',
  release: 'Released the claim',
  set_views: 'Updated the view count',
  approve: 'Approved',
  reject: 'Rejected',
  // "Deferred for more views" was the threshold rule's wording and it is wrong
  // for a manual defer, which means the reviewer could not judge the clip yet
  // for any number of reasons. This label is true of both.
  defer: 'Deferred for follow-up',
  lapse: 'Let it lapse',
}

/**
 * Creator-facing copy per rejection reason.
 *
 * The keys are the whole of `ClipRejectionReason`, which is the whole of
 * `clips_rejection_reason_check`. The map is typed against that union on
 * purpose: an earlier version of this map was typed `Record<string, string>` and
 * carried six invented keys, none of which the database allows, so seven of the
 * eleven reasons a clip can actually be rejected for reached creators as raw
 * snake_case enum codes. Typing the record against the union makes that a
 * compile error instead.
 *
 * Each sentence says what failed and nothing else. The admin's note carries the
 * specifics, and `clip_reviews_reject_shape_check` guarantees a rejection always
 * has one.
 */
export const CLIP_REJECTION_REASON_COPY: Record<ClipRejectionReason, string> = {
  content_mismatch: 'The video does not match the campaign brief.',
  wrong_platform: 'That link is not on a platform this campaign accepts.',
  code_missing: 'Your code was not visible in the caption or description.',
  code_mismatch: 'The code in the caption does not match your PayPage code.',
  ownership_mismatch: 'We could not confirm that you own this video.',
  requirements_not_met: 'The video does not meet this campaign’s requirements.',
  invalid_link: 'That link is not a valid post on the platform.',
  duplicate_submission: 'This video was already submitted.',
  views_not_verifiable: 'We could not verify the view count for this video.',
  low_quality: 'The video did not meet our quality expectations.',
  unrelated_content: 'The video is unrelated to the campaign brief.',
}

/**
 * Read a stored rejection reason, falling back to the raw code.
 *
 * The fallback is for a reason the database stores but this build has no copy
 * for - a reason added server-side by a later phase. Showing the code is honest
 * and beats rendering an empty line; it is not a substitute for the map being
 * complete, which the `Record<ClipRejectionReason, string>` type enforces.
 */
export function clipRejectionReasonCopy(reason: string | null | undefined): string | null {
  if (!reason) return null
  return CLIP_REJECTION_REASON_COPY[reason as ClipRejectionReason] ?? reason
}

/** A one-line explanation for a lapsed clip, which has no rejection reason. */
export const CLIP_LAPSE_COPY =
  'This clip passed the campaign\'s window without reaching the minimum views, so it was not paid.'

/**
 * The two states that must read as unfinished rather than as zero, because a
 * creator seeing "0 views" reasonably concludes their video was ignored.
 */
export const CLIP_AWAITING_REVIEW_COPY =
  'Your video is in the review queue. We verify every submission manually, so this usually takes a little time.'

export const CLIP_NO_SUBMISSIONS_COPY =
  'No videos submitted yet — publish a video with your code in the caption, then submit the link here.'

/** "Instagram Reels + TikTok", or "…+1" past two so a card never overflows. */
export function clipPlatformSummary(
  platforms: readonly ClipPlatform[] | null | undefined,
  max = 2,
): string {
  const list = (platforms ?? []).map(clipPlatformLabel)
  if (list.length === 0) return 'None selected'
  if (list.length <= max) return list.join(' + ')
  return `${list.slice(0, max).join(' + ')} +${list.length - max}`
}

/** Budget bar maths. Guards a zero/absent total so the bar can never divide by 0. */
export function clipBudgetShare(
  committed: number | null | undefined,
  total: number | null | undefined,
): number {
  const c = Number(committed ?? 0)
  const t = Number(total ?? 0)
  if (!Number.isFinite(c) || !Number.isFinite(t) || t <= 0) return 0
  return Math.min(100, Math.max(0, (c / t) * 100))
}

/** Never negative: a campaign cannot commit more than its total. */
export function clipBudgetRemaining(
  committed: number | null | undefined,
  total: number | null | undefined,
): number {
  const t = Number(total ?? 0)
  const c = Number(committed ?? 0)
  if (!Number.isFinite(t) || !Number.isFinite(c)) return 0
  return Math.max(0, t - c)
}

/**
 * clip_browse_campaigns returns budget_remaining, not budget_committed. The bar
 * and its label both speak in terms of "committed", so it is derived here from
 * the two server figures. This is display arithmetic on values the server
 * already produced - it moves no money and writes nothing.
 */
export function committedFromRemaining(
  total: number | null | undefined,
  remaining: number | null | undefined,
): number {
  const t = Number(total ?? 0)
  const r = Number(remaining ?? 0)
  if (!Number.isFinite(t) || !Number.isFinite(r)) return 0
  return Math.max(0, t - r)
}
