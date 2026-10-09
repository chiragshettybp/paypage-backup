import { Amount } from '../../../../components/ui/Amount'
import { ClipBudgetBar } from '../../../clips/components/ClipBudgetBar'
import { clipBudgetRemaining } from '../lib/campaignMeta'
import type { AdminClipCampaign, AdminClipCampaignBudget } from '../../lib/types'

interface ClipCampaignBudgetProps {
  campaign: AdminClipCampaign
  budget?: AdminClipCampaignBudget | null
}

/**
 * The campaign budget block for the campaign detail page. Every figure is
 * either the server's budget projection or the campaign row's own
 * server-computed columns - nothing here is summed client side, and a closed
 * campaign shows the settled totals the close RPC wrote.
 */
export function ClipCampaignBudget({ campaign, budget }: ClipCampaignBudgetProps) {
  return (
    <section aria-label="Budget breakdown">
      <ClipBudgetBar
        committed={budget?.committed ?? 0}
        total={budget?.total ?? campaign.budget_total}
        rateLocked={Boolean(budget?.rate_locked_at)}
      />
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
        <dt className="text-muted">Total budget</dt>
        <dd className="text-right font-semibold tabular-nums">
          <Amount value={budget?.total ?? campaign.budget_total} />
        </dd>
        <dt className="text-muted">Committed</dt>
        <dd className="text-right font-semibold tabular-nums">
          <Amount value={budget?.committed ?? 0} tone={budget?.committed ? 'default' : 'muted'} />
        </dd>
        <dt className="text-muted">Remaining</dt>
        <dd className="text-right font-semibold tabular-nums">
          <Amount value={clipBudgetRemaining(budget?.committed, budget?.total)} />
        </dd>
        <dt className="text-muted">Payout per 1,000 views</dt>
        <dd className="text-right tabular-nums">
          <Amount
            value={budget?.payout_per_1k_views ?? campaign.payout_per_1k_views}
            tone={budget?.rate_locked_at ? 'muted' : 'default'}
          />
        </dd>
        <dt className="text-muted">Minimum reward threshold</dt>
        <dd className="text-right tabular-nums">
          <Amount value={budget?.min_reward_threshold ?? campaign.min_reward_threshold} />
        </dd>
        <dt className="text-muted">Maximum reward per submission</dt>
        <dd className="text-right tabular-nums">
          <Amount value={budget?.max_reward_per_submission ?? campaign.max_reward_per_submission} />
        </dd>
      </dl>
      {campaign.status === 'closed' ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-separator pt-4 text-sm leading-5">
          <dt className="text-muted">Rewards paid out</dt>
          <dd className="text-right font-semibold tabular-nums">
            <Amount value={campaign.reward_totals ?? 0} />
          </dd>
          <dt className="text-muted">Views counted</dt>
          <dd className="text-right tabular-nums">
            {Number(campaign.views_total ?? 0).toLocaleString()}
          </dd>
          <dt className="text-muted">Rewarded clips</dt>
          <dd className="text-right tabular-nums">
            {Number(campaign.rewarded_clips_count ?? 0).toLocaleString()}
          </dd>
        </dl>
      ) : null}
    </section>
  )
}
