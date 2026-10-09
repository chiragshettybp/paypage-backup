import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button, Modal } from '@heroui/react'

export interface ConfirmTypeInput {
  label: string
  value: string
}

interface ConfirmDialogProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  title: string
  description?: ReactNode
  /** Extra content rendered between the description and the confirm-type
   *  field, e.g. a mandatory reason textarea. */
  children?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
  isPending?: boolean
  confirmType?: ConfirmTypeInput
  /** Extra reason to keep confirm disabled, combined with the typed-match
   *  check. Used when a prerequisite (e.g. a non-blank reason) is unmet. */
  confirmDisabled?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({
  isOpen,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  isPending = false,
  confirmType,
  confirmDisabled = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('')
  const typedMatch = !confirmType || typed === confirmType.value
  const blocked = !typedMatch || confirmDisabled

  useEffect(() => {
    if (isOpen) setTyped('')
  }, [isOpen, confirmType?.value])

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
            {confirmType ? (
              <Modal.Body className="flex flex-col gap-1.5">
                <label htmlFor="confirm-dialog-type" className="text-sm font-medium leading-5 text-foreground">
                  {confirmType.label}
                </label>
                <input
                  id="confirm-dialog-type"
                  type="text"
                  value={typed}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => setTyped(event.target.value)}
                  aria-invalid={typed.length > 0 && typed !== confirmType.value}
                  aria-describedby="confirm-dialog-hint"
                  className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60"
                />
                <p id="confirm-dialog-hint" className="text-xs leading-4 text-muted" aria-live="polite">
                  {!typedMatch
                    ? 'The text does not match yet — confirm stays disabled until it does.'
                    : confirmDisabled
                      ? 'Confirm stays disabled until the required field above is filled in.'
                      : 'Confirm is enabled once the text matches exactly.'}
                </p>
              </Modal.Body>
            ) : confirmDisabled ? (
              <Modal.Body>
                <p className="text-xs leading-4 text-muted" aria-live="polite">
                  Confirm stays disabled until the required field above is filled in.
                </p>
              </Modal.Body>
            ) : null}
            {children ? <Modal.Body>{children}</Modal.Body> : null}
            <Modal.Footer>
              <Button variant="tertiary" className="min-h-11" isDisabled={isPending} onPress={() => onOpenChange(false)}>
                {cancelLabel}
              </Button>
              <Button
                variant={tone === 'danger' ? 'danger' : 'primary'}
                className="min-h-11"
                isDisabled={blocked}
                isPending={isPending}
                onPress={onConfirm}
              >
                {confirmLabel}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}