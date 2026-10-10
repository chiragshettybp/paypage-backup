import { LayoutTemplate, PackagePlus, Share2 } from 'lucide-react'
import { Card } from '../../../components/ui/Card'
import { Eyebrow } from '../../../components/ui/Eyebrow'

const STEPS = [
  {
    icon: LayoutTemplate,
    title: 'Create your PayPage',
    description:
      'Claim your username and get a ready-made storefront. Make it yours with a hero, tagline, and accent color.',
  },
  {
    icon: PackagePlus,
    title: 'Add products & sessions',
    description:
      'Upload digital products with instant delivery, or open 1:1 sessions with the time slots you want to offer.',
  },
  {
    icon: Share2,
    title: 'Share one link',
    description:
      'Drop your link in bio and get paid. Earnings land in your balance, net of fees, after every sale.',
  },
]

export function HowItWorks() {
  return (
    <section className="container-marketing py-16 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <Eyebrow>How it works</Eyebrow>
        <h2 className="mt-4 text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          How PayPage works
        </h2>
        <p className="mt-2 text-sm leading-5 text-muted sm:text-base sm:leading-6">
          Everything you need to sell your work from a single link.
        </p>
      </div>

      <ol className="mt-10 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <Card key={step.title} as="li" padding="md">
            <span className="inline-flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
              <step.icon className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-4 text-xs font-semibold uppercase leading-4 tracking-wider text-muted">
              Step {index + 1}
            </p>
            <h3 className="mt-1.5 text-base font-semibold leading-6 tracking-tight text-foreground">{step.title}</h3>
            <p className="mt-2 text-sm leading-5 text-muted">{step.description}</p>
          </Card>
        ))}
      </ol>
    </section>
  )
}
