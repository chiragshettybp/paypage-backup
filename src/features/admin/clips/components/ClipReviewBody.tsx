import { useEffect, useMemo, useState } from 'react'
import { Button } from '@heroui/react'
import { History, IndianRupee, Lock } from 'lucide-react'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { safeHref } from '../../../../lib/safeUrl'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ClipCodeBadge } from '../../../clips/components/ClipCodeBadge'
import { Amount } from '../../../../components/ui/Amount'
import { clipPlatformLabel } from '../lib/campaignMeta'
import { clipStatusMeta } from '../../../clips/lib/clipMeta'
import {
  CLIP_REWARD_PREVIEW_LABEL,
  CLIP_REWARD_PREVIEW_PENDING,
  clipRewardPreview,
} from '../../../clips/lib/rewardPreview'
import {
  CLIP_CHECKLIST_OUTCOME_META,
  CLIP_REJECTION_REASONS,
  clipIsDecidable,
} from '../lib/checklistMeta'
import { ClipReviewChecklist } from './ClipReviewChecklist'
import {
  APPROVAL_CHECKLIST_ITEMS,
  approvalBlockedMessage,
  approvalChecklistComplete,
  approvalChecklistCount,
  approvalVerificationPayload,
  type ApprovalChecklistState,
} from '../lib/approvalChecklist'
import {
  clipSourceNoteLength,
  clipViewsChecklistWarning,
  clipViewsEditable,
  validateClipViews,
} from '../lib/validViews'
import {
  useApproveClip,
  useClaimClip,
  useDeferClip,
  useRejectClip,
  useReleaseClip,
  useSetClipViews,
} from '../hooks/useAdminClipQueue'
import { clipRejectionReasonCopy } from '../../../clips/lib/clipMeta'
import { formatDateTime, formatInr } from '../../../../lib/format'
import { CLIP_LIMITS } from '../../../../lib/constants'
import type { AdminClipDetail, AdminClipReviewRow } from '../../lib/types'
import type { ClipChecklist, ClipRejectionReason } from '../../../../lib/types'

/** Review workspace tab. Anything but 'trail' shows the review. */
export type ClipReviewTab = 'review' | 'trail'

interface ClipReviewBodyProps {
  clip: AdminClipDetail
  reviews: AdminClipReviewRow[]
  /** The detail page's current tab. Anything but 'trail' shows the review. */
  tab: ClipReviewTab | string
  /** The admin's own user id, which is what makes a claim "mine". */
  currentAdminId: string | null
  /** Reports the review mutations' state so a parent can show a busy state mid-write. */
  onBusyChange?: (busy: boolean) => void
}

type Decision = 'reject' | 'defer' | null

/**
 * The clip review workspace: the submission, the triage checklist, the recorded
 * views, the decision and the append-only history, plus the four dialogs that
 * write them. Rendered by the admin submission detail page, which is the only
 * review surface in the product.
 *
 * Three rules shape the layout. First, money columns show their real campaign
 * rate until the moment approval creates the reward: a preview is labelled a
 * preview, and an approved clip shows what was actually credited and that it is
 * locked. Second, approval is gated twice - the Phase 5 triage checklist has to
 * pass first, and then the eight-point Phase 7 approval checklist has to be
 * ticked in full, with the dry run's verdict shown in the dialog before any
 * money is at risk. Third, the recorded-view step is open on a pending OR an
 * approved clip, because a typo found after approval has to be correctable;
 * on an approved clip the correction recalculates the locked reward
 * server-side, so the creator's locked earnings follow the corrected count.
 *
 * Claim and release are inline because they are safe and reversible; reject,
 * defer, the view correction and the approval each go through a ConfirmDialog
 * because each writes an audit row - and the first two a note the creator will
 * read.
 */
