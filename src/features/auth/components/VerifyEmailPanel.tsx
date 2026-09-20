import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { CheckCircle2, ExternalLink, MailCheck, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { supabase } from '../../../lib/supabase'
import { errorMessage } from '../../../lib/validators'
import { useResendVerification } from '../hooks/useAuthMutations'
import { AuthScaffold } from './AuthScaffold'
import { AuthHero } from './AuthHero'
import { AuthCard } from './AuthCard'

const COOLDOWN_SECONDS = 30

const MAIL_LINKS = [
  { label: 'Gmail', href: 'https://mail.google.com/' },
  { label: 'Outlook', href: 'https://outlook.live.com/mail/' },
  { label: 'Yahoo', href: 'https://mail.yahoo.com/' },
]

export function VerifyEmailPanel({ email }: { email: string }) {
  const navigate = useNavigate()
  const { refreshProfile } = useAuth()
  const resend = useResendVerification()
  const [cooldown, setCooldown] = useState(COOLDOWN_SECONDS)
  const [checking, setChecking] = useState(false)
  const [checkMessage, setCheckMessage] = useState<string | null>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  function handleResend() {
    if (cooldown > 0 || resend.isPending) return
    resend.mutate(email, { onSuccess: () => setCooldown(COOLDOWN_SECONDS) })
  }

  async function handleContinue() {
    setChecking(true)
    setCheckMessage(null)
    const { data } = await supabase.auth.getSession()
    if (data.session?.user.email_confirmed_at) {
      await refreshProfile()
      navigate('/onboarding', { replace: true })
      return
    }
    setChecking(false)
    setCheckMessage(
      'We have not confirmed your email yet. Open the link in your inbox and try again.',
    )
  }

  return (
    <AuthScaffold title="Verify Email" backTo="/login">
      <AuthHero
        icon={<MailCheck aria-hidden="true" />}
        title="Verify your email"
        subtitle="We are waiting for you to confirm your email address."
      />

      <AuthCard className="space-y-5">
        <div className="rounded-xl bg-surface-secondary px-4 py-3 text-center">
          <p className="text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
            Verification sent to
          </p>
          <p className="mt-0.5 break-all text-sm font-semibold leading-5 text-foreground">{email}</p>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-5 text-warning-soft-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>Waiting for verification. Click the link in the email to activate your account.</p>
        </div>

        <Button
          variant="primary"
          fullWidth
          isPending={checking}
          onPress={handleContinue}
          className="min-h-12 rounded-xl text-sm font-semibold"
        >
          I have verified, continue
          <CheckCircle2 className="size-4" aria-hidden="true" />
        </Button>

        {checkMessage ? (
          <p className="text-center text-xs font-medium leading-4 text-danger" role="alert">
            {checkMessage}
          </p>
        ) : null}

        <div className="space-y-2">
          <Button
            variant="secondary"
            fullWidth
            isPending={resend.isPending}
            isDisabled={cooldown > 0 || resend.isPending}
            onPress={handleResend}
            className="min-h-11 rounded-xl text-sm font-semibold"
          >
            {cooldown > 0 ? `Resend email in ${cooldown}s` : 'Resend verification email'}
          </Button>
          {resend.isSuccess ? (
            <p className="text-center text-xs font-medium leading-4 text-success" role="status">
              Verification email sent.
            </p>
          ) : null}
          {resend.isError ? (
            <p className="text-center text-xs font-medium leading-4 text-danger" role="alert">
              {errorMessage(resend.error)}
            </p>
          ) : null}
        </div>

        <div className="border-t border-separator pt-4">
          <p className="mb-2 text-center text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
            Open your inbox
          </p>
          <div className="grid grid-cols-3 gap-2">
            {MAIL_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-border bg-surface-secondary px-2 text-xs font-semibold leading-4 text-foreground transition-colors hover:border-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {link.label}
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </AuthCard>

      <p className="mt-6 text-center text-sm leading-5 text-muted">
        Wrong address?{' '}
        <Link to="/signup" className="rounded font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Start over
        </Link>
      </p>
    </AuthScaffold>
  )
}
