import { useEffect, useState, type FormEvent } from 'react'
import { Button, Modal, toast } from '@heroui/react'
import { KeyRound } from 'lucide-react'
import { FormField } from '../../../../components/ui/FormField'
import { AdminPinError } from '../../lib/pin'
import { useAdminPin } from '../context/AdminPinProvider'

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function AdminPinModal() {
  const { modalOpen, closePinModal, verifyPin, pinInfo, hasValidToken } = useAdminPin()
  const [pin, setPin] = useState('')
  const [error, setError] = useState<AdminPinError | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!modalOpen) {
      setPin('')
      setError(null)
    }
  }, [modalOpen])

  useEffect(() => {
    if (modalOpen && hasValidToken) {
      closePinModal()
    }
  }, [modalOpen, hasValidToken, closePinModal])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) return

    if (!/^\d{6}$/.test(pin)) {
      setError(new AdminPinError('invalid_pin_format'))
      return
    }

    setBusy(true)
    setError(null)
    try {
      await verifyPin(pin)
      toast.success('Admin access unlocked.')
    } catch (caught) {
      if (caught instanceof AdminPinError) {
        setError(caught)
      } else {
        setError(new AdminPinError('not_authorized', caught instanceof Error ? caught.message : 'We couldn’t finish that. Please try again.'))
      }
    } finally {
      setBusy(false)
    }
  }

  const expiryMinutes = pinInfo?.expiry_minutes ?? 10

  return (
    <Modal isOpen={modalOpen} onOpenChange={(open) => { if (!open && !busy) closePinModal() }}>
      <Modal.Backdrop isDismissable={!busy}>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog>
            <Modal.Header>
              <Modal.Icon className="bg-accent-soft text-accent-soft-foreground">
                <KeyRound className="size-5" aria-hidden="true" />
              </Modal.Icon>
              <Modal.Heading className="text-base font-semibold leading-6 tracking-tight">
                Enter your Admin PIN
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close dialog" isDisabled={busy} />
            </Modal.Header>
            <Modal.Body className="space-y-4">
              <p className="text-sm leading-5 text-muted">
                Confirm it’s you to continue. Access stays unlocked for {expiryMinutes} minute
                {expiryMinutes === 1 ? '' : 's'} in this browser tab.
              </p>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <FormField
                  id="admin-pin"
                  label="Admin PIN"
                  value={pin}
                  onChange={(value) => {
                    const next = value.replace(/\D/g, '').slice(0, 6)
                    setPin(next)
                    if (error) setError(null)
                  }}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  maxLength={6}
                  error={error?.message ?? null}
                  description={error?.attemptsRemaining != null
                    ? `${error.attemptsRemaining} ${error.attemptsRemaining === 1 ? 'attempt' : 'attempts'} left before a temporary lock.`
                    : undefined}
                  isDisabled={busy}
                />
                {error?.retryAfterSeconds ? (
                  <p className="text-xs leading-4 text-danger" role="status">
                    Locked for {formatCountdown(error.retryAfterSeconds)} — try again shortly.
                  </p>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  className="min-h-11 w-full"
                  isPending={busy}
                  isDisabled={busy}
                >
                  Unlock
                </Button>
              </form>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}