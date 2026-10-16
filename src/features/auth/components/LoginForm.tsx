import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button } from '@heroui/react'
import { ArrowRight, Lock, Mail } from 'lucide-react'
import { errorMessage, validateEmail } from '../../../lib/validators'
import { useLogin, useResendVerification } from '../hooks/useAuthMutations'
import { resolvePostAuthRedirect } from '../lib/redirect'
import { captchaEnabled } from '../../../lib/captcha'
import { Turnstile } from '../../../components/Turnstile'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'
import { AuthField, AuthPasswordField } from './AuthField'
import { FieldBadge } from './FieldBadge'

interface FieldErrors {
  email?: string
  password?: string
}

export function LoginForm() {
  const navigate = useNavigate()
  const location = useLocation()
  const login = useLogin()
  const resend = useResendVerification()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)

  const resetSuccess =
    (location.state as { passwordReset?: boolean } | null)?.passwordReset === true

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)

    const next: FieldErrors = {}
    if (!validateEmail(email)) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Enter your password.'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    if (captchaEnabled() && !captchaToken) {
      setFormError('Please complete the CAPTCHA to continue.')
      return
    }

    login.mutate(
      { email, password, captchaToken: captchaToken ?? undefined },
      {
        onSuccess: () => {
          const target = resolvePostAuthRedirect(location)
          if (target) navigate(target, { replace: true })
        },
        onError: (error: unknown) => setFormError(errorMessage(error)),
      },
    )
  }

  const showResend = formError?.toLowerCase().includes('verify your email') === true
  const emailBadge =
    email.length === 0 ? null : validateEmail(email) ? (
      <FieldBadge tone="success">Valid</FieldBadge>
    ) : (
      <FieldBadge tone="neutral">Check email</FieldBadge>
    )

  return (
    <AuthScaffold title="Log in" backTo="/">
      <div className="mb-4 flex flex-col items-center text-center">
        <img
          src="/login-man.png"
          alt=""
          width={1308}
          height={1203}
          className="pointer-events-none block h-auto w-[45%] rounded-xl"
        />
      </div>
      <AuthHero
        title="Welcome back"
        subtitle="Manage your payments, invoices, and payouts."
      />

      <AuthCard>
        <div className="space-y-4">
          {resetSuccess ? (
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>
                  Password updated. Log in with your new password.
                </Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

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
              id="login-email"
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

            <AuthPasswordField
              id="login-password"
              label="Password"
              value={password}
              onChange={setPassword}
              error={errors.password}
              leadingIcon={<Lock aria-hidden="true" />}
              labelAction={
                <Link
                  to="/forgot-password"
                  className="rounded text-xs font-semibold leading-4 text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  Forgot password?
                </Link>
              }
              autoComplete="current-password"
              required
            />

            <Turnstile onToken={setCaptchaToken} className="flex justify-center" />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isPending={login.isPending}
              isDisabled={captchaEnabled() && !captchaToken}
              className="min-h-12 rounded-xl text-sm font-semibold"
            >
              Log in
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </form>

          {showResend ? (
            <div className="text-center">
              <Button
                variant="ghost"
                size="md"
                className="min-h-11"
                isPending={resend.isPending}
                onPress={() =>
                  resend.mutate({ email, captchaToken: captchaToken ?? undefined })
                }
              >
                Resend email
              </Button>
              {resend.isSuccess ? (
                <p className="mt-1.5 text-xs font-medium leading-4 text-success" role="status">
                  Verification email sent. Check your inbox.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm leading-5 text-muted">
        New to PayPage?{' '}
        <Link to="/signup" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Create account
        </Link>
      </p>
    </AuthScaffold>
  )
}
