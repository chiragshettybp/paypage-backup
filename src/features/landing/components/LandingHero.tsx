import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { cn } from '../../../lib/utils'

const PHONE_SCREEN_IMAGE = '/hero-iphone-image.jpeg'

const DESKTOP_MASCOT_IMAGE =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuAIlQQi-iwmC--EifZHVXJT3SmPCZmMP89SgSKAWBLfIT8DrYFbAZNHwTYh-pyuEK4K2ukSGiqax4ikA-n2H79ZmneMA20fdnHBu2nuOtB_M9aq8GITpvwjp_XGMiZf_J8LjP9RBpB6cm1gtZEORnR7zBVUWRGP2nn80DJDi7CjVkCUmfQXiHMMRi7SFpg36CTfVpyO1_v0aW67GV1yttIwVXBoEpNUBrO4OTTjtfDQWyD6LYUSltLeSHeAwStexW8FZw'

const MOBILE_MASCOT_IMAGE =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuBC0LmwnfQhzBZGUDkRf2uag9ykc51TFtw1dWfdQTaoCK0fDrAouJHUi9ArnTM9wYJ6q4X333aOaCgGwrQDmghsoEyi4wJ1p4_KFD7H2gYZ3dVov2dSiKqQ66wuzBkkRnpWtNLE5xSPtPBHQ_PcdKiQpU31YXrN3sGREjcwxAUwqRywpVav36ZmlTqRuSo9Bn9IjhLvWBlktCHyt2V82ujWUcPCkPXm53ykny1096F2xhKah2sNjqeN7Z0px7od8T74Ow'

function HeroQrCode({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      shapeRendering="crispEdges"
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect fill="black" height="30" rx="3" width="30" x="0" y="0"></rect>
      <rect fill="white" height="20" rx="1.5" width="20" x="5" y="5"></rect>
      <rect fill="black" height="12" rx="1" width="12" x="9" y="9"></rect>
      <rect fill="black" height="30" rx="3" width="30" x="70" y="0"></rect>
      <rect fill="white" height="20" rx="1.5" width="20" x="75" y="5"></rect>
      <rect fill="black" height="12" rx="1" width="12" x="79" y="9"></rect>
      <rect fill="black" height="30" rx="3" width="30" x="0" y="70"></rect>
      <rect fill="white" height="20" rx="1.5" width="20" x="5" y="75"></rect>
      <rect fill="black" height="12" rx="1" width="12" x="9" y="79"></rect>
      <rect height="6" rx="1" width="6" x="36" y="6"></rect>
      <rect height="6" rx="1" width="6" x="48" y="6"></rect>
      <rect height="6" rx="1" width="6" x="58" y="6"></rect>
      <rect height="6" rx="1" width="6" x="6" y="36"></rect>
      <rect height="6" rx="1" width="6" x="6" y="48"></rect>
      <rect height="6" rx="1" width="6" x="6" y="58"></rect>
      <rect height="18" rx="2" width="18" x="41" y="41"></rect>
      <rect fill="white" height="10" rx="1" width="10" x="45" y="45"></rect>
      <rect fill="black" height="4" rx="0.5" width="4" x="48" y="48"></rect>
      <rect height="6" rx="1" width="6" x="34" y="20"></rect>
      <rect height="6" rx="1" width="6" x="46" y="20"></rect>
      <rect height="6" rx="1" width="6" x="58" y="20"></rect>
      <rect height="6" rx="1" width="6" x="20" y="34"></rect>
      <rect height="6" rx="1" width="6" x="20" y="46"></rect>
      <rect height="6" rx="1" width="6" x="20" y="58"></rect>
      <rect height="6" rx="1" width="6" x="34" y="68"></rect>
      <rect height="6" rx="1" width="8" x="46" y="68"></rect>
      <rect height="6" rx="1" width="6" x="58" y="68"></rect>
      <rect height="6" rx="1" width="8" x="70" y="40"></rect>
      <rect height="8" rx="1" width="6" x="84" y="40"></rect>
      <rect height="6" rx="1" width="6" x="72" y="52"></rect>
      <rect height="6" rx="1" width="6" x="84" y="56"></rect>
      <rect height="6" rx="1" width="8" x="68" y="76"></rect>
      <rect height="6" rx="1" width="8" x="82" y="72"></rect>
      <rect height="6" rx="1" width="6" x="76" y="86"></rect>
      <rect height="6" rx="1" width="10" x="44" y="82"></rect>
    </svg>
  )
}

interface PhoneMockupProps {
  className?: string
  image: string
  roundedBottom?: boolean
}

function PhoneMockup({ className, image, roundedBottom = false }: PhoneMockupProps) {
  return (
    <div
      className={cn('flex select-none flex-col overflow-hidden bg-black pb-0', className)}
      data-purpose="iphone-frame"
    >
      <div
        className={cn(
          'relative w-full overflow-hidden border border-neutral-800 bg-neutral-900',
          roundedBottom ? 'rounded-[40px]' : 'rounded-t-[40px]',
        )}
      >
        <img
          src={image}
          alt="PayPage creator storefront preview"
          className="block h-auto w-full object-top"
        />
      </div>
    </div>
  )
}

function QrBadge({ className }: { className?: string }) {
  const [scanning, setScanning] = useState(false)

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const start = window.setTimeout(() => setScanning(true), 1200)
    const done = window.setTimeout(() => setScanning(false), 2450)
    return () => {
      window.clearTimeout(start)
      window.clearTimeout(done)
    }
  }, [])

  return (
    <div
      className={cn('qr-jump rounded-2xl sm:rounded-3xl', className)}
      data-purpose="qr-badge"
      role="img"
      aria-label="PayPage creator QR code"
    >
      <span aria-hidden="true" className="qr-badge-halo"></span>
      <div className="qr-badge relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border border-neutral-100 bg-white p-2.5 sm:rounded-3xl">
        <span className="relative block h-full w-full overflow-hidden rounded-xl text-black">
          <HeroQrCode className="h-full w-full fill-current" />
          {scanning ? (
            <>
              <span aria-hidden="true" className="qr-badge-scan"></span>
              <span aria-hidden="true" className="qr-badge-flash"></span>
            </>
          ) : null}
        </span>
      </div>
    </div>
  )
}

