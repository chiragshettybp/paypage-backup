import { Card } from '@heroui/react'
import { Logo } from '../../../components/ui/Logo'
import { OnboardingWizard } from '../components/OnboardingWizard'

export function OnboardingPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-16 items-center px-4 sm:px-6">
        <Logo to="/" />
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-4 sm:px-6">
        <Card>
          <Card.Content className="p-6 sm:p-8">
            <OnboardingWizard />
          </Card.Content>
        </Card>
      </main>
    </div>
  )
}
