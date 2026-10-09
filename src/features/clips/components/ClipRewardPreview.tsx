import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { clipRewardPreview, CLIP_REWARD_PREVIEW_LABEL, CLIP_REWARD_PREVIEW_PENDING } from '../lib/rewardPreview'
import type { ClipMyClipRow } from '../lib/types'

/**
 * The reward column (docs §12).
 *
 * Three things this component must never do, and why:
 *
 *  - show a number while there are no views. Phase 4 cannot have a view count,
 *    so it renders CLIP_REWARD_PREVIEW_PENDING rather than a fabricated ₹0.00,
 *    which would read as "this video earned nothing".
 *  - present itself as earned. The label is always rendered next to the figure
 *    and asserted in the component test, because an unlabelled preview is a
 *    money claim PayPage has not earned. Once Phase 7 has credited the reward
 *    the figure becomes the real amount, labelled as credited, priced at the
 *    rate SNAPSHOT at approval — never today's campaign rate — with the lock
 *    badge saying whether the money can leave yet. An unlocked reward reads
 *    "Available to withdraw" (Phase 9: the lock is now a withdrawal floor,
 *    so the creator's phrase is literally true), not the admin's
 *    "Unlocked" (deviation 14).
 *  - be the authority. Every input is a value the server produced; the maths is
 *    a display calculation and the real reward is computed in PostgreSQL when an
 *    admin approves.
 */
export function ClipRewardPreview({ clip }: { clip: ClipMyClipRow }) {
  if (clip.reward_amount != null) {
    const locked = clip.reward_status !== 'unlocked'
    return (
      <span className="inline-flex flex-col items-start gap-1">
        <span className="inline-flex flex-col items-start">
          <Amount value={clip.reward_amount} />
          <span className="text-[11px] leading-4 text-muted">
            {clip.reward_capped ? 'credited — cap applied' : 'credited'}
            {clip.reward_rate != null ? ` · ₹${clip.reward_rate} per 1k views` : ''}
          </span>
        </span>
        <StatusPill tone={locked ? 'amber' : 'green'} label={locked ? 'Locked' : 'Available to withdraw'} />
      </span>
    )
  }

  const preview = clipRewardPreview({
    validViews: clip.valid_views,
    payoutPer1kViews: clip.payout_per_1k_views,
    maxRewardPerSubmission: clip.max_reward_per_submission,
    minRewardThreshold: clip.min_reward_threshold,
  })

  if (!preview) {
    // clipRewardPreview answers null for two different facts: nobody has counted
    // the views yet (valid_views is still null), and the recorded count is a
    // verified zero. Calling a recorded 0 "not counted yet" would deny a number
    // an admin did deliberately record.
    return (
      <span className="inline-flex flex-col items-start">
        <span className="text-sm leading-5 text-muted">{CLIP_REWARD_PREVIEW_PENDING}</span>
        <span className="text-[11px] leading-4 text-muted">
          {clip.valid_views == null ? 'no views counted yet' : 'verified at 0 views'}
        </span>
      </span>
    )
  }

  return (
    <span className="inline-flex flex-col items-start">
      <Amount value={preview.amount} tone="muted" />
      <span className="text-[11px] leading-4 text-muted">
        {preview.capped ? `${CLIP_REWARD_PREVIEW_LABEL} — cap applied` : CLIP_REWARD_PREVIEW_LABEL}
      </span>
      {preview.belowThreshold ? (
        <span className="text-[11px] leading-4 text-muted">
          under this campaign&apos;s ₹{clip.min_reward_threshold} minimum
        </span>
      ) : null}
    </span>
  )
}
