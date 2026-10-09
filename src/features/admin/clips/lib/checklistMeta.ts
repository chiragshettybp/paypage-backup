import type { StatusTone } from '../../../../components/ui/StatusPill'
import type {
  ClipChecklist,
  ClipChecklistItem,
  ClipChecklistOutcome,
  ClipChecklistValue,
  ClipPlatform,
  ClipRejectionReason,
  ClipStatus,
} from '../../../../lib/types'
import { clipPlatformLabel } from './campaignMeta'

/**
 * Phase 5 review-queue metadata: the checklist, the reject reasons and the queue
 * filters. Pure functions and data only, so the rules are testable without React
 * and the drawer, the queue table and the reject dialog all read one source.
 *
 * The checklist item ids and the reject reason keys are declared here as the
 * closed sets the DATABASE enforces (`clip_checklist_is_valid()`,
 * `clips_rejection_reason_check`). The server is the authority and re-validates
 * everything; these mirrors exist so the UI cannot offer an answer or a reason
 * the server would refuse.
 */

/**
 * The four platform-independent checks, in the order a reviewer works through
 * them. The wording is deliberately about what is observable on the video itself
 * - nothing here can be answered from the database.
 */
export const CLIP_CHECKLIST_ITEMS: readonly {
  id: ClipChecklistItem
  label: string
  help: string
}[] = [
  {
    id: 'no_watermark',
    label: 'No other platform watermark',
    help: 'Reposts usually carry the original platform’s watermark.',
  },
  {
    id: 'code_in_caption',
    label: 'The creator’s code is in the caption',
    help: 'Check the caption or description, not the video itself.',
  },
  {
    id: 'publicly_visible',
    label: 'The post is public',
    help: 'A private or friends-only post cannot be verified.',
  },
  {
    id: 'content_quality',
    label: 'Content is clear and on brief',
    help: 'Watch it against the campaign brief before deciding.',
  },
]

/** `platform_<slug>`, the id the server expects for a per-platform check. */
export function clipPlatformChecklistItem(platform: ClipPlatform): ClipChecklistItem {
  return `platform_${platform}` as ClipChecklistItem
}

/**
 * The full expected item list for a campaign: the four shared checks plus one
 * per platform the campaign accepts, shared checks first.
 *
 * This mirrors `clip_checklist_is_valid()` exactly. If the two drift, the server
 * rejects a checklist the UI built, which is the safe direction to fail in - but
 * the drift would be a bug, so `clipChecklistMeta.test.ts` pins both lists.
 */
export function clipExpectedChecklistItems(platforms: readonly ClipPlatform[]): {
  id: ClipChecklistItem
  label: string
  help: string
}[] {
  return [
    ...CLIP_CHECKLIST_ITEMS,
    ...platforms.map((platform) => ({
      id: clipPlatformChecklistItem(platform),
      label: `Posted on ${clipPlatformLabel(platform)}`,
      help: 'The link and the video must both match this platform.',
    })),
  ]
}

/** Value -> label, for the tri-state control. Short enough to sit in a segmented
 *  control without wrapping. */
export const CLIP_CHECKLIST_VALUE_META: Record<ClipChecklistValue, { label: string; tone: StatusTone }> = {
  yes: { label: 'Yes', tone: 'green' },
  no: { label: 'No', tone: 'red' },
  na: { label: 'N/A', tone: 'slate' },
}

/**
 * A local mirror of `clip_checklist_outcome()`.
 *
 * Deliberately duplicated rather than shared, and this is the one place in the
 * codebase where a server rule is restated client-side. It exists for a single
 * narrow purpose: showing the reviewer, live, what their current answers imply so
 * they are not surprised at submit time. The server still derives and stores the
 * authoritative outcome, and this function's output is never sent.
 *
 * The case order and the two-count 'na' handling are the server's exactly.
 * `clipChecklistMeta.test.ts` holds both against one shared table so a change to
 * one without the other is a failing test, not a silent divergence.
 */
export function clipChecklistOutcome(
  checklist: ClipChecklist | null | undefined,
  platforms: readonly ClipPlatform[],
): ClipChecklistOutcome {
  const answers = Object.values(checklist ?? {}).filter((value): value is ClipChecklistValue => value != null)
  if (answers.length === 0) return 'not_reviewed'
  if (answers.includes('no')) return 'failed'
  // Every expected item answered (an 'na' counts as answered) AND at least one
  // answer that actually verified something.
  const expected = CLIP_CHECKLIST_ITEMS.length + platforms.length
  const substantive = answers.filter((value) => value !== 'na').length
  return answers.length >= expected && substantive > 0 ? 'passed' : 'partial'
}