export function ClipReviewBody({ clip, reviews, tab, currentAdminId, onBusyChange }: ClipReviewBodyProps) {
  const claim = useClaimClip()
  const release = useReleaseClip()
  const defer = useDeferClip()
  const reject = useRejectClip()
  const setViews = useSetClipViews()
  const approve = useApproveClip()

  // Local edits, seeded from what is stored. The reviewer's in-progress answers
  // live here and are only persisted by an explicit save, so typing a checklist
  // never silently writes on every keystroke.
  const [checklist, setChecklist] = useState<ClipChecklist>({})
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [decision, setDecision] = useState<Decision>(null)
  const [reason, setReason] = useState<ClipRejectionReason | ''>('')
  const [note, setNote] = useState('')
  // Phase 6: the figure the admin is about to record, held as the raw string
  // from the field so `12,400` can be typed and read back unchanged.
  const [viewsRaw, setViewsRaw] = useState('')
  const [sourceNote, setSourceNote] = useState('')
  const [viewsDialogOpen, setViewsDialogOpen] = useState(false)
  // Phase 7: the eight-point approval checklist the credit is made against.
  // Ephemeral by design - it rides with the approve call, lands on the trail row
  // and is never editable afterwards, so it re-seeds empty like every other
  // local edit rather than from anything stored.
  const [approvalChecklist, setApprovalChecklist] = useState<ApprovalChecklistState>({})
  const [approveDialogOpen, setApproveDialogOpen] = useState(false)

  // Re-seed whenever a different clip opens. Keyed on the id rather than on the
  // whole detail object so a background refetch does not wipe half-typed answers.
  useEffect(() => {
    if (loadedFor === clip.id) return
    setChecklist(clip.checklist ?? {})
    setLoadedFor(clip.id)
    setDecision(null)
    setReason('')
    setNote('')
    // The stored figure is the starting point for a correction; the note never
    // is, because a source note belongs to one observation.
    setViewsRaw(clip.valid_views == null ? '' : String(clip.valid_views))
    setSourceNote('')
    setViewsDialogOpen(false)
    setApprovalChecklist({})
    setApproveDialogOpen(false)
  }, [clip, loadedFor])

  const anyBusy =
    claim.isPending ||
    release.isPending ||
    defer.isPending ||
    reject.isPending ||
    setViews.isPending ||
    approve.isPending ||
    approve.previewPending

  // Tell the parent whenever a write starts or settles: a drawer must refuse to
  // dismiss while its PIN prompt or RPC is in flight. Parents pass their stable
  // setState function, so this never re-fires for a plain re-render.
  useEffect(() => {
    onBusyChange?.(anyBusy)
  }, [anyBusy, onBusyChange])

  const claimedByMe = Boolean(currentAdminId) && clip.reviewer_id === currentAdminId
  const decidable = clipIsDecidable(clip.status)
  // Phase 8: a clip whose campaign the close lapsed can never be decided again,
  // even if a stale fetch still shows a decidable-looking row. The close RPC
  // refuses every post-close write with `campaign_closed`, so this must refuse
  // on its own payload instead of sending a call that is guaranteed to fail -
  // `campaign_status` is projected on this payload for exactly that.
  const closedCampaign = clip.campaign_status === 'closed'
  // Only the holder may decide. Someone else's claim is respected rather than
  // overridden: the server would refuse it, and a button that always fails is
  // worse than no button.
  const canDecide = decidable && claimedByMe && !closedCampaign

  const dirty = useMemo(() => {
    const stored = JSON.stringify(clip.checklist ?? {})
    return JSON.stringify(checklist) !== stored
  }, [checklist, clip.checklist])

  // The same rules the RPC applies, computed on every keystroke so Confirm can
  // stay disabled until both inputs are ones the server would accept.
  const viewsForm = useMemo(
    () => validateClipViews({ valid_views: viewsRaw, source_note: sourceNote }),
    [viewsRaw, sourceNote],
  )

  const closeDecision = () => {
    setDecision(null)
    setReason('')
    setNote('')
  }

  // The views dialog owns its failure state, so opening it clears the previous
  // message rather than showing yesterday's error against today's input.
  const openViewsDialog = () => {
    setViews.reset()
    setViewsDialogOpen(true)
  }

  const closeViewsDialog = () => {
    setViews.reset()
    setViewsDialogOpen(false)
  }

  // The approve dialog opens onto a PIN prompt straight away: the dry run goes
  // through the same function as the write, so the token it proves is the token
  // the Confirm button will spend, and the admin types their PIN exactly once.
  // A dismissed prompt closes the dialog as if it never opened.
  const openApproveDialog = (targetClipId: string) => {
    approve.reset()
    setApproveDialogOpen(true)
    void approve
      .preview({ clipId: targetClipId, verification: approvalVerificationPayload(approvalChecklist) })
      .then((outcome) => {
        if (outcome === 'cancelled') setApproveDialogOpen(false)
      })
  }

  const closeApproveDialog = () => {
    approve.reset()
    setApproveDialogOpen(false)
  }

  const statusMeta = clipStatusMeta(clip.status)
  const outcomeMeta = clip.checklist_outcome ? CLIP_CHECKLIST_OUTCOME_META[clip.checklist_outcome] : null
  const codeRotated = clip.code_rotated_at != null && clip.current_clip_code !== clip.clip_code_snapshot
  const viewsEditable = !closedCampaign && clipViewsEditable(clip.status)

  // What Phase 7 would credit for the figure already stored - the read-only
  // half of the "Verified views" section.
  const storedPreview = clipRewardPreview({
    validViews: clip.valid_views,
    payoutPer1kViews: clip.campaign_payout_per_1k_views,
    maxRewardPerSubmission: clip.campaign_max_reward_per_submission,
    minRewardThreshold: clip.campaign_min_reward_threshold,
  })

  // The same calculation for the figure being typed, which IS shown before the
  // save: it is labelled a preview precisely so an unsaved number can be
  // presented without claiming anything has been credited.
  const formPreview = clipRewardPreview({
    validViews: viewsForm.views,
    payoutPer1kViews: clip.campaign_payout_per_1k_views,
    maxRewardPerSubmission: clip.campaign_max_reward_per_submission,
    minRewardThreshold: clip.campaign_min_reward_threshold,
  })

  // The server's own gate, phrased here so it can be shown before the submit
  // fails. Based on the STORED outcome: recording views does not save the
  // checklist, so the stored one is what the RPC will read.
  const checklistWarning = clipViewsChecklistWarning(clip.checklist_outcome, viewsForm.views)

  return (
    <>
      {tab === 'trail' ? (
        reviews.length === 0 ? (
          <EmptyState
            icon={History}
            title="No history yet"
            description="Claims, deferrals and decisions on this clip will be listed here."
          />
        ) : (
          <ol className="space-y-3">
            {reviews.map((entry) => (
              <li key={entry.id} className="rounded-xl border border-border bg-surface px-3 py-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium leading-5 text-foreground">
                    {entry.action.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-muted">{formatDateTime(entry.created_at)}</p>
                </div>
                <p className="mt-0.5 text-xs leading-4 text-muted">
                  {entry.admin_username ? `@${entry.admin_username}` : (entry.admin_name ?? 'Admin')}
                </p>
                {entry.rejection_reason ? (
                  <p className="mt-1 text-xs leading-4 text-foreground">
                    {clipRejectionReasonCopy(entry.rejection_reason)}
                  </p>
                ) : null}
                {entry.note ? <p className="mt-1 text-xs leading-4 text-muted">{entry.note}</p> : null}
              </li>
            ))}
          </ol>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone={statusMeta.tone} label={statusMeta.label} />
            {outcomeMeta ? <StatusPill tone={outcomeMeta.tone} label={outcomeMeta.label} /> : null}
            <span className="text-xs text-muted">
              Submitted {formatDateTime(clip.submitted_at)}
            </span>
          </div>

          <section aria-labelledby="clip-review-submission" className="space-y-3">
            <h3 id="clip-review-submission" className="text-sm font-semibold leading-5 text-foreground">
              Submission
            </h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
              <dt className="text-muted">Creator</dt>
              <dd className="truncate">
                {clip.creator_username ? `@${clip.creator_username}` : (clip.creator_name ?? 'Unknown')}
              </dd>
              <dt className="text-muted">Platform</dt>
              <dd>{clipPlatformLabel(clip.platform)}</dd>
              <dt className="text-muted">Code at submission</dt>
              <dd><ClipCodeBadge code={clip.clip_code_snapshot} /></dd>
              <dt className="text-muted">Creator&rsquo;s current code</dt>
              <dd>
                <ClipCodeBadge code={clip.current_clip_code} />
                {codeRotated ? (
                  <span className="ml-2 text-xs text-amber">rotated since submission</span>
                ) : null}
              </dd>
              <dt className="text-muted">Views</dt>
              <dd className="text-muted">
                {clip.valid_views == null ? 'Not checked yet' : clip.valid_views.toLocaleString()}
              </dd>
              <dt className="text-muted">Payout rate</dt>
              <dd>
                <Amount value={clip.campaign_payout_per_1k_views} />{' '}
                <span className="text-xs text-muted">per 1K views</span>
              </dd>
            </dl>
            <a
              href={safeHref(clip.canonical_url)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Open the post to review it
            </a>
            <p className="text-xs leading-4 text-muted">
              Nothing on this page has been fetched from that link. Watch it, then record your findings
              below — a review is decided by a person, not by a crawler.
            </p>
          </section>

          <ClipReviewChecklist
            checklist={checklist}
            platforms={clip.campaign_platforms}
            onChange={setChecklist}
            isDisabled={anyBusy}
          />

          {dirty ? (
            <p className="text-xs leading-4 text-amber" role="status">
              You have unsaved checklist answers. Claiming, deferring, rejecting or approving saves them
              first — recording a view count does not.
            </p>
          ) : null}

          <section aria-labelledby="clip-review-views" className="space-y-3 border-t border-separator pt-5">
            <h3 id="clip-review-views" className="text-sm font-semibold leading-5 text-foreground">
              Verified views
            </h3>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
              <dt className="text-muted">Recorded</dt>
              <dd className={clip.valid_views == null ? 'text-muted' : undefined}>
                {clip.valid_views == null ? 'Not recorded yet' : clip.valid_views.toLocaleString()}
              </dd>
              <dt className="text-muted">Reward</dt>
              <dd>
                {storedPreview ? (
                  <>
                    <Amount value={storedPreview.amount} />
                    <span className="ml-1.5 text-xs text-muted">{CLIP_REWARD_PREVIEW_LABEL}</span>
                  </>
                ) : (
                  <span className="text-muted">{CLIP_REWARD_PREVIEW_PENDING}</span>
                )}
              </dd>
            </dl>

            {viewsEditable ? (
              <>
                <p className="text-xs leading-4 text-muted">
                  Type the figure this platform&apos;s own insights screen shows for the post, and say where you
                  saw it. The stored count is replaced, never added to.
                  {clip.status === 'approved' ? (
                    <>
                      {' '}
                      Saving recalculates this clip&apos;s locked reward immediately — the creator&apos;s locked
                      earnings follow the new count.
                    </>
                  ) : (
                    <>
                      {' '}
                      Nothing is paid out here — the reward above is only a preview, credited when the clip is
                      approved.
                    </>
                  )}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={anyBusy}
                  onPress={openViewsDialog}
                >
                  Record verified views
                </Button>
              </>
            ) : (
              <p className="text-xs leading-4 text-muted">
                This clip has been {statusMeta.label.toLowerCase()}, so its view count can no longer be
                changed.
              </p>
            )}
          </section>

          <section aria-labelledby="clip-review-actions" className="space-y-3 border-t border-separator pt-5">
            <h3 id="clip-review-actions" className="text-sm font-semibold leading-5 text-foreground">
              Decision
            </h3>

            {clip.reviewer_id ? (
              <p className="text-xs leading-4 text-muted">
                {claimedByMe ? 'You claimed this clip.' : 'Claimed by '}
                {claimedByMe ? null : (
                  <span className="font-medium text-foreground">
                    {clip.reviewer_username ? `@${clip.reviewer_username}` : (clip.reviewer_name ?? 'another admin')}
                  </span>
                )}
              </p>
            ) : null}

            {clip.status === 'approved' && clip.reward_amount != null ? (
              <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                <p className="text-sm leading-5 text-foreground">
                  Credited <Amount value={clip.reward_amount} />{' '}
                  <span className="text-xs text-muted">— locked to this campaign</span>
                </p>
                <p className="mt-0.5 text-xs leading-4 text-muted">
                  Correcting the view count above recalculates this figure. It stays locked until the
                  creator stops the campaign or you close it.
                </p>
              </div>
            ) : null}

            {canDecide ? (
              <fieldset className="space-y-2" aria-labelledby="clip-approve-checks">
                <legend id="clip-approve-checks" className="text-sm font-semibold leading-5 text-foreground">
                  Approval checklist{' '}
                  <span className="font-normal text-muted">
                    — {approvalChecklistCount(approvalChecklist)} of {APPROVAL_CHECKLIST_ITEMS.length} ticked
                  </span>
                </legend>
                <div className="space-y-1 rounded-xl border border-border p-1.5">
                  {APPROVAL_CHECKLIST_ITEMS.map((item) => (
                    <label
                      key={item.id}
                      className="flex cursor-pointer gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-secondary"
                    >
                      <input
                        type="checkbox"
                        checked={approvalChecklist[item.id] === true}
                        disabled={anyBusy}
                        onChange={(event) =>
                          setApprovalChecklist((previous) => ({ ...previous, [item.id]: event.target.checked }))
                        }
                        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm leading-5 text-foreground">{item.label}</span>
                        <span className="block text-xs leading-4 text-muted">{item.help}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-xs leading-4 text-muted">
                  All eight are recorded with your name on the decision. The server refuses an approval
                  with any one of them unticked.
                </p>
              </fieldset>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {!clip.reviewer_id && decidable ? (
                <Button
                  variant="tertiary"
                  size="sm"
                  isDisabled={anyBusy}
                  onPress={() => claim.run({ clipId: clip.id, checklist })}
                >
                  <Lock className="size-4" aria-hidden="true" />
                  {claim.isPending ? 'Claiming…' : 'Claim to review'}
                </Button>
              ) : null}

              {claimedByMe && decidable ? (
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={anyBusy}
                  onPress={() => release.run({ clipId: clip.id, checklist })}
                >
                  Release claim
                </Button>
              ) : null}

              {canDecide ? (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    isDisabled={anyBusy}
                    onPress={() => openApproveDialog(clip.id)}
                  >
                    <IndianRupee className="size-4" aria-hidden="true" />
                    {approve.isPending ? 'Approving…' : 'Approve and credit this clip'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    isDisabled={anyBusy}
                    onPress={() => {
                      setDecision('defer')
                    }}
                  >
                    Defer for follow-up
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    isDisabled={anyBusy}
                    onPress={() => {
                      setReason('')
                      setNote('')
                      setDecision('reject')
                    }}
                  >
                    Reject clip
                  </Button>
                </>
              ) : null}
            </div>

            {clip.reviewer_id && !claimedByMe ? (
              <p className="text-xs leading-4 text-muted">
                Only the reviewer holding the claim can decide this clip.
              </p>
            ) : null}

            {closedCampaign ? (
              <p className="text-xs leading-4 text-muted">
                This campaign has been closed, so this clip can no longer be claimed or decided.
              </p>
            ) : null}

            {!closedCampaign && !decidable ? (
              <p className="text-xs leading-4 text-muted">
                This clip has already been decided, so it can no longer be claimed or changed.
                {clip.rejection_reason ? (
                  <>
                    {' '}
                    Reason: {clipRejectionReasonCopy(clip.rejection_reason)}.
                  </>
                ) : null}
              </p>
            ) : null}

            {decidable && !clip.reviewer_id ? (
              <p className="text-xs leading-4 text-muted">
                Claim the clip first. Claiming is not a decision — it only marks the clip as yours so two
                admins do not review it at once.
              </p>
            ) : null}
          </section>
        </>
      )}

      <ConfirmDialog
        isOpen={decision === 'defer'}
        onOpenChange={(open) => {
          if (!open && !defer.isPending) closeDecision()
        }}
        title="Defer this clip?"
        description={
          <>
            <p>
              The clip stays awaiting review and goes back in the queue, so it can be picked up again later.
              Nothing is decided and no money is moved.
            </p>
            <p className="mt-2 text-sm text-muted">
              Your note is recorded in the audit log and shown to the creator.
            </p>
          </>
        }
        confirmLabel="Defer"
        tone="default"
        isPending={defer.isPending}
        confirmDisabled={note.trim().length === 0}
        onConfirm={() => {
          const trimmed = note.trim()
          if (!trimmed) return
          defer.run({ clipId: clip.id, note: trimmed, checklist }, closeDecision)
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">
            Why can this not be judged yet? (required)
          </span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. The post is private; asked the creator to make it public."
            aria-required="true"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-5 text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={decision === 'reject'}
        onOpenChange={(open) => {
          if (!open && !reject.isPending) closeDecision()
        }}
        title="Reject this clip?"
        description={
          <>
            <p>
              The creator sees the reason and your note. The clip is closed and no money is moved — nothing is
              deducted and no reward is created.
            </p>
            <p className="mt-2 text-sm text-muted">
              Check the checklist first: a rejection with no failing answer recorded is hard to defend later.
            </p>
          </>
        }
        confirmLabel="Reject clip"
        tone="danger"
        isPending={reject.isPending}
        confirmType={{ label: 'Type REJECT to confirm', value: 'REJECT' }}
        confirmDisabled={reason === '' || note.trim().length === 0}
        onConfirm={() => {
          const trimmed = note.trim()
          if (reason === '' || !trimmed) return
          reject.run({ clipId: clip.id, reason, note: trimmed, checklist }, closeDecision)
        }}
      >
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">
            Reason (the creator sees this)
          </legend>
          <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border p-1.5">
            {CLIP_REJECTION_REASONS.map((option) => (
              <label
                key={option.value}
                className="flex cursor-pointer gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-secondary"
              >
                <input
                  type="radio"
                  name="clip-reject-reason"
                  value={option.value}
                  checked={reason === option.value}
                  onChange={() => setReason(option.value)}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
                />
                <span className="min-w-0">
                  <span className="block text-sm leading-5 text-foreground">{option.label}</span>
                  <span className="block text-xs leading-4 text-muted">{option.help}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 block space-y-1.5">
          <span className="text-sm font-medium text-foreground">
            Note to the creator (required)
          </span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. The caption shows code 441902, which belongs to another creator."
            aria-required="true"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-5 text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={viewsDialogOpen}
        onOpenChange={(open) => {
          if (!open && !setViews.isPending) closeViewsDialog()
        }}
        title="Record verified views"
        description={
          <>
            <p>
              This is the figure the platform&apos;s own insights screen shows for this post. It replaces whatever
              is stored — never added to — and the correction is kept with your name and this note in the clip&apos;s
              history.
            </p>
            <p className="mt-2 text-sm text-muted">
              {clip.status === 'approved' ? (
                <>
                  Saving recalculates the locked reward for the new count — the difference is posted to the
                  ledger and the creator&apos;s locked earnings update.
                </>
              ) : (
                <>No money moves here. The reward is a preview and is only credited when the clip is approved.</>
              )}
            </p>
          </>
        }
        confirmLabel="Record views"
        isPending={setViews.isPending}
        confirmDisabled={!viewsForm.valid}
        onConfirm={() => {
          if (!viewsForm.valid || viewsForm.views === null) return
          void setViews
            .run({ clipId: clip.id, validViews: viewsForm.views, sourceNote: viewsForm.note })
            .then((outcome) => {
              // Saved and unchanged both mean the figure landed. Cancelled and
              // failed leave the dialog exactly as the admin filled it in.
              if (outcome === 'saved' || outcome === 'unchanged') closeViewsDialog()
            })
        }}
      >
        {setViews.error ? (
          <ErrorState
            title="We couldn't record those views"
            description={setViews.error.message}
            className="mb-3 px-4 py-5 shadow-none"
          />
        ) : null}

        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">Views (as the insights screen shows them)</span>
          <input
            type="text"
            inputMode="numeric"
            value={viewsRaw}
            onChange={(event) => setViewsRaw(event.target.value)}
            placeholder="e.g. 12400"
            aria-required="true"
            aria-invalid={viewsForm.errors.valid_views !== undefined}
            className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          {viewsForm.errors.valid_views ? (
            <p className="text-xs leading-4 text-danger" role="alert">
              {viewsForm.errors.valid_views}
            </p>
          ) : null}
        </label>

        {viewsForm.views !== null ? (
          <div className="mt-3 space-y-1 rounded-xl border border-border bg-surface px-3 py-2">
            <p className="text-sm leading-5 text-foreground">
              Estimated reward:{' '}
              {formPreview ? (
                <>
                  <Amount value={formPreview.amount} />
                  <span className="ml-1.5 text-xs text-muted">{CLIP_REWARD_PREVIEW_LABEL}</span>
                </>
              ) : (
                <span className="text-muted">
                  none — {viewsForm.views.toLocaleString()} views earns no reward
                </span>
              )}
            </p>
            {formPreview?.capped ? (
              <p className="text-xs leading-4 text-muted">
                Capped at the campaign&apos;s maximum reward per submission.
              </p>
            ) : null}
            {formPreview?.belowThreshold ? (
              <p className="text-xs leading-4 text-amber">
                Below the campaign&apos;s minimum, so approval would defer it rather than pay it.
              </p>
            ) : null}
          </div>
        ) : null}

        <label className="mt-3 block space-y-1.5">
          <span className="text-sm font-medium text-foreground">
            Where did you see this number? (required)
          </span>
          <textarea
            value={sourceNote}
            onChange={(event) => setSourceNote(event.target.value)}
            rows={3}
            maxLength={CLIP_LIMITS.sourceNoteMax}
            placeholder="e.g. Creator studio insights, 12 October, Instagram reach tab."
            aria-required="true"
            aria-invalid={viewsForm.errors.source_note !== undefined}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-5 text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <span className="flex items-baseline justify-between gap-3">
            {viewsForm.errors.source_note ? (
              <span className="text-xs leading-4 text-danger" role="alert">
                {viewsForm.errors.source_note}
              </span>
            ) : (
              <span className="text-xs leading-4 text-muted">The creator can read this in the clip&apos;s history.</span>
            )}
            <span className="shrink-0 text-xs leading-4 text-muted">
              {clipSourceNoteLength(sourceNote)}/{CLIP_LIMITS.sourceNoteMax}
            </span>
          </span>
        </label>

        {checklistWarning ? (
          <p className="mt-3 text-xs leading-4 text-amber" role="status">
            {checklistWarning}
          </p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        isOpen={approveDialogOpen}
        onOpenChange={(open) => {
          if (!open && !approve.isPending) closeApproveDialog()
        }}
        title="Approve and credit this clip?"
        description={
          <>
            <p>
              This credits the creator&apos;s earnings as <strong>LOCKED</strong> until they stop the campaign or
              you close it. The amount below is computed by the server from the recorded views and this
              campaign&apos;s rate — one ledger row, committed against the campaign budget.
            </p>
            <p className="mt-2 text-sm text-muted">
              Your eight approval checks are recorded with the decision and cannot be edited afterwards.
            </p>
          </>
        }
        confirmLabel="Approve and credit"
        isPending={approve.isPending}
        confirmDisabled={
          !approvalChecklistComplete(approvalChecklist) ||
          approve.previewPending ||
          approve.dryRun?.would_succeed !== true
        }
        onConfirm={() => {
          void approve
            .run({
              clipId: clip.id,
              verification: approvalVerificationPayload(approvalChecklist),
              checklist,
            })
            .then((outcome) => {
              // Both success forms settle the dialog. Cancelled and failed
              // leave it open with the message inside, next to the figures.
              if (outcome === 'approved' || outcome === 'already_approved') closeApproveDialog()
            })
        }}
      >
        {approve.previewError ? (
          <ErrorState
            title="We couldn't preview this approval"
            description={approve.previewError.message}
            className="mb-3 px-4 py-5 shadow-none"
          />
        ) : null}
        {approve.error ? (
          <ErrorState
            title="We couldn't approve this clip"
            description={approve.error.message}
            className="mb-3 px-4 py-5 shadow-none"
          />
        ) : null}

        {approve.previewPending ? (
          <p role="status" className="text-sm leading-5 text-muted">
            Checking the figures and the campaign budget…
          </p>
        ) : approve.dryRun ? (
          <div className="space-y-2 rounded-xl border border-border bg-surface px-3 py-2.5">
            {approve.dryRun.would_succeed && approve.dryRun.amount != null ? (
              <p className="text-sm leading-5 text-foreground">
                <Amount value={approve.dryRun.amount} /> will be credited
                {approve.dryRun.budget_remaining_after != null ? (
                  <span className="ml-1.5 text-xs text-muted">
                    leaving {formatInr(approve.dryRun.budget_remaining_after)} of campaign budget
                  </span>
                ) : null}
              </p>
            ) : null}
            {!approve.dryRun.would_succeed ? (
              <p className="text-xs leading-4 text-amber" role="status">
                {approvalBlockedMessage(approve.dryRun.blocked_reason) ??
                  'This approval cannot go through right now.'}
                {approve.dryRun.amount != null ? (
                  <>
                    {' '}
                    The figures it would pay: <Amount value={approve.dryRun.amount} />.
                  </>
                ) : null}
              </p>
            ) : null}
            {approve.dryRun.capped ? (
              <p className="text-xs leading-4 text-muted">
                Capped at the campaign&apos;s maximum reward per submission.
              </p>
            ) : null}
          </div>
        ) : null}

        {approvalChecklistComplete(approvalChecklist) && approve.dryRun?.would_succeed ? (
          <p className="mt-3 text-xs leading-4 text-muted">
            You will be asked for your PIN once if this session does not already hold one.
          </p>
        ) : null}
      </ConfirmDialog>
    </>
  )
}
