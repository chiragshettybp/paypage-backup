import { useState, type FormEvent } from 'react'
import { Button, toast } from '@heroui/react'
import { KeyRound, LogOut, RefreshCcw } from 'lucide-react'
import { SettingsSection } from '../../../../features/profile/components/SettingsSection'
import { FormField } from '../../../../components/ui/FormField'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton } from '../../../../components/ui/LoadingState'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { formatDateTime } from '../../../../lib/format'
import { errorMessage } from '../../../../lib/validators'
import { setAdminPin } from '../../lib/pin'
import { useAdminPin } from '../context/AdminPinProvider'
import { useRefreshAdminPinStatus } from '../hooks/useAdminPinStatus'

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function AdminPinPanel() {
  const {
    pinInfo,
    pinStatusLoading,
    pinStatusError: statusError,
    token,
    hasValidToken,
    secondsRemaining,
    openPinModal,
    clearPin,
    rotateSecret,
  } = useAdminPin()
  const refreshStatus = useRefreshAdminPinStatus()

  const [setupPin, setSetupPin] = useState('')
  const [setupConfirm, setSetupConfirm] = useState('')
  const [setupError, setSetupError] = useState<string | null>(null)
  const [changePin, setChangePin] = useState('')
  const [changeConfirm, setChangeConfirm] = useState('')
  const [changeError, setChangeError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [rotateOpen, setRotateOpen] = useState(false)
  const [rotating, setRotating] = useState(false)

  if (pinStatusLoading) {
    return (
      <SettingsSection title="Admin PIN">
        <ListSkeleton rows={2} />
      </SettingsSection>
    )
  }

  if (statusError || !pinInfo) {
    return (
      <SettingsSection title="Admin PIN">
        <ErrorState
          title="We couldn’t load your Admin PIN settings"
          description="Something went wrong while fetching this information. Please try again."
          isRetrying={false}
          onRetry={() => void refreshStatus()}
        />
      </SettingsSection>
    )
  }

  async function handleSetup(event: FormEvent) {
    event.preventDefault()
    setSetupError(null)
    if (!/^\d{6}$/.test(setupPin)) {
      setSetupError('Enter a 6-digit PIN.')
      return
    }
    if (setupPin !== setupConfirm) {
      setSetupError('PINs do not match.')
      return
    }
    setBusy(true)
    try {
      await setAdminPin({ pin: setupPin })
      toast.success('Admin PIN set. It’s used to confirm sensitive admin actions.')
      setSetupPin('')
      setSetupConfirm('')
      await refreshStatus()
    } catch (caught) {
      setSetupError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function handleChange(event: FormEvent) {
    event.preventDefault()
    setChangeError(null)
    if (!/^\d{6}$/.test(changePin)) {
      setChangeError('Enter a 6-digit PIN.')
      return
    }
    if (changePin !== changeConfirm) {
      setChangeError('PINs do not match.')
      return
    }
    setBusy(true)
    try {
      await setAdminPin({ pin: changePin, token })
      toast.success('Admin PIN changed.')
      setChangePin('')
      setChangeConfirm('')
      await refreshStatus()
    } catch (caught) {
      setChangeError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  async function handleRotate() {
    setRotating(true)
    try {
      await rotateSecret()
      toast.success('All admin sessions were signed out. Enter your PIN to continue.')
    } catch (caught) {
      toast.danger(errorMessage(caught))
    } finally {
      setRotating(false)
      setRotateOpen(false)
    }
  }

  return (
    <SettingsSection
      title="Admin PIN"
      description="A 6-digit confirm-your-identity PIN for sensitive admin actions. Tokens live only in this browser tab and expire automatically."
    >
      {!pinInfo.pin_set ? (
        <form onSubmit={handleSetup} className="space-y-4" noValidate>
          <FormField
            id="admin-pin-setup"
            label="New Admin PIN"
            value={setupPin}
            onChange={(value) => {
              setSetupPin(value.replace(/\D/g, '').slice(0, 6))
              if (setupError) setSetupError(null)
            }}
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            required
            isDisabled={busy}
          />
          <FormField
            id="admin-pin-setup-confirm"
            label="Confirm Admin PIN"
            value={setupConfirm}
            onChange={(value) => {
              setSetupConfirm(value.replace(/\D/g, '').slice(0, 6))
              if (setupError) setSetupError(null)
            }}
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            required
            error={setupError}
            isDisabled={busy}
          />
          <div className="flex justify-end gap-2">
            <Button type="submit" variant="primary" className="min-h-11" isPending={busy} isDisabled={busy}>
              <KeyRound className="size-4" aria-hidden="true" />
              Set PIN
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <dl className="grid gap-3 rounded-xl border border-border bg-surface-secondary p-4 text-sm leading-5 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Status</dt>
              <dd>{hasValidToken ? <StatusPill tone="green" label="Session active" /> : <StatusPill tone="slate" label="Locked" />}</dd>
            </div>
            {hasValidToken ? (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Unlocks for</dt>
                <dd className="tabular-nums text-foreground">{formatCountdown(secondsRemaining)}</dd>
              </div>
            ) : null}
            {pinInfo.last_changed_at ? (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Last changed</dt>
                <dd className="text-foreground">{formatDateTime(pinInfo.last_changed_at)}</dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Expires after</dt>
              <dd className="text-foreground">{pinInfo.expiry_minutes} minutes</dd>
            </div>
          </dl>

          {pinInfo.rate_limited ? (
            <p className="text-xs leading-4 text-danger" role="alert">
              Too many failed attempts — PIN entry is temporarily locked. Please wait a minute.
            </p>
          ) : pinInfo.failed_attempts > 0 ? (
            <p className="text-xs leading-4 text-muted">
              {pinInfo.failed_attempts} recent failed attempt{pinInfo.failed_attempts === 1 ? '' : 's'}.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {hasValidToken ? (
              <Button variant="secondary" className="min-h-11" onPress={clearPin}>
                <LogOut className="size-4" aria-hidden="true" />
                Lock now
              </Button>
            ) : (
              <Button variant="primary" className="min-h-11" onPress={openPinModal}>
                <KeyRound className="size-4" aria-hidden="true" />
                Enter PIN to unlock
              </Button>
            )}
          </div>

          <div className="space-y-4 border-t border-separator pt-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold leading-5 text-foreground">Change PIN</h3>
              {hasValidToken ? (
                <form onSubmit={handleChange} className="space-y-4" noValidate>
                  <FormField
                    id="admin-pin-change"
                    label="New Admin PIN"
                    value={changePin}
                    onChange={(value) => {
                      setChangePin(value.replace(/\D/g, '').slice(0, 6))
                      if (changeError) setChangeError(null)
                    }}
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    required
                    isDisabled={busy}
                  />
                  <FormField
                    id="admin-pin-change-confirm"
                    label="Confirm new Admin PIN"
                    value={changeConfirm}
                    onChange={(value) => {
                      setChangeConfirm(value.replace(/\D/g, '').slice(0, 6))
                      if (changeError) setChangeError(null)
                    }}
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    required
                    error={changeError}
                    isDisabled={busy}
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="submit" variant="secondary" className="min-h-11" isPending={busy} isDisabled={busy}>
                      Update PIN
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-sm leading-5 text-muted">
                  Unlock with your current PIN to change it.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-separator pt-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold leading-5 text-foreground">Admin sessions</h3>
              <p className="text-sm leading-5 text-muted">
                Rotating the signing secret signs every unlocked browser tab out at once. You’ll need
                your PIN again.
              </p>
            </div>
            <div className="flex justify-end">
              <Button
                variant="secondary"
                className="min-h-11"
                isDisabled={!hasValidToken || rotating}
                onPress={() => setRotateOpen(true)}
              >
                <RefreshCcw className="size-4" aria-hidden="true" />
                Reset admin sessions
              </Button>
            </div>
          </div>

          <ConfirmDialog
            isOpen={rotateOpen}
            onOpenChange={setRotateOpen}
            title="Reset all admin sessions?"
            description="Any unlocked admin tab will need its PIN again. This is safe to do at any time."
            confirmLabel="Reset sessions"
            tone="danger"
            isPending={rotating}
            onConfirm={handleRotate}
          />
        </div>
      )}
    </SettingsSection>
  )
}