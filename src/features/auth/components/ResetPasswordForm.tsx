import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button } from '@heroui/react'
import { ArrowRight, KeyRound, Lock } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { revokePinGrant } from '../../admin/lib/pin'
import { errorMessage, isStrongPassword } from '../../../lib/validators'
import { useResetPassword } from '../hooks/useAuthMutations'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'
import { AuthPasswordField } from './AuthField'
import { PasswordRequirements } from './PasswordRequirements'
import { StrengthMeter } from './StrengthMeter'

interface FieldErrors {
  password?: string
  confirm?: string
}

export function ResetPasswordForm() {
  const navigate = useNavigate()
  const reset = useResetPassword()

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)

    const next: FieldErrors = {}
    if (!isStrongPassword(password)) next.password = 'Use 8+ characters with upper and lower case, a number, and a symbol.'
    if (confirm !== password) next.confirm = "Passwords don't match. Try again."
    setErrors(next)
    if (Object.keys(next).length > 0) return

    reset.mutate(password, {
      onSuccess: async () => {
        // A credential change ends the login session: revoke any PIN grant so
        // the next login starts unverified.
        await revokePinGrant()
        await supabase.auth.signOut()
        navigate('/login', { replace: true, state: { passwordReset: true } })
      },
      onError: (error: unknown) => setFormError(errorMessage(error)),
    })
  }

  return (
    <AuthScaffold title="Reset password" backTo="/login">
      <AuthHero
        icon={<KeyRound aria-hidden="true" />}
        title="Set a new password"
        subtitle="Choose a strong new password."
      />

      <AuthCard>
        <div className="space-y-4">
          {formError ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{formError}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          <form className="space-y-4" onSubmit={handleSubmit} noValidate>
            <div>
              <AuthPasswordField
                id="reset-password"
                label="New password"
                value={password}
                onChange={setPassword}
                error={errors.password}
                leadingIcon={<Lock aria-hidden="true" />}
                autoComplete="new-password"
                autoFocus
                required
              />
              <StrengthMeter password={password} />
              <PasswordRequirements password={password} />
            </div>

            <AuthPasswordField
              id="reset-confirm"
              label="Confirm new password"
              value={confirm}
              onChange={setConfirm}
              error={errors.confirm}
              leadingIcon={<Lock aria-hidden="true" />}
              autoComplete="new-password"
              required
            />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isPending={reset.isPending}
              className="min-h-12 rounded-xl text-sm font-semibold"
            >
              Save new password
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm text-muted">
        <Link to="/login" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Back to log in
        </Link>
      </p>
    </AuthScaffold>
  )
}
