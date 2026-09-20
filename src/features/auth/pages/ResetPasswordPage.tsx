import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button } from '@heroui/react'
import { ShieldAlert } from 'lucide-react'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { useAuth } from '../../../hooks/useAuth'
import { AuthScaffold } from '../components/AuthScaffold'
import { AuthHero } from '../components/AuthHero'
import { AuthCard } from '../components/AuthCard'
import { ResetPasswordForm } from '../components/ResetPasswordForm'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const { session, loading } = useAuth()

  if (loading) return <FullPageLoader label="Checking your reset link…" />

  if (!session) {
    return (
      <AuthScaffold title="Reset Password" backTo="/forgot-password">
        <AuthHero
          icon={<ShieldAlert aria-hidden="true" />}
          title="Reset link invalid or expired"
          subtitle="Password reset links are single-use and expire quickly. Request a new one to continue."
        />
        <AuthCard className="space-y-4">
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                If you already set a new password, log in with it instead.
              </Alert.Description>
            </Alert.Content>
          </Alert>
          <Button
            variant="primary"
            fullWidth
            className="h-12 rounded-xl font-semibold"
            onPress={() => navigate('/forgot-password')}
          >
            Request a new link
          </Button>
          <Link
            to="/login"
            className="block rounded text-center text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Back to log in
          </Link>
        </AuthCard>
      </AuthScaffold>
    )
  }

  return <ResetPasswordForm />
}
