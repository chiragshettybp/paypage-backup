import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Logo } from '../../../components/ui/Logo'
import { Card } from '../../../components/ui/Card'
import { FullPageLoader } from '../../../components/ui/LoadingState'
import { OnboardingWizard } from '../components/OnboardingWizard'
import { useAuth } from '../../../hooks/useAuth'

export function OnboardingPage() {
  const { loading, profileLoading, isProfileComplete } = useAuth()
  // Remember whether the profile was already complete when the wizard was
  // entered. Without this, finishing an early step (e.g. username) flips
  // isProfileComplete mid-wizard and bounces the user to /dashboard before
  // the later steps (social links, finish) ever render.
  const [enteredComplete, setEnteredComplete] = useState<boolean | null>(null)

  useEffect(() => {
    if (!loading && !profileLoading && enteredComplete === null) {
      setEnteredComplete(isProfileComplete)
    }
  }, [loading, profileLoading, isProfileComplete, enteredComplete])

  if (loading || profileLoading || enteredComplete === null) return <FullPageLoader />
  if (isProfileComplete && enteredComplete) return <Navigate to="/dashboard" replace />

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-16 items-center px-4 sm:px-6">
        <Logo to="/" />
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        <Card padding="lg">
          <OnboardingWizard />
        </Card>
      </main>
    </div>
  )
}
