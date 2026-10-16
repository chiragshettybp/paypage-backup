import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button } from '@heroui/react'
import { ArrowRight, KeyRound, Mail, MailCheck } from 'lucide-react'
import { errorMessage, validateEmail } from '../../../lib/validators'
import { useForgotPassword } from '../hooks/useAuthMutations'
import { captchaEnabled } from '../../../lib/captcha'
import { Turnstile } from '../../../components/Turnstile'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'
import { AuthField } from './AuthField'

export function ForgotPasswordForm() {
  const navigate = useNavigate()
  const forgot = useForgotPassword()

  const [email, setEmail] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!validateEmail(email)) {
      setFieldError('Enter a valid email address.')
      return
    }
    if (captchaEnabled() && !captchaToken) {
      setFormError('Please complete the CAPTCHA to continue.')
      return
    }
    setFieldError(null)
    setFormError(null)
    forgot.mutate(
      { email, captchaToken: captchaToken ?? undefined },
      {
        onSuccess: () => setSubmitted(true),
        onError: (mutationError: unknown) => setFormError(errorMessage(mutationError)),
      },
    )
  }

  if (submitted) {
    return (
      <AuthScaffold title="Check your email" backTo="/login">
        <AuthHero
          icon={<MailCheck aria-hidden="true" />}
          title="Check your email"
          subtitle={`We sent a reset link to ${email} if an account exists.`}
        />
        <AuthCard className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            The link expires soon and works once. Check spam if you do not see it in a few minutes.
          </p>
          <Button
            variant="secondary"
            fullWidth
            className="h-12 rounded-xl font-semibold"
            onPress={() => navigate('/login')}
          >
            Back to log in
          </Button>
        </AuthCard>
      </AuthScaffold>
    )
  }

  return (
    <AuthScaffold title="Forgot password" backTo="/login">
      <AuthHero
        icon={<KeyRound aria-hidden="true" />}
        title="Get a reset link"
        subtitle="Enter your email to get a reset link."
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
              id="forgot-email"
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
              error={fieldError}
              leadingIcon={<Mail aria-hidden="true" />}
              placeholder="you@example.com"
              autoComplete="email"
              inputMode="email"
              required
              showClear
              onClear={() => setEmail('')}
            />

            <Turnstile onToken={setCaptchaToken} className="flex justify-center" />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isPending={forgot.isPending}
              isDisabled={captchaEnabled() && !captchaToken}
              className="min-h-12 rounded-xl text-sm font-semibold"
            >
              Send reset link
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm text-muted">
        Remember your password?{' '}
        <Link to="/login" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Log in
        </Link>
      </p>
    </AuthScaffold>
  )
}
