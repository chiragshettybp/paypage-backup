import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button, Modal } from '@heroui/react'

interface ConfirmDialogProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
  isPending?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  isPending = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop isDismissable={!isPending}>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog>
            <Modal.Header>
              {tone === 'danger' ? (
                <Modal.Icon className="bg-danger-soft text-danger">
                  <AlertTriangle className="size-5" aria-hidden="true" />
                </Modal.Icon>
              ) : null}
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">{title}</Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={isPending} />
            </Modal.Header>
            {description ? <Modal.Body className="text-sm leading-5 text-muted">{description}</Modal.Body> : null}
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={() => onOpenChange(false)}>
                {cancelLabel}
              </Button>
              <Button variant={tone === 'danger' ? 'danger' : 'primary'} className="min-h-11" isPending={isPending} onPress={onConfirm}>
                {confirmLabel}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
