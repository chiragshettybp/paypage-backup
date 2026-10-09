import { useEffect, useState } from 'react'
import { Button } from '@heroui/react'
import { Lock, PauseCircle, PlayCircle, Trash2 } from 'lucide-react'
import { Amount } from '../../../../components/ui/Amount'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { formatDateTime } from '../../../../lib/format'
import { clipPublishReadiness } from '../lib/campaignMeta'
import {
  useCloseClipCampaign,
  useDeleteClipCampaign,
  usePauseClipCampaign,
  usePublishClipCampaign,
} from '../hooks/useAdminClipCampaigns'
import type { AdminClipCampaign, AdminClipClosePreview, AdminClipCloseSuccess } from '../../lib/types'

interface ClipCampaignLifecycleActionsProps {
  campaign: AdminClipCampaign
  /** The server's close preview, when the campaign detail projected one. */
  closePreview?: AdminClipClosePreview | null
  /** A parent's own write (the edit form) that must also disable these buttons. */
  isBusy?: boolean
  /** Reports this block's mutation state so a parent can guard its dismissal. */
  onBusyChange?: (busy: boolean) => void
  /** Called after a successful delete: the drawer closes, the page goes back. */
  onDeleted?: () => void
}

type CampaignConfirm = 'publish' | 'pause' | 'delete' | 'close' | null

/**
 * The campaign lifecycle: publish/resume, pause, close and delete, with the
 * four confirmation dialogs and the settled close-result panel.
 *
 * Extracted so the campaign drawer and the campaign detail page run the exact
 * same writes - same PIN session, same audit rows, same server-computed close
 * preview and close envelope. Every consequential step goes through a
 * ConfirmDialog with a typed confirmation, and the close figures are the
 * server's `close_preview` verbatim rather than a client-side sum.
 */
