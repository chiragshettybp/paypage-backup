import { useCallback, useState } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { Button, Link } from '@heroui/react'
import { ChevronDown, ExternalLink, FileText } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { formatDateTime } from '../../../lib/format'
import { safeHref } from '../../../lib/safeUrl'
import { cn } from '../../../lib/utils'
import { useClipHistory } from '../hooks/useMyClips'
import {
  clipPlatformLabel,
  clipRejectionReasonCopy,
  CLIP_NO_SUBMISSIONS_COPY,
} from '../lib/clipMeta'
import { ClipClipStatusPill } from './ClipStatusPill'
import { ClipLapseNote, ClipReviewTrail } from './ClipReviewTrail'
import { ClipRewardPreview } from './ClipRewardPreview'
import type { ClipMyClipRow } from '../lib/types'

/**
 * The creator's submission list (docs §9).
 *
 * Responsive strategy: at 390px this is a STACKED CARD, not a horizontally
 * scrolling table. A six-column table at 390px either overflows or hides the
 * video link - and the video link is the only reason most creators come back to
 * this screen, so hiding it is not an option. Above `sm` the same nodes lay out
 * as a grid with aligned columns, which keeps the visual rhythm of a table
 * without paying for an actual `<table>`, whose expansion model cannot express
 * "one row grew and pushed everything down".
 *
 * Expansion uses aria-expanded + aria-controls on the toggle and a matching id
 * on the panel, per docs §12. Only the expanded row's history is fetched (see
 * useClipHistory), so opening a list of twenty submissions is one request, not
 * twenty.
 */
export function ClipSubmissionTable({
  clips,
  isLoading,
  isError,
  onRetry,
  detailHref = false,
}: {
  clips: ClipMyClipRow[]
  isLoading: boolean
  isError: boolean
  onRetry?: () => void
  /** Adds the "View details" link to each row, for hosts that reach the
   *  submission detail screen (docs §9's detail sub-screen). */
  detailHref?: boolean
}) {
  if (isLoading) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-4">
        <ListSkeleton rows={4} />
      </div>
    )
  }

  if (isError) {
    return <ErrorState title="We couldn't load your videos" onRetry={onRetry} />
  }

  if (clips.length === 0) {
    return (
      <EmptyState
        icon={ExternalLink}
        title="No videos submitted yet"
        description={CLIP_NO_SUBMISSIONS_COPY}
        className="rounded-2xl border border-border bg-surface"
      />
    )
  }

  return (
    <ul className="space-y-3">
      {clips.map((clip) => (
        <ClipRow key={clip.id} clip={clip} detailHref={detailHref} />
      ))}
    </ul>
  )
}

function ClipRow({ clip, detailHref }: { clip: ClipMyClipRow; detailHref: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const toggle = useCallback(() => setExpanded((open) => !open), [])

  // The panel id is derived from the clip id so it is stable and unique without
  // a useId, and the two ids cannot drift apart the way two useId calls would.
  const panelId = `clip-trail-${clip.id}`
  const isRejected = clip.status === 'rejected'
  const isLapsed = clip.status === 'lapsed'

  return (
    <li className="overflow-hidden rounded-2xl border border-border bg-surface">
      {/* Stacks on mobile, becomes a 4-column grid at sm and up. */}
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium leading-5 text-foreground">{clip.campaign_title}</p>
          <p className="mt-0.5 text-xs leading-4 text-muted">
            {clipPlatformLabel(clip.platform)} · submitted {formatDateTime(clip.submitted_at)}
          </p>

          {clip.is_claimed ? (
            <p className="mt-1 text-xs leading-4 text-muted">
              Claimed by a reviewer{clip.review_started_at ? ` since ${formatDateTime(clip.review_started_at)}` : ''}.
            </p>
          ) : null}

          {isRejected && clip.rejection_reason ? (
            // The enum code is for admins. The creator gets the same sentence the
            // expanded trail shows, so the reason is readable before expanding.
            <p className="mt-1 text-xs leading-4 text-danger">
              {clipRejectionReasonCopy(clip.rejection_reason)}
            </p>
          ) : null}
          {isLapsed ? <ClipLapseNote /> : null}
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <ClipClipStatusPill status={clip.status} />
          {/*
            The platform's own figure, recorded by an admin in Phase 6. It is
            shown as a count, never as money - the money claim is ClipRewardPreview's
            job and it stays a preview until Phase 7 credits it.
          */}
          <p className="text-xs leading-4 text-muted">
            {clip.valid_views == null ? (
              'Valid views not counted yet'
            ) : (
              <>
                <span className="font-medium text-foreground">
                  {clip.valid_views.toLocaleString('en-IN')}
                </span>{' '}
                valid views recorded
              </>
            )}
          </p>
          <ClipRewardPreview clip={clip} />
        </div>

        {/*
          Full-width at 390px so the whole strip is the tap target. On desktop it
          shrinks to the link text, because stretching a link across half a
          screen invites mis-clicks on the row.

          Not disabled for a rejected or lapsed clip: a creator's first question
          after a rejection is "which video?", so the link must keep working.
        */}
        <div className="col-span-full flex flex-wrap gap-2 sm:col-span-2">
          <Link
            href={safeHref(clip.canonical_url)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 flex-1 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm leading-5 hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:w-auto sm:flex-none"
          >
            View video
            <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
          {detailHref ? (
            <RouterLink
              to={`/dashboard?view=clips&clip=${clip.id}`}
              className="inline-flex min-h-11 flex-1 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm leading-5 hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:w-auto sm:flex-none"
            >
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              View details
            </RouterLink>
          ) : null}
        </div>
      </div>

      {/*
        aria-expanded + aria-controls pair the toggle to the panel. The panel is
        unmounted when collapsed, and the history query is only enabled while
        open, so a collapsed panel costs nothing and fetches nothing.
      */}
      <Button
        variant="ghost"
        onPress={toggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="w-full justify-between rounded-none border-t border-border px-3 py-3"
      >
        <span className="text-xs font-medium text-muted">
          {expanded ? 'Hide review history' : 'Show review history'}
        </span>
        <ChevronDown
          className={cn('size-4 text-muted transition-transform', expanded && 'rotate-180')}
          aria-hidden="true"
        />
      </Button>

      {expanded ? <ClipTrail clipId={clip.id} panelId={panelId} /> : null}
    </li>
  )
}

function ClipTrail({ clipId, panelId }: { clipId: string; panelId: string }) {
  const history = useClipHistory(clipId)

  return (
    <div id={panelId} className="border-t border-border bg-surface-secondary">
      <ClipReviewTrail
        reviews={history.data?.reviews ?? []}
        isLoading={history.isLoading}
        isError={history.isError}
        onRetry={() => void history.refetch()}
      />
    </div>
  )
}
