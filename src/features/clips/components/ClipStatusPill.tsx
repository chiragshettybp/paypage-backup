import { StatusPill } from '../../../components/ui/StatusPill'
import { clipParticipationStatusMeta, clipStatusMeta } from '../lib/clipMeta'
import type { ClipCampaignStatus, ClipStatus } from '../../../lib/types'
import type { ClipParticipationStatus } from '../lib/types'

interface ClipStatusPillProps {
  status: ClipParticipationStatus
  /** Campaign state decides whether an active row reads "Paused". */
  campaignStatus?: ClipCampaignStatus
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Wrapper around the shared StatusPill mapping a participation status to its
 * label and tone (docs §4: Active / Paused / Stopped / Removed / Completed).
 */
export function ClipStatusPill({
  status,
  campaignStatus,
  size = 'sm',
  className,
}: ClipStatusPillProps) {
  const meta = clipParticipationStatusMeta(status, campaignStatus)
  return <StatusPill tone={meta.tone} label={meta.label} size={size} className={className} />
}

/**
 * The same pill for a SUBMITTED clip (docs §4: Pending review / In review /
 * Deferred / Approved / Rejected / Lapsed).
 *
 * A separate component rather than an overloaded prop, because a participation
 * status and a clip status are different vocabularies: "Removed" and "Rejected"
 * mean different things and reusing one label for both would tell a creator their
 * video had been rejected when their participation had actually been stopped.
 */
export function ClipClipStatusPill({
  status,
  size = 'sm',
  className,
}: {
  status: ClipStatus
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const meta = clipStatusMeta(status)
  return <StatusPill tone={meta.tone} label={meta.label} size={size} className={className} />
}
