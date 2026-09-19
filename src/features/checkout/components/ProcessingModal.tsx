import { Loader2 } from 'lucide-react'
import { Modal, Spinner } from '@heroui/react'

interface ProcessingModalProps {
  isOpen: boolean
  title: string
  description: string
}

export function ProcessingModal({ isOpen, title, description }: ProcessingModalProps) {
  return (
    <Modal isOpen={isOpen}>
      <Modal.Backdrop isDismissable={false} isKeyboardDismissDisabled>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Icon className="bg-accent-soft text-accent">
                <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading>{title}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <div className="flex items-center gap-3 text-sm text-muted">
                <Spinner size="sm" color="accent" />
                <span>{description}</span>
              </div>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
