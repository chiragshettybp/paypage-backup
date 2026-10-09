import { useState } from 'react'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useClippedSummary, useStopClipCampaign } from '../hooks/useBrowseClipCampaigns'
import { clipParticipationMoney, clipStopDialogCopy } from '../lib/clippedSummary'
import { CLIP_STOP_FAILED, clipStopErrorCode } from '../lib/errors'
import type { ClipMyCampaignRow } from '../lib/types'

/**
 * The Stop Campaign confirmation (docs §10§9), extracted so the My-campaigns
 * card and the campaign detail screen run ONE flow: same mutation, same
 * server-sourced locked figure (creator_clipped_summary, never a client sum),
 * same reason/acknowledgement fields, and the same rule that a reason-too-long
 * refusal stays next to the field while any other failure closes the dialog.
 *
 * The dialog is controlled by its host: `row` is the participation to stop, or
 * null while closed. Opening resets every field, so a second stop never shows
 * the first one's reason.
 */
export function ClipStopDialog({
  row,
  onClose,
  onPendingChange,
}: {
  row: ClipMyCampaignRow | null
  onClose: () => void
  /** Mirrors the mutation's pending state so a host row can pend its button. */
  onPendingChange?: (pending: boolean) => void
}) {
  const summary = useClippedSummary()
  const stop = useStopClipCampaign()
  const [reason, setReason] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const money = row
    ? clipParticipationMoney(summary.data, row.participation_id)
    : { earned: 0, locked: 0, unlocked: 0 }

  function close() {
    setReason('')
    setAcknowledged(false)
    setError(null)
    onClose()
  }

  async function confirm() {
    if (!row) return
    setError(null)
    onPendingChange?.(true)
    try {
      await stop.mutateAsync({
        participationId: row.participation_id,
        reason: reason.trim() || null,
      })
      close()
    } catch (caught) {
      // A reason-too-long refusal must stay NEXT to the field, so the dialog
      // stays open with the server's sentence. Any other failure already
      // toasted; the dialog closes and the row keeps its state.
      if (clipStopErrorCode(caught) === 'validation_error') {
        setError(caught instanceof Error ? caught.message : CLIP_STOP_FAILED)
        return
      }
      close()
    } finally {
      onPendingChange?.(false)
    }
  }

  return (
    <ConfirmDialog
      isOpen={row !== null}
      onOpenChange={(open) => {
        if (!open && !stop.isPending) close()
      }}
      title="Stop this campaign?"
      description={
        row ? (
          <div className="space-y-3">
            <p>{clipStopDialogCopy(money.locked, row.title)}</p>
            <p className="text-xs leading-4 text-muted">
              Your clips and their rewards stay visible on this page. You can join this campaign again
              once and only once, and stopping does not release other campaigns&apos; money.
            </p>
          </div>
        ) : null
      }
      confirmLabel={stop.isPending ? 'Stopping…' : 'Stop campaign'}
      isPending={stop.isPending}
      confirmDisabled={!acknowledged}
      tone="danger"
      onConfirm={() => void confirm()}
    >
      <div className="space-y-4">
        <label className="flex items-start gap-2.5 text-sm leading-5 text-foreground">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-accent"
          />
          <span>
            I understand stopping cannot be undone, and I won&apos;t be able to submit more videos to this
            campaign.
          </span>
        </label>

        <label className="block space-y-1.5">
          <span className="flex items-baseline justify-between text-sm font-medium leading-5 text-foreground">
            Reason{' '}
            <span className="text-xs font-normal leading-4 text-muted">
              optional · {reason.length}/500
            </span>
          </span>
          <textarea
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setError(null)
            }}
            maxLength={500}
            rows={2}
            aria-invalid={Boolean(error)}
            placeholder="Tell the team why you stopped (e.g. the campaign brief changed)"
            className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          {error ? (
            <p className="text-xs leading-4 text-danger" aria-live="polite">
              {error}
            </p>
          ) : null}
        </label>
      </div>
    </ConfirmDialog>
  )
}
