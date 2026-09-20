import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Sparkles } from 'lucide-react'

export function LandingHero() {
  const navigate = useNavigate()

  return (
    <section className="relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-20 bg-gradient-to-b from-accent-soft via-background to-background"
      />
      <div
        aria-hidden="true"
        className="absolute -top-32 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-accent/20 blur-3xl"
      />

      <div className="lg:mx-auto lg:grid lg:max-w-6xl lg:grid-cols-2 lg:items-center lg:gap-12 lg:px-8 lg:py-16">
        <div className="lg:order-first">
          <video
            src="/hero-video.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-label="PayPage demo"
            className="pointer-events-none block h-auto w-full bg-surface-secondary lg:rounded-2xl lg:shadow-2xl"
          />
        </div>

        <div className="mx-auto max-w-4xl px-4 pb-16 pt-8 text-center sm:px-6 lg:max-w-none lg:px-0 lg:pb-0 lg:pt-0 lg:text-left">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            One link to sell your work
          </span>

          <h1 className="mt-5 text-balance text-4xl font-bold tracking-tight text-foreground sm:text-5xl xl:text-6xl">
            Your link in bio, <span className="text-accent">built to sell.</span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-pretty text-base text-muted sm:text-lg lg:mx-0">
            PayPage gives creators a beautiful storefront for digital products and 1:1 sessions. No
            subscriptions — PayPage only earns when you do.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
            <Button size="lg" variant="primary" onPress={() => navigate('/signup')}>
              Create your PayPage
            </Button>
            <Button
              size="lg"
              variant="tertiary"
              onPress={() => document.getElementById('example')?.scrollIntoView()}
            >
              See an example
            </Button>
          </div>

          <p className="mt-4 text-xs text-muted">
            0% upfront · Pay only when you earn · Set up in minutes
          </p>
        </div>
      </div>
    </section>
  )
}