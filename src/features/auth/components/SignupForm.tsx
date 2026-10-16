import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Checkbox } from '@heroui/react'
import type { Session } from '@supabase/supabase-js'
import { ArrowRight, Check, Loader2, Lock, Mail, User } from 'lucide-react'
import {
  errorMessage,
  isStrongPassword,
  validateEmail,
  validatePhone,
} from '../../../lib/validators'
import { useSignUp } from '../hooks/useAuthMutations'
import { captchaEnabled } from '../../../lib/captcha'
import { Turnstile } from '../../../components/Turnstile'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'
import { AuthField, AuthPasswordField } from './AuthField'
import { FieldBadge } from './FieldBadge'
import { PhoneField } from './PhoneField'
import { PasswordRequirements } from './PasswordRequirements'
import { StrengthMeter } from './StrengthMeter'
import { VerifyEmailPanel } from './VerifyEmailPanel'

interface FieldErrors {
  name?: string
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
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'submitting' | 'success'>('idle')
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const successTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (successTimer.current !== null) window.clearTimeout(successTimer.current)
    },
    [],
  )

  function validate(): FieldErrors {
    const next: FieldErrors = {}
    if (!name.trim()) next.name = 'Enter your name.'

    if (!validatePhone(phone)) next.phone = 'Enter a 10-digit mobile number starting with 6-9.'
    if (!validateEmail(email)) next.email = 'Enter a valid email address.'
    if (!isStrongPassword(password)) next.password = 'Use 8+ characters with upper and lower case, a number, and a symbol.'
    if (confirm !== password) next.confirm = "Passwords don't match. Try again."
    if (!acceptedTerms) next.terms = 'Accept the Terms and Privacy Policy to continue.'
    return next
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)

    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (captchaEnabled() && !captchaToken) {
      setFormError('Please complete the CAPTCHA to continue.')
      return
    }

    setPhase('submitting')
    signUp.mutate(
      { name, email, phone, password, acceptedTerms, captchaToken: captchaToken ?? undefined },
      {
        onSuccess: (data: { session: Session | null }) => {
          setPhase('success')
          successTimer.current = window.setTimeout(() => {
            if (data.session) {
              navigate('/onboarding', { replace: true })
              return
            }
            setSubmitted(true)
          }, 700)
        },
        onError: (error: unknown) => {
          setPhase('idle')
          setFormError(errorMessage(error))
        },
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
      <FieldBadge tone="neutral">Check email</FieldBadge>
    )

  return (
    <AuthScaffold title="Sign up" backTo="/login" showLegal={false}>
      <div className="mb-4 flex flex-col items-center text-center">
        <img
          src="/signup-man.png"
          alt=""
          width={1216}
          height={1234}
          className="pointer-events-none block h-auto w-[45%] rounded-xl"
        />
      </div>
      <AuthHero
        title="Create your account"
        subtitle="Get paid and manage invoices and payouts."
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
              placeholder="Priya Sharma"
              autoComplete="name"
              required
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
                    <Link to="/terms" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                      Terms & Conditions
                    </Link>{' '}
                    and{' '}
                    <Link to="/privacy" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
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

            <Turnstile onToken={setCaptchaToken} className="flex justify-center" />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={phase === 'submitting' || (captchaEnabled() && !captchaToken)}
              className="min-h-12 rounded-xl text-sm font-semibold"
            >
              {phase === 'submitting' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : phase === 'success' ? (
                <Check className="size-4 check-pop" aria-hidden="true" />
              ) : (
                <ArrowRight className="size-4" aria-hidden="true" />
              )}
              {phase === 'submitting'
                ? 'Creating your account…'
                : phase === 'success'
                  ? 'Account created'
                  : 'Create account'}
            </Button>
          </form>
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to="/login" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Log in
        </Link>
      </p>
    </AuthScaffold>
  )
}