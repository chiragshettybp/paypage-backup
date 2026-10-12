const PHONE_SCREEN_IMAGE = '/hero-iphone-image.jpeg'

/**
 * Centered storefront phone. Width tracks the fluid `--landing-phone-w` token
 * (viewport width + height aware, defined by `.landing-shell`), so the phone and
 * the pricing panel overlap scale together on any screen. The phone keeps its
 * native 740x1600 aspect and its lower portion continues behind the panel.
 */
export function StorefrontPreviewPhone() {
  return (
    <section
      className="relative z-0 mt-auto flex justify-center pt-[var(--landing-phone-pt)]"
      data-purpose="mobile-mockup-presentation"
    >
      <div className="relative w-[var(--landing-phone-w)] aspect-[740/1600]">
        <div className="h-full w-full overflow-hidden rounded-[clamp(22px,7vw,30px)] border-[8px] border-neutral-900 bg-black shadow-[0_22px_50px_-16px_rgba(0,0,0,0.45)]">
          <img
            src={PHONE_SCREEN_IMAGE}
            alt="PayPage creator storefront preview"
            className="h-full w-full object-cover object-top"
            loading="lazy"
          />
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-2 h-1.5 w-14 -translate-x-1/2 rounded-full bg-black/90"
          />
        </div>
      </div>
    </section>
  )
}
