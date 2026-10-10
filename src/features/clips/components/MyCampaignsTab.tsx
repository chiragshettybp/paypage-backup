import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Lock, Megaphone, PauseCircle, Video } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { formatDate, formatDateTime } from '../../../lib/format'
import { useClippedSummary, useMyClipCampaigns } from '../hooks/useBrowseClipCampaigns'
import { clipParticipationMoney, type ClipParticipationMoney } from '../lib/clippedSummary'
import { clipPlatformSummary } from '../lib/clipMeta'
import type { ClipMyCampaignRow } from '../lib/types'
import { ClipBudgetBar } from './ClipBudgetBar'
import { ClipCodeBadge } from './ClipCodeBadge'
import { ClipStatusPill } from './ClipStatusPill'
import { ClipStopDialog } from './ClipStopDialog'

/** Clip counts by status, in review order, skipping the zeroes. */
function clipBreakdown(row: ClipMyCampaignRow): string {
  const parts = [
    { label: 'pending', value: row.pending_clips },
    { label: 'in review', value: row.under_review_clips },
    { label: 'deferred', value: row.deferred_clips },
    { label: 'approved', value: row.approved_clips },
    { label: 'rejected', value: row.rejected_clips },
    { label: 'lapsed', value: row.lapsed_clips },
  ].filter((part) => part.value > 0)
  return parts.length
    ? parts.map((part) => `${part.value} ${part.label}`).join(' · ')
    : 'No clips yet'
}

/**
 * My-campaigns tab (docs §4/§9/§10). One card per participation, showing the
 * code, the status pill, clip counts by status, real money, and — since Phase 8
 * — a live Stop Campaign flow.
 *
 * The money cell is the server-sourced per-participation split from
 * `creator_clipped_summary`, never a client sum: earned / locked / unlocked are
 * exactly the migration's projection, so a stopped campaign visibly moves its
 * figure from Locked to Unlocked.
 */
export function MyCampaignsTab() {
  const list = useMyClipCampaigns()
  const summary = useClippedSummary()
  const [stopTarget, setStopTarget] = useState<ClipMyCampaignRow | null>(null)
  const [stopPending, setStopPending] = useState(false)

  const campaigns = list.data ?? []
  // The dialog owns the mutation now; the row still pends its own button while
  // that row's stop is in flight.
  const stopPendingId = stopPending ? stopTarget?.participation_id ?? null : null

  if (list.isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }, (_, index) => (
          <ListSkeleton key={index} />
        ))}
      </div>
    )
  }

  if (list.isError) {
    return (
      <ErrorState
        title="We couldn't load your campaigns"
        description="We couldn't reach your participations. Check your connection and try again."
        isRetrying={list.isFetching}
        onRetry={() => void list.refetch()}
      />
    )
  }

  if (campaigns.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title="You haven't joined a campaign yet"
        description="Browse and join one to get your 6-digit code."
        action={
          <Link
            to="/dashboard?view=clips&tab=browse"
            className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Megaphone className="mr-2 size-4" aria-hidden="true" />
            Browse campaigns
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-4">
      {campaigns.map((row: ClipMyCampaignRow) => (
        <MyCampaignCard
          key={row.participation_id}
          row={row}
          money={clipParticipationMoney(summary.data, row.participation_id)}
          stopPending={stopPendingId === row.participation_id}
          onStop={() => setStopTarget(row)}
        />
      ))}

      <ClipStopDialog
        row={stopTarget}
        onClose={() => setStopTarget(null)}
        onPendingChange={setStopPending}
      />
    </div>
  )
}

