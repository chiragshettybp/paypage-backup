import { Amount } from '../../../../components/ui/Amount'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { DataTable } from '../../../../components/admin/DataTable'
import { ClipStatusPill } from '../../../clips/components/ClipStatusPill'
import { useAdminCreatorClips } from '../hooks/useAdminCreators'

/**
 * The Clipping section of the admin creator profile (Phase 10): campaigns
 * joined, clips by status, earned / locked / unlocked, and the per-campaign
 * money table.
 *
 * Every figure comes from `creator_clipped_summary` — the same server-shaped
 * payload the creator's own earnings header reads — so the admin and the
 * creator can never disagree about a rupee. A creator with no clipping
 * history renders as a plain statement, never a row of zeros, and a section
 * failure never blanks the rest of the profile.
 */
export function CreatorClipsSection({ creatorId }: { creatorId: string }) {
  const clips = useAdminCreatorClips(creatorId)
  const summary = clips.data ?? null

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5 shadow-sm"
      aria-label="Clipping activity"
    >
      <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Clipping</h2>
      {clips.isLoading ? (
        <div className="mt-3">
          <ListSkeleton rows={3} />
        </div>
      ) : clips.isError || !summary ? (
        <div className="mt-3">
          <ErrorState
            title="We couldn't load clipping activity"
            description="Something went wrong while fetching this creator's campaign earnings. The rest of the profile is unaffected."
            isRetrying={clips.isFetching}
            onRetry={() => void clips.refetch()}
          />
        </div>
      ) : (summary.campaigns_joined ?? 0) === 0 ? (
        <p className="mt-3 text-sm leading-5 text-muted">
          This creator has not joined any clipping campaign.
        </p>
      ) : (
        <div className="mt-3 space-y-4">
          <dl className="grid gap-x-8 gap-y-2.5 text-sm leading-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Campaigns joined</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                {Number(summary.campaigns_joined ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Clips submitted</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                {Number(summary.clips_submitted ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Approved / rejected</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                {Number(summary.clips_approved ?? 0).toLocaleString()} /{' '}
                {Number(summary.clips_rejected ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Awaiting review</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                {Number(summary.pending_clips ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Earned</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                <Amount value={summary.earned_total ?? summary.total_earned ?? 0} />
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Locked</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                <Amount value={summary.locked_total ?? 0} />
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Unlocked</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                <Amount value={summary.unlocked_total ?? 0} />
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-muted">Available to withdraw</dt>
              <dd className="min-w-0 text-right font-medium tabular-nums text-foreground">
                <Amount value={summary.spendable_balance ?? 0} />
              </dd>
            </div>
          </dl>
          <DataTable
            columns={[
              { key: 'campaign', header: 'Campaign', render: (row) => <span className="font-medium">{row.title}</span> },
              {
                key: 'status',
                header: 'Status',
                render: (row) => (
                  <ClipStatusPill status={row.participation_status} campaignStatus={row.campaign_status} />
                ),
              },
              { key: 'clips', header: 'Clips', align: 'right', render: (row) => Number(row.clip_count).toLocaleString() },
              { key: 'earned', header: 'Earned', align: 'right', render: (row) => <Amount value={row.earned} /> },
              {
                key: 'locked',
                header: 'Locked',
                align: 'right',
                render: (row) => <Amount value={row.locked} tone={row.locked ? 'default' : 'muted'} />,
              },
              { key: 'unlocked', header: 'Unlocked', align: 'right', render: (row) => <Amount value={row.unlocked} /> },
            ]}
            rows={summary.campaigns ?? []}
            rowKey={(row) => row.participation_id}
            ariaLabel={`Clipping campaigns for creator ${creatorId}`}
          />
        </div>
      )}
    </section>
  )
}
