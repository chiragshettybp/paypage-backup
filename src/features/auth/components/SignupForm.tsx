import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Checkbox } from '@heroui/react'
import type { Session } from '@supabase/supabase-js'
import { ArrowRight, Lock, Mail, User, UserPlus } from 'lucide-react'
import {
  errorMessage,
  isStrongPassword,
  validateEmail,
  validatePhone,
  validateUsernameFormat,
} from '../../../lib/validators'
import { useUsernameAvailable } from '../hooks/useUsernameAvailable'
import { useSignUp } from '../hooks/useAuthMutations'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'
import { AuthField, AuthPasswordField } from './AuthField'
import { FieldBadge } from './FieldBadge'
import { UsernameField } from './UsernameField'
import { PhoneField } from './PhoneField'
import { PasswordRequirements } from './PasswordRequirements'
import { StrengthMeter } from './StrengthMeter'
import { VerifyEmailPanel } from './VerifyEmailPanel'

interface FieldErrors {
  name?: string
  username?: string
  phone?: string
  email?: string
  password?: string
  confirm?: string
  terms?: string
}

export function SignupForm() {
  const navigate = useNavigate()
  const signUp = useSignUp()

  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const availability = useUsernameAvailable(username)

  function validate(): FieldErrors {
    const next: FieldErrors = {}
    if (!name.trim()) next.name = 'Enter your name.'

    const format = validateUsernameFormat(username)
    if (!format.valid) {
      next.username =
        format.reason === 'length'
          ? 'Username must be 3–20 characters.'
          : format.reason === 'reserved'
            ? 'That username is reserved.'
            : 'Start with a letter and use only lowercase letters, numbers and single underscores.'
    } else if (availability.status !== 'available') {
      next.username = availability.message ?? 'Check that this username is available.'
    }

    if (!validatePhone(phone)) next.phone = 'Enter a valid 10-digit mobile number.'
    if (!validateEmail(email)) next.email = 'Enter a valid email address.'
    if (!isStrongPassword(password)) next.password = 'Password does not meet all requirements.'
    if (confirm !== password) next.confirm = 'Passwords do not match.'
    if (!acceptedTerms) next.terms = 'Please accept the Terms and Privacy Policy to continue.'
    return next
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)

    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    signUp.mutate(
      { name, username: availability.normalized, email, phone, password, acceptedTerms },
      {
        onSuccess: (data: { session: Session | null }) => {
          if (data.session) {
            navigate('/onboarding', { replace: true })
            return
          }
          setSubmitted(true)
        },
        onError: (error: unknown) => setFormError(errorMessage(error)),
      },
    )
  }

  if (submitted) {
    return <VerifyEmailPanel email={email} />
  }

  const emailBadge =
    email.length === 0 ? null : validateEmail(email) ? (
      <FieldBadge tone="success">Valid</FieldBadge>
    ) : (
      <FieldBadge tone="neutral">Incomplete</FieldBadge>
    )

  return (
    <AuthScaffold title="Sign Up" backTo="/login">
      <AuthHero
        icon={<UserPlus aria-hidden="true" />}
        title="Create your account"
        subtitle="Get paid, send invoices and manage payouts in one place."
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
            <AuthField
              id="signup-name"
              label="Full name"
              value={name}
              onChange={setName}
              error={errors.name}
              leadingIcon={<User aria-hidden="true" />}
              placeholder="Your full name"
              autoComplete="name"
              required
            />

            <UsernameField
              id="signup-username"
              value={username}
              onChange={setUsername}
              availability={availability}
              error={errors.username}
            />

            <PhoneField id="signup-phone" value={phone} onChange={setPhone} error={errors.phone} />

            <AuthField
              id="signup-email"
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
              error={errors.email}
              badge={emailBadge}
              leadingIcon={<Mail aria-hidden="true" />}
              placeholder="you@example.com"
              autoComplete="email"
              inputMode="email"
              required
            />

            <div>
              <AuthPasswordField
                id="signup-password"
                label="Password"
                value={password}
                onChange={setPassword}
                error={errors.password}
                leadingIcon={<Lock aria-hidden="true" />}
                autoComplete="new-password"
                required
              />
              <StrengthMeter password={password} />
              <PasswordRequirements password={password} />
            </div>

            <AuthPasswordField
              id="signup-confirm"
              label="Confirm password"
              value={confirm}
              onChange={setConfirm}
              error={errors.confirm}
              leadingIcon={<Lock aria-hidden="true" />}
              autoComplete="new-password"
              required
            />

            <div>
              <Checkbox isSelected={acceptedTerms} onChange={setAcceptedTerms}>
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <span className="text-sm text-muted">
                    I agree to the{' '}
                    <Link to="/terms" className="font-medium text-accent hover:underline">
                      Terms &amp; Conditions
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" className="font-medium text-accent hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </Checkbox.Content>
              </Checkbox>
              {errors.terms ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {errors.terms}
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isPending={signUp.isPending}
              isDisabled={signUp.isPending || availability.status === 'checking'}
              className="h-12 rounded-xl text-[15px] font-semibold"
            >
              Create account
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-accent hover:underline">
          Log in
        </Link>
      </p>
    </AuthScaffold>
  )
}
