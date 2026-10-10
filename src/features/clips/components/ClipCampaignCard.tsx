import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Calendar, Lock, Users, Video } from 'lucide-react'
import { Button } from '@heroui/react'
import { Amount } from '../../../components/ui/Amount'
import { formatDate } from '../../../lib/format'
import { clipJoinReasonLabel, clipPlatformLabel, committedFromRemaining } from '../lib/clipMeta'
import { placeholderGradient } from '../lib/placeholderGradient'
import { ClipBudgetBar } from './ClipBudgetBar'
import type { ClipCampaignBrowseRow, ClipJoinReason } from '../lib/types'

interface ClipCampaignCardProps {
  campaign: ClipCampaignBrowseRow
  onJoin: (campaignId: string) => void
  /** True only while THIS card's join is in flight. */
  isJoining?: boolean
}

/** Schedule / capacity badges, in the same order the server decides them. */
const REASON_BADGE: Record<ClipJoinReason, { icon: ReactNode; className: string }> = {
  already_joined: { icon: <Lock className="size-3" aria-hidden="true" />, className: 'text-accent' },
  starts_on: { icon: <Calendar className="size-3" aria-hidden="true" />, className: 'text-amber' },
  ended: { icon: <Lock className="size-3" aria-hidden="true" />, className: 'text-muted' },
  campaign_full: { icon: <Users className="size-3" aria-hidden="true" />, className: 'text-red' },
}

/**
 * Browse card (docs §4/§9). The Join button is driven entirely by the server's
 * can_join + reason_unavailable, and when it is disabled the reason is spelled
 * out underneath rather than replaced by a generic "Not available".
 */
export function ClipCampaignCard({ campaign, onJoin, isJoining = false }: ClipCampaignCardProps) {
  const { can_join: canJoin, reason_unavailable: reason } = campaign
  const committed = committedFromRemaining(campaign.budget_total, campaign.budget_remaining)

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-colors hover:shadow-md">
      <div className={`relative aspect-video w-full overflow-hidden ${placeholderGradient(campaign.id)}`}>
        {campaign.banner_url ? (
          <img
            src={campaign.banner_url}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition-opacity duration-[var(--motion-slow)]"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Video className="size-10 text-muted/50" aria-hidden="true" />
          </div>
        )}
        <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1">
          {campaign.platforms.map((platform) => (
            <span
              key={platform}
              className="inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium text-foreground backdrop-blur"
            >
              {clipPlatformLabel(platform)}
            </span>
          ))}
        </div>
        {reason ? (
          <span
            className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium backdrop-blur ${REASON_BADGE[reason].className}`}
          >
            {REASON_BADGE[reason].icon}
            {clipJoinReasonLabel(reason, campaign.starts_at)}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h3 className="line-clamp-2 font-semibold leading-6 text-foreground">
            <Link
              to={`/dashboard?view=clips&campaign=${campaign.id}`}
              className="rounded underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {campaign.title}
            </Link>
          </h3>
          <p className="line-clamp-2 text-sm leading-5 text-muted">{campaign.description}</p>
        </div>

        <p className="flex flex-wrap items-baseline gap-1 text-sm leading-5">
          <Amount value={campaign.payout_per_1k_views} className="font-semibold text-foreground" />
          <span className="text-muted">per 1,000 views</span>
        </p>

        <ClipBudgetBar committed={committed} total={campaign.budget_total} />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-4 text-muted">
          <span className="flex items-center gap-1">
            <Users className="size-3" aria-hidden="true" />
            {campaign.participant_count}
            {campaign.participant_limit ? ` of ${campaign.participant_limit}` : ''} creators
          </span>
          <span className="flex items-center gap-1">
            <Calendar className="size-3" aria-hidden="true" />
            {campaign.ends_at ? `Ends ${formatDate(campaign.ends_at)}` : 'No end date'}
          </span>
        </div>

        <div className="mt-auto border-t border-separator pt-3">
          <Button
            variant={canJoin ? 'primary' : 'secondary'}
            className="min-h-11 w-full"
            isDisabled={!canJoin || isJoining}
            onPress={() => onJoin(campaign.id)}
          >
            {isJoining ? 'Joining…' : canJoin ? 'Join campaign' : 'Unavailable to join'}
          </Button>
          {!canJoin && reason ? (
            <p className="mt-1.5 text-center text-xs leading-4 text-muted">
              {clipJoinReasonLabel(reason, campaign.starts_at)}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  )
}
