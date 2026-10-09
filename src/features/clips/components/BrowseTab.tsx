import { Megaphone } from 'lucide-react'
import { ListSkeleton } from '../../../components/ui/LoadingState'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { useBrowseClipCampaigns } from '../hooks/useBrowseClipCampaigns'
import { ClipCampaignCard } from './ClipCampaignCard'
import type { ClipCampaignBrowseRow } from '../lib/types'

interface BrowseTabProps {
  /** The whole campaign, so the page can name it in the join confirm dialog. */
  onJoin: (campaign: ClipCampaignBrowseRow) => void
  /** Id of the campaign currently being joined, so only that card pends. */
  joiningId: string | null
}

/**
 * Browse tab (docs §9). One grid, its own loading/error/empty states, and a
 * retry that refetches only this tab.
 */
export function BrowseTab({ onJoin, joiningId }: BrowseTabProps) {
  const list = useBrowseClipCampaigns()
  const campaigns = list.data ?? []

  if (list.isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <ListSkeleton key={index} />
        ))}
      </div>
    )
  }

  if (list.isError) {
    return (
      <ErrorState
        title="We couldn't load campaigns"
        description="We couldn't reach the campaign list. Check your connection and try again."
        isRetrying={list.isFetching}
        onRetry={() => void list.refetch()}
      />
    )
  }

  if (campaigns.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title="No campaigns are open right now"
        description="Check back soon."
      />
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {campaigns.map((campaign: ClipCampaignBrowseRow) => (
        <ClipCampaignCard
          key={campaign.id}
          campaign={campaign}
          onJoin={() => onJoin(campaign)}
          isJoining={joiningId === campaign.id}
        />
      ))}
    </div>
  )
}
