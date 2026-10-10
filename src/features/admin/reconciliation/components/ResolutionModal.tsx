import { useEffect, useState } from 'react'
import { Button, Modal } from '@heroui/react'
import { TextareaField } from '../../../../components/ui/TextareaField'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { cn } from '../../../../lib/utils'
import { useAdminResolveFinding } from '../hooks/useAdminReconciliation'
import { reconciliationKindMeta, reconciliationSeverityMeta } from '../lib/reconciliationMeta'
import type { ReconciliationFindingRow } from '../../lib/types'

interface ResolutionModalProps {
  finding: ReconciliationFindingRow | null
  onClose: () => void
}

const REASON_MIN = 10
const REASON_MAX = 280

export function ResolutionModal({ finding, onClose }: ResolutionModalProps) {
  const resolve = useAdminResolveFinding()
  const [reason, setReason] = useState('')

  const isOpen = finding !== null

  useEffect(() => {
    if (!isOpen) return
    setReason('')
  }, [isOpen])

  if (!finding) return null
  const row = finding

  const kind = reconciliationKindMeta(row.kind)
  const severity = reconciliationSeverityMeta(row.severity)
  const reasonTrimmed = reason.trim()
  const reasonError =
    reason.length > 0 && reason.length < REASON_MIN ? `The resolution note must be at least ${REASON_MIN} characters.` : null
  const canConfirm = reasonTrimmed.length >= REASON_MIN && !resolve.isPending

  async function handleConfirm() {
    if (!canConfirm) return
    const result = await resolve.run({ finding_id: row.id, resolution: reasonTrimmed })
    if (result?.ok) onClose()
  }

  return (
    <Modal isOpen={isOpen} onOpenChange={(open) => { if (!open && !resolve.isPending) onClose() }}>
      <Modal.Backdrop isDismissable={!resolve.isPending}>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-label="Resolve reconciliation finding">
            <Modal.Header>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Resolve finding
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={resolve.isPending} />
            </Modal.Header>
            <Modal.Body className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone={kind.tone} label={kind.label} />
                <StatusPill tone={severity.tone} label={severity.label} />
                <span className="text-sm leading-5 text-muted">
                  {row.entity_label ?? `entity ${row.id}`}
                </span>
              </div>

              <p className="text-sm leading-5 text-muted">
                Recorded in the audit trail against your admin account. {reasonExplanation(finding.kind)}
              </p>

              <TextareaField
                id="finding-resolution"
                label="Resolution note"
                value={reason}
                onChange={(value) => setReason(value)}
                error={reasonError}
                required
                description="Required — explains what you inspected and changed."
                placeholder="e.g. verified the Razorpay capture and confirmed the refund record"
                maxLength={REASON_MAX}
                rows={4}
              />
            </Modal.Body>
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={resolve.isPending} onPress={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                className={cn('min-h-11', !canConfirm && 'opacity-60')}
                isDisabled={!canConfirm}
                isPending={resolve.isPending}
                onPress={() => void handleConfirm()}
              >
                Resolve with PIN
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

function reasonExplanation(kind: string): string {
  switch (kind) {
    case 'capture_coverage':
      return 'Auto money move: refunds the captured orphan payment through the guarded refund engine.'
    case 'orphan_payments':
      return 'Auto money move: fails the stuck payment through the guarded fail engine.'
    case 'fee_snapshot':
      return 'Auto repair: recomputes the stored fee snapshot from current settings and writes the exact adjustment if the ledger drifts.'
    default:
      return 'Manual note only — no state is changed. Fix the root cause through the relevant module first.'
  }
}