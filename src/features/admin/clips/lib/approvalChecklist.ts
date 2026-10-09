import type { AdminApproveVerification } from '../../lib/types'

/**
 * Phase 7's eight-point approval checklist: the ticks an admin must give before
 * any money can move (docs/clippingphase.md 9.7, deviation 7).
 *
 * The ids mirror `v_keys` in `admin_clip_approve_clip` exactly - the server
 * requires every key present and `true` and never takes the drawer's word for
 * it. Pure data and functions, so the drawer, the confirm dialog and the tests
 * all read one source and no component can invent a ninth check or drop one.
 *
 * This list is deliberately SEPARATE from the Phase 5 triage checklist
 * (`checklistMeta.ts`). That one is stored on the clip as `checklist` and its
 * outcome gates approval; this one is ephemeral - sent with the approve call,
 * validated, stored on the trail row and never editable afterwards. Mixing the
 * two would let a reviewer's "N/A" answer satisfy a money check it was never
 * about.
 */

/** The closed set of approval check ids, in the order the server validates. */
export const APPROVAL_CHECKLIST_KEYS = [
  'url_opened',
  'platform_correct',
  'content_matches_brief',
  'ownership_confirmed',
  'code_present',
  'code_matches',
  'requirements_met',
  'views_counted',
] as const

export type ApprovalChecklistKey = (typeof APPROVAL_CHECKLIST_KEYS)[number]

/**
 * The checklist as the drawer holds it: partial is allowed while ticking, and
 * completeness is a separate question - the server refuses anything less than
 * all eight, so the UI must be able to render "3 of 8" honestly mid-review.
 */
export type ApprovalChecklistState = Partial<Record<ApprovalChecklistKey, boolean>>

export interface ApprovalChecklistItem {
  id: ApprovalChecklistKey
  label: string
  help: string
}

/**
 * The eight checks, in the order a reviewer works through them: what the post
 * IS first (opened, on-platform, on-brief), then who owns it, then the code and
 * campaign requirements, then the figure the money is priced on. Each `help`
 * explains how to judge it, because every one of these is a claim about
 * something observable outside the database.
 */
export const APPROVAL_CHECKLIST_ITEMS: readonly ApprovalChecklistItem[] = [
  {
    id: 'url_opened',
    label: 'The post opens from the link',
    help: 'Follow the submitted URL yourself - a dead or private link cannot be paid for.',
  },
  {
    id: 'platform_correct',
    label: 'It is on a platform this campaign accepts',
    help: 'The link and the video must both sit on one of the campaign’s platforms.',
  },
  {
    id: 'content_matches_brief',
    label: 'The content matches the campaign brief',
    help: 'Watch it against the brief, not just the title or caption.',
  },
  {
    id: 'ownership_confirmed',
    label: 'Ownership is confirmed',
    help: 'The video can be confirmed as the submitting creator’s own work.',
  },
  {
    id: 'code_present',
    label: 'The creator’s code is in the caption',
    help: 'Check the caption or description for this creator’s code for this campaign.',
  },
  {
    id: 'code_matches',
    label: 'The code matches this creator’s campaign code',
    help: 'A rotated code is legitimate only if the participation’s current code matches.',
  },
  {
    id: 'requirements_met',
    label: 'Every campaign requirement is met',
    help: 'Anything the brief demanded of the edit, the caption or the post itself.',
  },
  {
    id: 'views_counted',
    label: 'The valid view count has been recorded',
    help: 'The figure from Phase 6’s view entry - the amount is priced on it.',
  },
]

/** A fresh, all-false checklist. Object spread, never shared. */
export function emptyApprovalChecklist(): Record<ApprovalChecklistKey, boolean> {
  return Object.fromEntries(APPROVAL_CHECKLIST_KEYS.map((key) => [key, false])) as Record<
    ApprovalChecklistKey,
    boolean
  >
}

/**
 * Every check ticked - the one condition the server will accept.
 *
 * Absent keys count as unticked, so a checklist built by a spread over an older
 * state still fails honestly if a key went missing.
 */
export function approvalChecklistComplete(checklist: ApprovalChecklistState | null | undefined): boolean {
  if (!checklist) return false
  return APPROVAL_CHECKLIST_KEYS.every((key) => checklist[key] === true)
}

/** How many of the eight are ticked, for the "3 of 8" progress line. */
export function approvalChecklistCount(checklist: ApprovalChecklistState | null | undefined): number {
  if (!checklist) return 0
  return APPROVAL_CHECKLIST_KEYS.filter((key) => checklist[key] === true).length
}

/**
 * The wire object `p_verification` takes.
 *
 * Built from the state with every key present - the server treats an absent key
 * exactly like `false`, but sending all eight keeps the payload self-describing
 * and matches what the dry run validates against.
 */
export function approvalVerificationPayload(
  checklist: ApprovalChecklistState | null | undefined,
): AdminApproveVerification {
  const payload = {} as AdminApproveVerification
  for (const key of APPROVAL_CHECKLIST_KEYS) {
    payload[key] = checklist?.[key] === true
  }
  return payload
}

/**
 * The dialog's sentence for a dry run's `blocked_reason`.
 *
 * These are fuller than the toast wording in `adminRpcError` because the dialog
 * is explaining why the Approve button is disabled WHILE showing the figures -
 * "tick all eight checks" is advice, not an error. Unknown or null reasons fall
 * back to null so the dialog shows the generic failure rather than a raw code.
 */
export function approvalBlockedMessage(reason: string | null | undefined): string | null {
  switch (reason) {
    case null:
    case undefined:
      return null
    case 'verification_incomplete':
      return 'Tick all eight approval checks before this clip can be approved.'
    case 'checklist_not_passed':
      return 'The review checklist has to pass before money can move. Finish it in Step 2.'
    case 'views_not_recorded':
      return 'No valid view count has been recorded for this clip yet. Record it in Step 1 first.'
    case 'invalid_status':
      return 'This clip has already been decided, so nothing can be approved.'
    case 'budget_exceeded':
      // The plan's exact copy (§15): the two facts an admin needs are that the
      // budget is gone and that NOTHING was written.
      return "This campaign's budget is fully committed. No money was moved."
    case 'already_approved':
      return 'This clip has already been approved and paid out. No money moves a second time.'
    case 'clip_not_found':
      return 'That clip no longer exists.'
    case 'campaign_not_found':
      return 'That campaign no longer exists.'
    case 'campaign_closed':
      return 'This campaign has been closed, so no clip can be approved on it.'
    default:
      return null
  }
}
