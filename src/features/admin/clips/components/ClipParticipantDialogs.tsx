import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import type { useRemoveClipParticipant, useRotateClipCode } from '../hooks/useAdminClipCampaigns'

interface ClipParticipantDialogsProps {
  campaignId: string
  rotateId: string | null
  removeId: string | null
  removeReason: string
  /** Dismiss the rotate dialog (also called after a settled rotation). */
  onRotateDismiss: () => void
  /** Dismiss the remove dialog and clear the typed reason. */
  onRemoveDismiss: () => void
  onRemoveReasonChange: (reason: string) => void
  rotate: ReturnType<typeof useRotateClipCode>
  remove: ReturnType<typeof useRemoveClipParticipant>
}

/**
 * The two participant dialogs - rotate a creator's code and force-remove them.
 *
 * They live outside the participants table so one instance serves every row and
 * the table stays presentational. The drawer and the campaign detail page own
 * the target ids, the typed reason and the mutations, so a PIN session, the
 * audit rows and the invalidation are identical on both surfaces.
 */
export function ClipParticipantDialogs({
  campaignId,
  rotateId,
  removeId,
  removeReason,
  onRotateDismiss,
  onRemoveDismiss,
  onRemoveReasonChange,
  rotate,
  remove,
}: ClipParticipantDialogsProps) {
  return (
    <>
      {/* Phase 3: rotate a creator's code. */}
      <ConfirmDialog
        isOpen={rotateId !== null}
        onOpenChange={(open) => {
          // A dismissed PIN leaves nothing running, so closing is safe; a
          // running rotation keeps the dialog up as its own progress state.
          if (!open && !rotate.isPending) onRotateDismiss()
        }}
        title="Issue a new code?"
        description="This issues a new 6-digit code for this creator. Their old code stops matching new submissions, but existing clips keep the code they were submitted with. Any video still showing the old code will need updating."
        confirmLabel="Rotate code"
        tone="default"
        isPending={rotate.isPending}
        confirmType={{ label: 'Type ROTATE to confirm', value: 'ROTATE' }}
        onConfirm={() => {
          if (!rotateId) return
          rotate.run(rotateId, campaignId, onRotateDismiss)
        }}
      />

      {/* Phase 3: force-remove a participant. A reason is mandatory because it
          lands in the audit trail, and the typed confirmation is what stops an
          admin removing the wrong row in a long table. */}
      <ConfirmDialog
        isOpen={removeId !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) onRemoveDismiss()
        }}
        title="Remove this participant?"
        description="They will not be able to join or submit again. Nothing is refunded and no money is moved — rewards already earned are unaffected."
        confirmLabel="Remove participant"
        tone="danger"
        isPending={remove.isPending}
        confirmType={{ label: 'Type REMOVE to confirm', value: 'REMOVE' }}
        confirmDisabled={removeReason.trim().length === 0}
        onConfirm={() => {
          const reason = removeReason.trim()
          if (!removeId || reason.length === 0) return
          remove.run({ participationId: removeId, reason, campaignId }, onRemoveDismiss)
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">Reason (recorded in the audit log)</span>
          <textarea
            value={removeReason}
            onChange={(event) => onRemoveReasonChange(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. Creator shared the drive link publicly."
            aria-required="true"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-5 text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </label>
      </ConfirmDialog>
    </>
  )
}
