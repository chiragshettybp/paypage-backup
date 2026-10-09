import { Amount } from '../../../components/ui/Amount'
import { InlineLoader } from '../../../components/ui/LoadingState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { formatDateTime } from '../../../lib/format'
import {
  CLIP_AWAITING_REVIEW_COPY,
  CLIP_LAPSE_COPY,
  clipRejectionReasonCopy,
  CLIP_REVIEW_ACTION_LABELS,
} from '../lib/clipMeta'
import type { ClipReviewTrailRow } from '../lib/types'

/**
 * The verification trail for one clip (docs §9).
 *
 * Phase 4 always renders the EMPTY state, because nothing writes clip_reviews
 * until the Phase 5 admin queue exists. That is stated plainly rather than
 * rendered as a broken list: a creator who was told "we verify every submission
 * manually" and then saw an empty panel needed to be told what that meant and
 * roughly how long it takes.
 *
 * The shape is already fixed to Phase 5's `clip_reviews.action` values, so the
 * first real review renders without a migration or a rewrite.
 */
export function ClipReviewTrail({
  reviews,
  isLoading,
  isError,
  onRetry,
}: {
  reviews: ClipReviewTrailRow[]
  isLoading: boolean
  isError: boolean
  onRetry?: () => void
}) {
  if (isLoading) {
    return (
      <div className="px-4 py-3">
        <InlineLoader label="Loading the review trail" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="px-4 py-3">
        <ErrorState title="We couldn't load the review history" onRetry={onRetry} />
      </div>
    )
  }

  if (reviews.length === 0) {
    return (
      <p className="px-4 py-3 text-sm leading-5 text-muted">{CLIP_AWAITING_REVIEW_COPY}</p>
    )
  }

  return (
    <ol className="space-y-3 px-4 py-3">
      {reviews.map((review) => (
        <li key={review.id} className="border-l-2 border-border pl-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm font-medium leading-5 text-foreground">
              {CLIP_REVIEW_ACTION_LABELS[review.action] ?? review.action}
            </p>
            <p className="text-xs leading-4 text-muted">{formatDateTime(review.created_at)}</p>
          </div>

          <p className="mt-0.5 text-xs leading-4 text-muted">
            by {review.admin_username ?? 'PayPage'}
          </p>

          {review.action === 'set_views' ? (
            <p className="mt-1 text-xs leading-4 text-foreground">
              Views {review.valid_views_before ?? '—'} → {review.valid_views_after ?? '—'}
            </p>
          ) : null}

          {review.rejection_reason ? (
            <p className="mt-1 text-xs leading-4 text-foreground">
              {clipRejectionReasonCopy(review.rejection_reason)}
            </p>
          ) : null}

          {review.note ? (
            <p className="mt-1 whitespace-pre-line text-xs leading-4 text-muted">
              &ldquo;{review.note}&rdquo;
            </p>
          ) : null}

          {review.reward_amount != null ? (
            <p className="mt-1 text-xs leading-4 text-foreground">
              Reward <Amount value={review.reward_amount} />
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

/** The reason a clip ended without being rejected, rendered beside a lapsed row. */
export function ClipLapseNote() {
  return <p className="mt-1 text-xs leading-4 text-muted">{CLIP_LAPSE_COPY}</p>
}