export function ClipCampaignLifecycleActions({
  campaign,
  closePreview,
  isBusy = false,
  onBusyChange,
  onDeleted,
}: ClipCampaignLifecycleActionsProps) {
  const publish = usePublishClipCampaign()
  const pause = usePauseClipCampaign()
  const del = useDeleteClipCampaign()
  const closeCampaign = useCloseClipCampaign()

  const [confirm, setConfirm] = useState<CampaignConfirm>(null)
  /** The settled close envelope, shown as the result panel. */
  const [closeResult, setCloseResult] = useState<AdminClipCloseSuccess | null>(null)

  const busy = publish.isPending || pause.isPending || del.isPending || closeCampaign.isPending
  const disabled = isBusy || busy

  // Tell the parent whenever the mutation state changes so a drawer can refuse
  // to dismiss while a PIN prompt or an RPC is in flight. Parents pass their
  // stable setState function, so this never re-fires for a re-render.
  useEffect(() => {
    onBusyChange?.(busy)
  }, [busy, onBusyChange])

  const isDraft = campaign.status === 'draft'
  const publishReady = isDraft ? clipPublishReadiness(campaign) : { ready: true, missing: [] }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {isDraft || campaign.status === 'paused' ? (
          <Button
            variant={isDraft ? 'primary' : 'secondary'}
            isDisabled={disabled || !publishReady.ready}
            onPress={() => setConfirm('publish')}
          >
            <PlayCircle className="size-4" aria-hidden="true" />
            {isDraft ? 'Publish' : 'Resume'}
          </Button>
        ) : null}
        {campaign.status === 'published' ? (
          <Button variant="secondary" isDisabled={disabled} onPress={() => setConfirm('pause')}>
            <PauseCircle className="size-4" aria-hidden="true" />
            Pause
          </Button>
        ) : null}
        {campaign.status === 'published' || campaign.status === 'paused' ? (
          <Button
            variant="danger"
            isDisabled={disabled}
            onPress={() => {
              setCloseResult(null)
              setConfirm('close')
            }}
          >
            <Lock className="size-4" aria-hidden="true" />
            Close campaign
          </Button>
        ) : null}
        {isDraft ? (
          <Button variant="danger" isDisabled={disabled} onPress={() => setConfirm('delete')}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete draft
          </Button>
        ) : null}
      </div>

      {campaign.status === 'closed' ? (
        <p className="text-xs leading-4 text-muted">
          Closed {campaign.closed_at ? formatDateTime(campaign.closed_at) : ''}
          {campaign.closed_by_username ? ` by @${campaign.closed_by_username}` : ''}.
        </p>
      ) : null}

      <ConfirmDialog
        isOpen={confirm === 'publish'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Publish "${campaign.title}"?`}
        description={
          <>
            <p>Creators will be able to join this campaign immediately and will be issued codes.</p>
            {!publishReady.ready ? (
              <ul className="mt-2 list-inside list-disc text-sm text-muted">
                {publishReady.missing.map((item) => (
                  <li key={item}>Missing: {item.replace(/_/g, ' ')}</li>
                ))}
              </ul>
            ) : null}
          </>
        }
        confirmLabel={isDraft ? 'Publish' : 'Resume'}
        tone="default"
        isPending={publish.isPending}
        confirmType={{ label: 'Type PUBLISH to confirm', value: 'PUBLISH' }}
        onConfirm={async () => {
          setConfirm(null)
          await publish.run({ campaign_id: campaign.id })
        }}
      />
      <ConfirmDialog
        isOpen={confirm === 'pause'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Pause "${campaign.title}"?`}
        description="Creators can no longer join or submit clips. You can resume later, and the original go-live date is preserved."
        confirmLabel="Pause"
        tone="default"
        isPending={pause.isPending}
        confirmType={{ label: 'Type PAUSE to confirm', value: 'PAUSE' }}
        onConfirm={async () => {
          setConfirm(null)
          await pause.run({ campaign_id: campaign.id })
        }}
      />
      <ConfirmDialog
        isOpen={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Delete "${campaign.title}"?`}
        description="This permanently deletes the draft and cannot be undone. Only drafts with zero participants can be deleted."
        confirmLabel="Delete"
        tone="danger"
        isPending={del.isPending}
        confirmType={{ label: 'Type DELETE to confirm', value: 'DELETE' }}
        onConfirm={async () => {
          setConfirm(null)
          await del.run({ campaign_id: campaign.id })
          onDeleted?.()
        }}
      />

      {/* Phase 8: close the campaign. The consequences come straight from the
          server-computed close_preview, never a client-side sum, so the dialog
          states real figures; a dismissed PIN leaves it open, a failed close
          closes it behind its toast, and a successful close hands the settled
          envelope to the result panel below. */}
      {closeResult ? (
        <ConfirmDialog
          isOpen
          onOpenChange={(open) => {
            if (!open) setCloseResult(null)
          }}
          title="Campaign closed"
          description="Locked rewards have been released to creators, undecided clips were lapsed, and the campaign is now read-only for everyone."
          confirmLabel="Done"
          onConfirm={() => setCloseResult(null)}
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm leading-5">
            <dt className="text-muted">Undecided clips lapsed</dt>
            <dd>{closeResult.lapsed_clips}</dd>
            <dt className="text-muted">Active participations completed</dt>
            <dd>{closeResult.completed_participants}</dd>
            <dt className="text-muted">Locked rewards released</dt>
            <dd>
              {closeResult.unlocked_count}
              {closeResult.unlocked_amount > 0 ? (
                <>
                  {' '}
                  (<Amount value={closeResult.unlocked_amount} />)
                </>
              ) : null}
            </dd>
            <dt className="text-muted">Budget outstanding</dt>
            <dd>
              <Amount value={closeResult.budget_outstanding} />
            </dd>
          </dl>
        </ConfirmDialog>
      ) : null}
      <ConfirmDialog
        isOpen={confirm === 'close'}
        onOpenChange={(open) => {
          if (!open && !closeCampaign.isPending) setConfirm(null)
        }}
        title={`Close "${campaign.title}"?`}
        description={
          <>
            <p>
              This is final and cannot be undone. Locked rewards are released to creators, undecided clips
              are lapsed, and the campaign stops accepting activity immediately.
            </p>
            {closePreview ? (
              <ul className="mt-2 list-inside list-disc space-y-1">
                <li>
                  {Math.max(closePreview.participants - closePreview.stopped_participants, 0)} active
                  participations will be completed ({closePreview.stopped_participants} already stopped stay
                  as they are).
                </li>
                <li>
                  {closePreview.lapsed_will_lapse} undecided clips will be lapsed; {closePreview.approved_clips}{' '}
                  approved and {closePreview.rejected_clips} rejected stay as they are.
                </li>
                <li>
                  {closePreview.locked_count} locked rewards worth <Amount value={closePreview.locked_amount} />{' '}
                  will be released.
                </li>
                <li>
                  <Amount value={closePreview.budget_outstanding} /> of budget is not yet paid out.
                </li>
              </ul>
            ) : null}
          </>
        }
        confirmLabel="Stop & close campaign"
        tone="danger"
        isPending={closeCampaign.isPending}
        confirmType={{ label: 'Type CLOSE to confirm', value: 'CLOSE' }}
        onConfirm={() => {
          closeCampaign.run({ campaignId: campaign.id }, (result) => {
            // Success shows the result panel; a failure is already reported by
            // its toast, so the confirm dialog simply goes away. An already-closed
            // answer has nothing left to render.
            setConfirm(null)
            if (result && !result.already_closed) setCloseResult(result)
          })
        }}
      />
    </>
  )
}
