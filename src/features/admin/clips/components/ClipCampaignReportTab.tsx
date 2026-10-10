import { Amount } from '../../../../components/ui/Amount'
import { DataTable } from '../../../../components/admin/DataTable'
import { EmptyState } from '../../../../components/ui/EmptyState'
import { ClipBudgetBar } from '../../../clips/components/ClipBudgetBar'
import { ClipStatusPill } from '../../../clips/components/ClipStatusPill'
import { clipPlatformLabel } from '../../../clips/lib/clipMeta'
import { formatDateTime } from '../../../../lib/format'
import { committedShare, funnelConversion, funnelRejectionShare } from '../lib/campaignReport'
import type { AdminClipCampaignReport } from '../../lib/types'
import type { ClipPlatform } from '../../../../lib/types'

interface ClipCampaignReportTabProps {
  report: AdminClipCampaignReport
  campaignId: string
}

/**
 * The campaign Report tab (Phase 10): money, funnel, rate, per-platform and
 * per-participant money in one server-computed snapshot.
 *
 * Nothing here is summed client-side: every figure is the report RPC's, which
 * reads `clip_rewards` (never `clips.valid_views`). Pending liability is the
 * locked rewards - labelled "committed, not yet withdrawable", never
 * "payable" or "owed", because it is neither a third-party liability nor yet
 * available to the creator. The generated-at line marks the snapshot's age.
 */
export function ClipCampaignReportTab({ report, campaignId }: ClipCampaignReportTabProps) {
  const { campaign, funnel, platforms, participants, generated_at } = report
  const share = committedShare(campaign.budget_committed, campaign.budget_total)
  const approvedRate = funnelConversion(funnel.approved, funnel.submitted)
  const rejectedRate = funnelRejectionShare(funnel.rejected, funnel.submitted)
  const empty = funnel.submitted === 0 && participants.length === 0

  return (
    <div className="space-y-6" data-campaign-report={campaignId}>
      <section aria-label="Campaign money">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Money</h3>
        <div className="mt-2">
          <ClipBudgetBar committed={campaign.budget_committed} total={campaign.budget_total} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
          <dt className="text-muted">Reward totals</dt>
          <dd className="text-right font-semibold tabular-nums">
            <Amount value={campaign.reward_totals} />
          </dd>
          <dt className="text-muted">Committed of budget</dt>
          <dd className="text-right tabular-nums">
            {share.toFixed(1)}% · <Amount value={campaign.budget_committed} /> of{' '}
            <Amount value={campaign.budget_total} />
          </dd>
          <dt className="text-muted">Unspent budget</dt>
          <dd className="text-right font-semibold tabular-nums">
            <Amount value={campaign.budget_remaining} />
          </dd>
          <dt className="text-muted">Pending liability</dt>
          <dd className="text-right tabular-nums">
            <Amount value={campaign.pending_liability} tone={campaign.pending_liability ? 'default' : 'muted'} />
          </dd>
          <dd className="col-span-2 text-right text-xs leading-4 text-muted">
            Committed, not yet withdrawable — locked until the creator stops or the campaign closes.
          </dd>
          <dt className="text-muted">Views counted</dt>
          <dd className="text-right tabular-nums">{Number(campaign.views_total).toLocaleString()}</dd>
          <dt className="text-muted">Rewarded clips</dt>
          <dd className="text-right tabular-nums">
            {Number(campaign.rewarded_clips_count).toLocaleString()}
          </dd>
          <dt className="text-muted">Average reward per clip</dt>
          <dd className="text-right tabular-nums">
            <Amount value={campaign.avg_reward_per_clip} />
          </dd>
        </dl>
      </section>

      <section aria-label="Payout rate">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Payout rate</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
          <dt className="text-muted">Offered per 1,000 views</dt>
          <dd className="text-right tabular-nums">
            <Amount value={campaign.offered_rate} />
          </dd>
          <dt className="text-muted">Achieved spend per 1,000 views</dt>
          <dd className="text-right tabular-nums">
            <Amount value={campaign.spend_per_1k} />
          </dd>
          <dd className="col-span-2 text-right text-xs leading-4 text-muted">
            The achieved figure drifts from the offer whenever caps or thresholds applied.
          </dd>
        </dl>
      </section>

      <section aria-label="Submission funnel">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Funnel</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
          <dt className="text-muted">Submitted</dt>
          <dd className="text-right tabular-nums">{Number(funnel.submitted).toLocaleString()}</dd>
          <dt className="text-muted">Approved</dt>
          <dd className="text-right tabular-nums">
            {Number(funnel.approved).toLocaleString()} · {approvedRate.toFixed(1)}%
          </dd>
          <dt className="text-muted">Rejected</dt>
          <dd className="text-right tabular-nums">
            {Number(funnel.rejected).toLocaleString()} · {rejectedRate.toFixed(1)}%
          </dd>
        </dl>
      </section>

      <section aria-label="Per-platform breakdown">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Per platform</h3>
        {platforms.length === 0 ? (
          <p className="mt-2 text-sm leading-5 text-muted">No clips submitted yet.</p>
        ) : (
          <div className="mt-2">
            <DataTable
              columns={[
                { key: 'platform', header: 'Platform', render: (row) => clipPlatformLabel(row.platform as ClipPlatform) },
                { key: 'clips', header: 'Clips', align: 'right', render: (row) => Number(row.clips).toLocaleString() },
                { key: 'views', header: 'Views', align: 'right', render: (row) => Number(row.views).toLocaleString() },
              ]}
              rows={platforms}
              rowKey={(row) => row.platform}
              ariaLabel={`Per-platform clips for campaign ${campaignId}`}
            />
          </div>
        )}
      </section>

      <section aria-label="Per-participant money">
        <h3 className="text-sm font-semibold leading-5 text-foreground">Per participant</h3>
        {participants.length === 0 ? (
          <EmptyState
            title="No creators have joined this campaign yet"
            description="Once a creator joins, their clips, views and earnings appear here per creator."
          />
        ) : (
          <div className="mt-2">
            <DataTable
              columns={[
                { key: 'creator', header: 'Creator', render: (row) => <span className="font-medium">{row.creator_name}</span> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row) => <ClipStatusPill status={row.status} campaignStatus={campaign.status} />,
                },
                { key: 'clips', header: 'Clips', align: 'right', render: (row) => Number(row.clips).toLocaleString() },
                { key: 'views', header: 'Views', align: 'right', render: (row) => Number(row.views).toLocaleString() },
                { key: 'earned', header: 'Earned', align: 'right', render: (row) => <Amount value={row.earned} /> },
                {
                  key: 'locked',
                  header: 'Locked',
                  align: 'right',
                  render: (row) => <Amount value={row.locked} tone={row.locked ? 'default' : 'muted'} />,
                },
                { key: 'unlocked', header: 'Unlocked', align: 'right', render: (row) => <Amount value={row.unlocked} /> },
              ]}
              rows={participants}
              rowKey={(row) => row.creator_id}
              ariaLabel={`Per-participant money for campaign ${campaignId}`}
            />
          </div>
        )}
      </section>

      {empty ? (
        <EmptyState
          title="No clips submitted yet"
          description="This report fills in once creators submit videos against this campaign."
        />
      ) : null}

      <p className="text-xs tabular-nums text-muted">Report generated at {formatDateTime(generated_at)}.</p>
    </div>
  )
}
