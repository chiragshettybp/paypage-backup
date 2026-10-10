import { ArrowLeft, Video } from 'lucide-react'
import { Link as RouterLink } from 'react-router-dom'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { formatDate, formatDateTime } from '../../../lib/format'
import { safeHref } from '../../../lib/safeUrl'
import { useClipHistory, useMyClips } from '../hooks/useMyClips'
import { clipPlatformLabel, clipRejectionReasonCopy } from '../lib/clipMeta'
import type { ClipMyClipRow } from '../lib/types'
import { ClipClipStatusPill } from './ClipStatusPill'
import { ClipCodeBadge } from './ClipCodeBadge'
import { ClipReviewTrail, ClipLapseNote } from './ClipReviewTrail'
import { ClipRewardPreview } from './ClipRewardPreview'

interface ClipSubmissionDetailViewProps {
  clipId: string
  /** Closes the detail screen, returning to the tab the creator came from. */
  onBack: () => void
}

/**
 * The submission detail screen (docs §9) at /dashboard?view=clips&clip=<uuid>.
 *
 * The clip list is the primary source — it is the creator's own projection of
 * their submissions (and a creator cannot read anyone else's), so a clip id that
 * is absent from it is a not-found, whatever the history RPC says. The history
 * RPC then supplies only what the list does not carry: the append-only review
 * trail. A history failure therefore degrades to a retryable timeline, never to
 * a blank page — the clip facts around it are already known.
 *
 * Views and money stay server-sourced: valid_views is the admin-recorded count
 * and ClipRewardPreview derives its preview from the row's stored rate fields.
 */
export function ClipSubmissionDetailView({ clipId, onBack }: ClipSubmissionDetailViewProps) {
  const clipsQuery = useMyClips()
  const history = useClipHistory(clipId)

  if (clipsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <ListSkeleton rows={3} />
      </div>
    )
  }

  if (clipsQuery.isError) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <ErrorState
          title="We couldn't load this submission"
          description="We couldn't reach your videos. Check your connection and try again."
          isRetrying={clipsQuery.isFetching}
          onRetry={() => void clipsQuery.refetch()}
        />
      </div>
    )
  }

  const clip =
    clipsQuery.data?.find((row: ClipMyClipRow) => row.id === clipId) ?? null

  if (!clip) {
    return (
      <div className="space-y-4">
        <BackBar onBack={onBack} />
        <EmptyState
          icon={Video}
          title="This submission isn't available"
          description={`${
            history.isError
              ? "We couldn't load it and it isn't in your video list."
              : "It may have been removed, or the link is out of date."
          }`}
        />
      </div>
    )
  }

  const rejectionCopy = clip.status === 'rejected' ? clipRejectionReasonCopy(clip.rejection_reason) : null

  return (
    <div className="space-y-6">
      <BackBar onBack={onBack} />

      <article
        aria-labelledby="clip-detail-title"
        className="space-y-5 rounded-2xl border border-border bg-surface p-4 sm:p-6"
      >
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <ClipClipStatusPill status={clip.status} />
            <span className="text-xs leading-4 text-muted">
              {clipPlatformLabel(clip.platform)} · submitted {formatDateTime(clip.submitted_at)}
            </span>
          </div>
          <h1 id="clip-detail-title" className="text-2xl font-semibold leading-7 text-foreground">
            {clip.campaign_title}
          </h1>
          <RouterLink
            to={`/dashboard?view=clips&campaign=${clip.campaign_id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            View this campaign
          </RouterLink>
        </header>

        {rejectionCopy ? (
          <p className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm leading-5 text-danger">
            {rejectionCopy}
          </p>
        ) : null}
        {clip.status === 'lapsed' ? <ClipLapseNote /> : null}

        <section aria-labelledby="clip-detail-video" className="space-y-3 border-t border-separator pt-4">
          <h2 id="clip-detail-video" className="text-sm font-semibold leading-5 text-foreground">
            Your video
          </h2>
          <a
            href={safeHref(clip.canonical_url)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm leading-5 text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Watch your video
          </a>
          <div className="flex flex-wrap items-center gap-3">
            <ClipCodeBadge code={clip.clip_code_snapshot} size="lg" />
            <p className="text-xs leading-4 text-muted">
              Code recorded against this video when you submitted it.
            </p>
          </div>
        </section>

        <section aria-labelledby="clip-detail-verification" className="space-y-3 border-t border-separator pt-4">
          <h2 id="clip-detail-verification" className="text-sm font-semibold leading-5 text-foreground">
            Verification and reward
          </h2>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Valid views</dt>
              <dd className="text-sm leading-5 text-foreground">
                {clip.valid_views == null
                  ? 'Not counted yet'
                  : clip.valid_views.toLocaleString('en-IN')}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Review status</dt>
              <dd className="text-sm leading-5 text-foreground">
                {clip.is_claimed
                  ? `Claimed by a reviewer${
                      clip.review_started_at ? ` since ${formatDateTime(clip.review_started_at)}` : ''
                    }`
                  : clip.reviewed_at
                    ? `Reviewed ${formatDate(clip.reviewed_at)}`
                    : 'Waiting for a reviewer'}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs leading-4 text-muted">Reward</dt>
              <dd>
                <ClipRewardPreview clip={clip} />
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="clip-detail-history" className="space-y-3 border-t border-separator pt-4">
          <h2 id="clip-detail-history" className="text-sm font-semibold leading-5 text-foreground">
            Review history
          </h2>
          <div className="rounded-xl border border-border bg-surface-secondary">
            <ClipReviewTrail
              reviews={history.data?.reviews ?? []}
              isLoading={history.isLoading}
              isError={history.isError}
              onRetry={() => void history.refetch()}
            />
          </div>
        </section>
      </article>
    </div>
  )
}

/** Back to the list as it was: same tab, same filters (URL state is untouched). */
function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to clips
    </button>
  )
}

