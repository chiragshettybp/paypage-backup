import { Logo } from '../../../components/ui/Logo'
import { Card } from '../../../components/ui/Card'
import { OnboardingWizard } from '../components/OnboardingWizard'

export function OnboardingPage() {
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