function MyCampaignCard({
  row,
  money,
  stopPending,
  onStop,
}: {
  row: ClipMyCampaignRow
  money: ClipParticipationMoney
  stopPending: boolean
  onStop: () => void
}) {
  const canStop = row.participation_status === 'active' && row.campaign_status !== 'closed'

  return (
    <article
      className="space-y-4 rounded-xl border border-border bg-surface p-4"
      data-campaign-id={row.campaign_id}
      data-participation-id={row.participation_id}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {row.banner_url ? (
            <img
              src={row.banner_url}
              alt=""
              className="size-16 shrink-0 rounded-lg border border-border object-cover"
            />
          ) : (
            <div className="flex size-16 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-secondary">
              <Video className="size-6 text-muted" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-semibold leading-6 text-foreground">
              <Link
                to={`/dashboard?view=clips&campaign=${row.campaign_id}`}
                className="rounded underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {row.title}
              </Link>
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs leading-4 text-muted">
              <ClipStatusPill status={row.participation_status} campaignStatus={row.campaign_status} />
              <span>{clipPlatformSummary(row.platforms)}</span>
              <span className="flex items-baseline gap-1">
                <Amount value={row.payout_per_1k_views} className="font-medium text-foreground" />
                <span>per 1K views</span>
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm leading-5 text-muted">{row.description}</p>
          </div>
        </div>

        <div className="shrink-0">
          <ClipCodeBadge code={row.clip_code} size="lg" />
          {row.code_rotated_at ? (
            <p className="mt-1 text-right text-xs leading-4 text-muted">
              Rotated {formatDate(row.code_rotated_at)}
            </p>
          ) : null}
        </div>
      </div>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Joined</dt>
          <dd className="text-sm leading-5 text-foreground">{formatDate(row.joined_at)}</dd>
          {row.stopped_at ? (
            <dd className="text-xs leading-4 text-muted">
              Stopped {formatDate(row.stopped_at)}
              {row.stop_reason ? ` — ${row.stop_reason}` : ''}
            </dd>
          ) : null}
        </div>

        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Budget</dt>
          <dd>
            <ClipBudgetBar committed={row.budget_committed} total={row.budget_total} />
          </dd>
        </div>

        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Clips</dt>
          <dd className="text-sm font-medium leading-5 text-foreground">{row.clip_count}</dd>
          <dd className="text-xs leading-4 text-muted">{clipBreakdown(row)}</dd>
        </div>

        {/*
          Server-sourced money (creator_clipped_summary) — never a client sum.
          Locked is rendered muted with a lock glyph because it cannot leave,
          and the released figure reads "Available to withdraw" since Phase 9
          made that literally true.
        */}
        <div className="space-y-1">
          <dt className="text-xs leading-4 text-muted">Earned / Locked / Available to withdraw</dt>
          <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm leading-5">
            <Amount value={money.earned} />
            <span className="flex items-center gap-1 text-muted">
              <Lock className="size-3" aria-hidden="true" />
              <Amount value={money.locked} tone="muted" />
            </span>
            <Amount value={money.unlocked} tone={money.unlocked > 0 ? 'positive' : 'muted'} />
          </dd>
          <dd className="text-xs leading-4 text-muted">
            {money.locked > 0 || money.earned > 0
              ? 'Approved rewards for this campaign'
              : 'No rewards approved yet'}
          </dd>
        </div>
      </dl>

      <div className="space-y-1 border-t border-separator pt-3 text-xs leading-4 text-muted">
        <p>
          <span className="font-medium text-foreground">Requirements:</span>{' '}
          {row.max_clips_per_creator ? `up to ${row.max_clips_per_creator} clips per creator` : 'no clip limit'}
          {row.min_reward_threshold ? (
            <>
              {' · '}
              <Amount value={row.min_reward_threshold} /> minimum reward threshold
            </>
          ) : null}
          {row.max_reward_per_submission ? (
            <>
              {' · '}up to <Amount value={row.max_reward_per_submission} /> per clip
            </>
          ) : null}
          {' · '}
          {row.ends_at ? `ends ${formatDate(row.ends_at)}` : 'no end date'}
        </p>
        <p>Code issued {formatDateTime(row.joined_at)}; it must appear in your published caption or description.</p>
      </div>

      {canStop ? (
        <button
          type="button"
          onClick={onStop}
          disabled={stopPending}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-secondary px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60"
        >
          <PauseCircle className="size-4" aria-hidden="true" />
          {stopPending ? 'Leaving…' : 'Leave campaign'}
        </button>
      ) : null}
    </article>
  )
}
