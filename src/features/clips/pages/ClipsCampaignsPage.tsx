import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { PageHeader } from '../../../components/ui/PageHeader'
import { ClipCampaignTabs } from '../components/ClipCampaignTabs'
import { ClipCampaignDetailView } from '../components/ClipCampaignDetailView'
import { ClipSubmissionDetailView } from '../components/ClipSubmissionDetailView'
import { ClipEarningsHeader } from '../components/ClipEarningsHeader'
import { BrowseTab } from '../components/BrowseTab'
import { MyCampaignsTab } from '../components/MyCampaignsTab'
import { MyClipsTab } from '../components/MyClipsTab'
import {
  closeClipDetail,
  parseClipsUrl,
  serializeClipsUrl,
  setClipTab,
  type ClipsUrlState,
} from '../lib/clipsUrlState'
import { CLIP_CODE_OBLIGATION_COPY } from '../lib/clipMeta'
import { useJoinClipCampaign } from '../hooks/useBrowseClipCampaigns'
import type { ClipCampaignBrowseRow } from '../lib/types'

/**
 * Creator Clips page (docs §9) at /dashboard?view=clips&tab=browse|mine|clips.
 *
 * Joining is a two-step flow: the card opens a ConfirmDialog carrying the code
 * obligation, and only a confirmed click calls the RPC. The RPC stays
 * authoritative - the dialog is not a second source of eligibility truth.
 */
export function ClipsCampaignsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = parseClipsUrl(searchParams)
  const join = useJoinClipCampaign()
  const [pending, setPending] = useState<ClipCampaignBrowseRow | null>(null)

  const joiningId = join.isPending && typeof join.variables === 'string' ? join.variables : null

  function update(next: ClipsUrlState) {
    // Push, not replace: tab changes belong in the back-button history.
    setSearchParams(serializeClipsUrl(next))
  }

  async function confirmJoin() {
    if (!pending) return
    try {
      await join.mutateAsync(pending.id)
      setPending(null)
    } catch {
      // The hook already toasts the specific server message; keep the dialog
      // open so the creator can read it and retry.
    }
  }

  // One dialog for every Join entry point (browse card, campaign detail), so a
  // join is a single flow with a single mutation no matter where it started.
  const joinDialog = (
    <ConfirmDialog
      isOpen={pending !== null}
      onOpenChange={(open) => {
        if (!open && !join.isPending) setPending(null)
      }}
      title="Join this campaign?"
      description={
        pending ? (
          <div className="space-y-3 text-sm leading-5">
            <p>
              You are joining <span className="font-medium text-foreground">{pending.title}</span>.
              We will issue you a 6-digit code that is unique to this campaign.
            </p>
            <p className="rounded-lg border border-border bg-surface-secondary p-3 text-muted">
              {CLIP_CODE_OBLIGATION_COPY}
            </p>
            <p className="text-muted">
              Joining is free and commits you to nothing financially. You can only join a campaign
              once.
            </p>
          </div>
        ) : null
      }
      confirmLabel={join.isPending ? 'Joining…' : 'Join and get my code'}
      isPending={join.isPending}
      onConfirm={() => void confirmJoin()}
    />
  )

  // Detail sub-screens (docs §9) replace the header + tabs entirely, but the
  // join ConfirmDialog stays mounted at this level so a Join started from the
  // detail screen is the same one a card starts - one mutation, one dialog.
  if (state.campaign) {
    return (
      <div className="space-y-6">
        <ClipCampaignDetailView
          campaignId={state.campaign}
          onBack={() => update(closeClipDetail(state))}
          onJoin={setPending}
          joiningId={joiningId}
        />
        {joinDialog}
      </div>
    )
  }

  if (state.clip) {
    return (
      <div className="space-y-6">
        <ClipSubmissionDetailView
          clipId={state.clip}
          onBack={() => update(closeClipDetail(state))}
        />
        {joinDialog}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clips"
        description="Join a clipping campaign, publish a short video carrying your 6-digit code, and get paid as your views add up."
      />

      <ClipEarningsHeader />

      <ClipCampaignTabs activeTab={state.tab} onTabChange={(tab) => update(setClipTab(state, tab))}>
        {(tab) => {
          switch (tab) {
            case 'browse':
              return <BrowseTab onJoin={setPending} joiningId={joiningId} />
            case 'mine':
              return <MyCampaignsTab />
            case 'clips':
              return <MyClipsTab />
          }
        }}
      </ClipCampaignTabs>

      {joinDialog}
    </div>
  )
}
