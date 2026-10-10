import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { MailCheck, ShieldAlert } from 'lucide-react'
import { InlineLoader } from '../../../components/ui/LoadingState'
import { useAuth } from '../../../hooks/useAuth'
import { AuthScaffold } from '../components/AuthScaffold'
import { AuthHero } from '../components/AuthHero'
import { AuthCard } from '../components/AuthCard'

function readHashParams(): URLSearchParams {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
  return new URLSearchParams(hash)
}

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { session, loading, profileLoading, isProfileComplete } = useAuth()

  const hashParams = readHashParams()
  const errorCode = searchParams.get('error_code') ?? hashParams.get('error_code')
  const errorDescription =
    searchParams.get('error_description') ?? hashParams.get('error_description')
  const hasError = Boolean(errorCode || errorDescription)
  const resolved = !loading && !profileLoading

  useEffect(() => {
    if (hasError) return
    if (resolved && session) {
      navigate(isProfileComplete ? '/dashboard' : '/onboarding', { replace: true })
    }
  }, [hasError, resolved, session, isProfileComplete, navigate])

  if (hasError || (resolved && !session)) {
    return (
      <AuthScaffold title="Verify email" backTo="/login" showBack={false}>
        <AuthHero
          icon={<ShieldAlert aria-hidden="true" />}
          title="We couldn't confirm your link"
          subtitle={
            errorDescription ??
            'This link is invalid or expired. Request a new one.'
          }
        />
        <AuthCard className="space-y-4">
          <Button
            variant="primary"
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
    <AuthScaffold title="Verify email" backTo="/login" showBack={false}>
      <AuthHero
        icon={<MailCheck aria-hidden="true" />}
        title="Checking your link…"
        subtitle="Hold on while we check your link."
      />
      <AuthCard className="flex items-center justify-center py-8">
        <InlineLoader label="Checking your link…" />
      </AuthCard>
    </AuthScaffold>
  )
}
