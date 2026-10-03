import { APP_NAME, TAGLINE } from '../../../lib/constants'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { LandingHero } from '../components/LandingHero'
import { HowItWorks } from '../components/HowItWorks'
import { StorefrontPhoneSlider } from '../components/StorefrontPhoneSlider'
import { PricingSection } from '../components/PricingSection'
import { LandingCta } from '../components/LandingCta'

export function LandingPage() {
  useDocumentTitle(`${APP_NAME} — ${TAGLINE}`)

  return (
    <div>
      <LandingHero />
      <HowItWorks />
      <StorefrontPhoneSlider />
      <PricingSection />
      <LandingCta />
    </div>
  )
}
