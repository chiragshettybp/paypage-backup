import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@heroui/react'
import { BadgeCheck, LogOut, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { errorMessage, isStrongPassword } from '../../../lib/validators'
import { FormField } from '../../../components/ui/FormField'
import { PasswordInput } from '../../../components/ui/PasswordInput'
import { PasswordRequirements } from '../../auth/components/PasswordRequirements'
import { StrengthMeter } from '../../auth/components/StrengthMeter'
import { useChangePassword } from '../hooks/useProfileMutations'
import { SettingsSection } from './SettingsSection'

interface PasswordErrors {
  current?: string
  next?: string
  confirm?: string
}

export function AccountSection() {
  const { email, emailVerified, signOut } = useAuth()
  const navigate = useNavigate()
  const changePassword = useChangePassword()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<PasswordErrors>({})

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const nextErrors: PasswordErrors = {}
    if (!current) nextErrors.current = 'Enter your current password.'
    if (!isStrongPassword(next)) nextErrors.next = 'Your new password does not meet all requirements.'
    else if (next === current) nextErrors.next = 'Choose a password different from your current one.'
    if (next !== confirm) nextErrors.confirm = 'Passwords do not match.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    try {
      await changePassword.mutateAsync({ currentPassword: current, newPassword: next })
      toast.success('Password updated.')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  const handleSignOut = async () => {
    await signOut()
    toast.success('Signed out.')
    navigate('/')
  }

  return (
    <div className="space-y-6">
      <SettingsSection title="Email" description="Your sign-in address and verification status.">
        <FormField
          id="settings-email"
          label="Email address"
          value={email ?? ''}
          onChange={() => undefined}
          type="email"
          autoComplete="email"
          isDisabled
        />
        <div className="flex items-center gap-2 text-sm">
          {emailVerified ? (
            <>
              <BadgeCheck className="size-4 text-success" aria-hidden="true" />
              <span className="text-success">Email verified</span>
            </>
          ) : (
            <>
              <ShieldAlert className="size-4 text-warning" aria-hidden="true" />
              <span className="text-warning">
                Email not verified. Publishing and withdrawals stay locked until you confirm your email.
              </span>
            </>
          )}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Change password"
        description="Enter your current password, then choose a new one."
      >
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <PasswordInput
            id="settings-current-password"
            label="Current password"
            value={current}
            onChange={setCurrent}
            error={errors.current}
            autoComplete="current-password"
            required
          />
          <div>
            <PasswordInput
              id="settings-new-password"
              label="New password"
              value={next}
              onChange={setNext}
              error={errors.next}
              autoComplete="new-password"
              required
            />
            <StrengthMeter password={next} />
            <PasswordRequirements password={next} />
          </div>
          <PasswordInput
            id="settings-confirm-password"
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            error={errors.confirm}
            autoComplete="new-password"
            required
          />
          <div className="flex justify-end">
            <Button type="submit" variant="primary" className="min-h-11" isPending={changePassword.isPending} isDisabled={changePassword.isPending}>
              Update password
            </Button>
          </div>
        </form>
      </SettingsSection>

      <SettingsSection title="Session" description="Sign out of this device.">
        <div className="flex justify-end">
          <Button variant="secondary" className="min-h-11" onPress={handleSignOut}>
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </SettingsSection>
    </div>
  )
}
