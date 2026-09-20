import { useState } from 'react'
import { OnboardingStepFinish } from './OnboardingStepFinish'
import { OnboardingStepPayPage } from './OnboardingStepPayPage'
import { OnboardingStepProfile } from './OnboardingStepProfile'
import { OnboardingStepUsername } from './OnboardingStepUsername'
import { OnboardingStepper } from './OnboardingStepper'

export function OnboardingWizard() {
  const [step, setStep] = useState(1)

  return (
    <div className="space-y-8">
      <OnboardingStepper current={step} total={4} />
      {step === 1 ? <OnboardingStepProfile onNext={() => setStep(2)} /> : null}
      {step === 2 ? <OnboardingStepUsername onBack={() => setStep(1)} onNext={() => setStep(3)} /> : null}
      {step === 3 ? (
        <OnboardingStepPayPage onBack={() => setStep(2)} onNext={() => setStep(4)} />
      ) : null}
      {step === 4 ? <OnboardingStepFinish /> : null}
    </div>
  )
}
