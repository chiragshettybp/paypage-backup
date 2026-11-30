import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { APP_NAME, TAGLINE } from '../../../lib/constants'
import { useSeo } from '../../../lib/seo'
import { PublicFooterWithGradient } from '../../../components/layout/PublicFooterWithGradient'
import { CrowdSection } from '../../../components/ui/CrowdCanvas'
import { LandingMascot } from '../components/LandingMascot'
import PricingPlans from '../components/LandingPricingTiers'
import { LandingShowcase } from '../components/LandingShowcase'
import { LandingSocialProof } from '../components/LandingSocialProof'
import { PayPageComparison } from '../components/PayPageComparison'
import { StorefrontPreviewPhone } from '../components/StorefrontPreviewPhone'

/**
 * Marketing landing. The first screen is a single viewport-tall splash
 * (header -> mascot/headline -> phone -> opaque panel) whose vertical space is
 * distributed with flex + `clamp`, keeping the cards, CTA and trust row anchored
 * near the bottom. A second section (`LandingShowcase`) follows below the fold,
 * so it only appears once the visitor scrolls. Short viewports scroll naturally.
 */
export function LandingPage() {
  useSeo({
    title: `${APP_NAME} — ${TAGLINE}`,
    description:
      'One link. Everything you sell. Sell digital products and 1:1 sessions with a PayPage storefront — paid by Indian and international customers, payouts straight to your bank.',
    path: '/',
  })
  const navigate = useNavigate()

  return (
    <div className="landing-shell bg-[#F5F6F7]">
      <div className="landing-firstview">
        <div
          className="mx-auto w-full max-w-[430px] px-[clamp(14px,4.5vw,20px)] pt-[var(--landing-hero-pt)]"
          data-region="hero"
        >
          <LandingMascot />

          <section className="mt-[var(--landing-copy-mt)] text-center" data-purpose="hero-copy">
            <h1 className="text-[clamp(20px,min(8.4vw,4.2svh),32px)] font-extrabold leading-[1.1] tracking-[-0.7px] text-[#111111]">
              One Link.
              <br />
              Everything you sell.
            </h1>
            <p className="mx-auto mt-2 max-w-[300px] text-[clamp(12px,min(3.7vw,2.4svh),14px)] leading-[1.4] text-[#737373]">
              Set up in under 3 minutes. No code.
              <br />
              Start earning today.
            </p>
          </section>
        </div>

        <StorefrontPreviewPhone />

        <div
          className="relative z-10 mx-auto w-full max-w-[430px] bg-[#F5F6F7] px-[clamp(14px,4.5vw,20px)] pt-[var(--landing-panel-pt)] pb-[var(--landing-panel-pb)] shadow-[0_-16px_36px_-20px_rgba(0,0,0,0.28)]"
          style={{ marginTop: 'calc(var(--landing-overlap) * -1)' }}
          data-purpose="pricing-panel"
        >
          <PricingPlans />

          <section className="pt-[var(--landing-cta-pt)]" data-purpose="primary-call-to-action">
            <Button
              variant="primary"
              size="lg"
              className="min-h-[clamp(44px,6svh,52px)] w-full rounded-full text-[clamp(13px,3.6vw,14px)] font-bold tracking-wide"
              style={
                {
                  '--button-bg': '#111111',
                  '--button-bg-hover': '#2b2b2b',
                  '--button-bg-pressed': '#1c1c1c',
                  '--button-fg': '#ffffff',
                } as CSSProperties
              }
              onPress={() => navigate('/signup')}
            >
              Create your PayPage
            </Button>
          </section>

          <LandingSocialProof />
        </div>
      </div>

      <LandingShowcase />
      <PayPageComparison />
      <PublicFooterWithGradient />
      <CrowdSection />
    </div>
  )
}