export function LandingHero() {
  return (
    <>
      <section
        data-purpose="hero-section"
        className="relative hidden overflow-hidden lg:block lg:h-[calc(100vh-4rem)] supports-[height:100dvh]:lg:h-[calc(100dvh-4rem)]"
      >
        <div className="mx-auto flex h-full max-w-7xl flex-col justify-center px-6 sm:px-8 lg:px-12">
          <div className="grid h-full w-full grid-cols-12 items-center gap-8 lg:gap-12">
            <div
              className="hero-reveal relative col-span-6 flex flex-col items-center justify-center"
              style={{ animationDelay: '0ms' }}
              data-purpose="phone-mockup-wrapper"
            >
              <div className="relative flex w-fit max-h-[75vh] flex-col items-center pt-6">
                <QrBadge className="qr-badge-shadow absolute top-0 z-0 h-24 w-24 sm:h-28 sm:w-28" />
                <PhoneMockup
                  className="iphone-chassis relative z-10 w-[270px] max-h-[72vh] rounded-[46px] p-[6px] sm:w-[290px] lg:w-[310px]"
                  image={PHONE_SCREEN_IMAGE}
                />
              </div>
            </div>

            <div
              className="col-span-6 flex flex-col items-center text-center lg:items-start lg:pl-6 lg:text-left"
              data-purpose="content-column"
            >
              <header
                className="hero-reveal mb-5 flex justify-center lg:justify-start"
                style={{ animationDelay: '80ms' }}
                data-purpose="brand-logo"
              >
                <div className="animate-mascot transition-transform duration-[var(--motion-slow)] hover:scale-105">
                  <img
                    src={DESKTOP_MASCOT_IMAGE}
                    alt="PayPage Mascot"
                    className="h-20 w-auto object-contain drop-shadow-[0_8px_24px_rgba(250,204,21,0.35)] sm:h-24"
                  />
                </div>
              </header>

              <div
                className="hero-reveal mb-6 max-w-xl"
                style={{ animationDelay: '160ms' }}
                data-purpose="headline-container"
              >
                <h1 className="mb-5 text-4xl font-extrabold leading-[1.12] tracking-tight text-neutral-950 sm:text-5xl lg:text-6xl">
                  One link.
                  <br />
                  Everything you sell.
                </h1>
                <p className="max-w-lg text-base font-normal leading-relaxed text-neutral-600 sm:text-lg lg:text-xl">
                  Set up your PayPage in minutes.
                  <br />
                  Customize your link and start selling.
                </p>
              </div>

              <div
                data-purpose="cta-container"
                className="hero-reveal"
                style={{ animationDelay: '240ms' }}
              >
                <Link
                  to="/signup"
                  className="press-spring btn-sheen group inline-flex items-center justify-center rounded-full bg-neutral-950 px-9 py-4 text-base font-bold text-white shadow-md hover:shadow-xl sm:text-lg"
                >
                  <span>Create your PayPage</span>
                  <ArrowRight
                    className="ml-2 h-4 w-4 transition-transform duration-[var(--motion-normal)] group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section
        data-purpose="hero-section"
        className="relative flex w-full flex-col items-center overflow-x-hidden px-4 pb-12 pt-8 text-center lg:hidden"
      >
        <header
          className="hero-reveal mb-6 flex items-center justify-center"
          style={{ animationDelay: '0ms' }}
          data-purpose="brand-logo"
        >
          <img
            src={MOBILE_MASCOT_IMAGE}
            alt="PayPage Mascot"
            className="h-20 w-auto object-contain drop-shadow-[0_4px_16px_rgba(229,172,0,0.25)]"
          />
        </header>

        <div
          className="hero-reveal mx-auto mb-6 max-w-md"
          style={{ animationDelay: '80ms' }}
          data-purpose="headline-container"
        >
          <h1 className="mb-3 text-3xl font-extrabold leading-tight tracking-tight text-neutral-900 sm:text-4xl">
          One link.
          <br />
          Everything you sell.
        </h1>
        <p className="px-2 text-sm font-normal leading-relaxed text-neutral-600 sm:text-base">
          Set up your PayPage in minutes.
          <br />
          Customize your link and start selling.
        </p>
        </div>

        <div
          className="hero-reveal mb-10"
          style={{ animationDelay: '160ms' }}
          data-purpose="cta-container"
        >
          <Link
            to="/signup"
            className="press-spring btn-sheen inline-flex items-center justify-center rounded-full bg-neutral-950 px-8 py-3.5 text-sm font-bold text-white shadow-md sm:text-base"
          >
            Create your PayPage
          </Link>
        </div>

        <div
          className="hero-reveal relative flex w-full max-w-sm flex-col items-center pt-8"
          style={{ animationDelay: '240ms' }}
          data-purpose="phone-mockup-wrapper"
        >
          <QrBadge className="qr-badge-shadow-compact absolute top-0 z-0 h-28 w-28" />
          <PhoneMockup
            roundedBottom
            className="iphone-chassis-compact relative z-10 w-[290px] rounded-[44px] p-[5px] sm:w-[315px]"
            image={PHONE_SCREEN_IMAGE}
          />
        </div>
      </section>
    </>
  )
}