export const CLIP_CHECKLIST_OUTCOME_META: Record<ClipChecklistOutcome, { label: string; tone: StatusTone }> = {
  not_reviewed: { label: 'Not checked', tone: 'slate' },
  partial: { label: 'Partly checked', tone: 'amber' },
  passed: { label: 'All checks done', tone: 'green' },
  failed: { label: 'A check failed', tone: 'red' },
}

/** FilterBar options for the queue's checklist-outcome filter. */
export const CLIP_CHECKLIST_OUTCOME_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Any checklist' },
  ...(['not_reviewed', 'partial', 'passed', 'failed'] satisfies ClipChecklistOutcome[]).map((outcome) => ({
    value: outcome,
    label: CLIP_CHECKLIST_OUTCOME_META[outcome].label,
  })),
]

/**
 * The eleven reject reasons, in the order a reviewer should look for them: what
 * the clip IS first, then who owns it, then whether it counts.
 *
 * Each `help` explains how to tell it apart from its neighbours, because the
 * difference between e.g. `code_missing` and `code_mismatch` is the whole point
 * of recording which one applies.
 */
export const CLIP_REJECTION_REASONS: readonly {
  value: ClipRejectionReason
  label: string
  help: string
}[] = [
  {
    value: 'code_missing',
    label: 'Code missing',
    help: 'No PayPage code anywhere in the caption or description.',
  },
  {
    value: 'code_mismatch',
    label: 'Code mismatch',
    help: 'A code is present, but it is not this creator’s code for this campaign.',
  },
  {
    value: 'wrong_platform',
    label: 'Wrong platform',
    help: 'The link is not on a platform this campaign accepts.',
  },
  {
    value: 'content_mismatch',
    label: 'Doesn’t match the brief',
    help: 'The video is off-brief rather than off-topic.',
  },
  {
    value: 'unrelated_content',
    label: 'Unrelated content',
    help: 'The video has nothing to do with the campaign.',
  },
  {
    value: 'ownership_mismatch',
    label: 'Ownership not confirmed',
    help: 'The video cannot be confirmed as the submitter’s own.',
  },
  {
    value: 'requirements_not_met',
    label: 'Requirements not met',
    help: 'A campaign requirement is unmet for some other reason.',
  },
  {
    value: 'invalid_link',
    label: 'Invalid link',
    help: 'The link is not a working post on that platform.',
  },
  {
    value: 'duplicate_submission',
    label: 'Duplicate submission',
    help: 'The same video was already submitted.',
  },
  {
    value: 'views_not_verifiable',
    label: 'Views not verifiable',
    help: 'No usable public view count can be read.',
  },
  {
    value: 'low_quality',
    label: 'Low quality',
    help: 'The video does not meet the campaign’s quality bar.',
  },
]

/** Queue filter option sets, built from the same closed vocabularies the server
 *  validates against so a filter can never be sent as an invalid value. */
export const CLIP_QUEUE_STATUS_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Any status' },
  { value: 'pending', label: 'Awaiting decision' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'deferred', label: 'Deferred' },
  { value: 'lapsed', label: 'Lapsed' },
]

export const CLIP_QUEUE_PLATFORM_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'Any platform' },
  ...(['instagram', 'youtube', 'tiktok'] satisfies ClipPlatform[]).map((platform) => ({
    value: platform,
    label: clipPlatformLabel(platform),
  })),
]

/**
 * Claim filters.
 *
 * `under_review` is deliberately absent from the status filter even though it is
 * a legal clip status: Phase 5 never writes it, so offering it would filter the
 * queue down to nothing and read as a broken filter rather than an honest one.
 * "Claimed by me" and "Unclaimed" are the two views that correspond to real work.
 */
export const CLIP_QUEUE_CLAIM_OPTIONS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All clips' },
  { value: 'me', label: 'Claimed by me' },
  { value: 'unclaimed', label: 'Unclaimed' },
  { value: 'claimed', label: 'Claimed by anyone' },
]

/** Statuses a clip can still be claimed, deferred or rejected from. Phase 5 only
 *  reaches `pending`, but the queue can show a clip in any status (another admin,
 *  or a later phase), so the drawer reads the status rather than assuming. */
export function clipIsDecidable(status: ClipStatus): boolean {
  return status === 'pending'
}

/** One-line summary for the queue's stat tiles. */
export function clipQueueStatLabel(key: 'pending' | 'in_review' | 'approved' | 'rejected'): string {
  switch (key) {
    case 'pending':
      return 'Awaiting decision'
    case 'in_review':
      return 'In review'
    case 'approved':
      return 'Approved'
    case 'rejected':
      return 'Rejected'
  }
}