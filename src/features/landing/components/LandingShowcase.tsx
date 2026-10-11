import { Eyebrow } from '../../../components/ui/Eyebrow'
import PhoneMockupBasic from '../../../components/ui/PhoneMockupBasic'

/**
 * Second landing screen. It sits below the viewport-tall splash, so it is only
 * revealed once the visitor scrolls. A three-phone carousel shuffles through the
 * storefront example slides (/slide1.png … /slide6.png).
 */
export function LandingShowcase() {
  return (
    <section
      className="border-t border-[#E7E7E9] bg-white px-[clamp(16px,5vw,40px)] py-[clamp(48px,9vh,96px)]"
      data-purpose="landing-showcase"
    >
      <div className="mx-auto max-w-2xl text-center">
        <Eyebrow>Example</Eyebrow>
        <h2 className="mt-4 text-[clamp(22px,5vw,30px)] font-bold leading-[1.15] tracking-tight text-[#111111]">
          See what your PayPage could look like
        </h2>
        <p className="mx-auto mt-2 max-w-md text-[clamp(13px,3.4vw,15px)] leading-relaxed text-[#777777]">
          A preview of a creator storefront — mobile-first, themeable, and ready to sell.
        </p>
      </div>

      <div className="mt-[clamp(32px,7vh,56px)]">
        <PhoneMockupBasic />
      </div>
    </section>
  )
}
