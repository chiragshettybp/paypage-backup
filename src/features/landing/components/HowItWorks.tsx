import { LayoutTemplate, PackagePlus, Share2 } from 'lucide-react'

const STEPS = [
  {
    icon: LayoutTemplate,
    title: 'Create your PayPage',
    description:
      'Claim your username and get a ready-made storefront. Make it yours with a hero, tagline and accent colour.',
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
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
          How it works
        </span>
        <h2 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          How PayPage works
        </h2>
        <p className="mt-2 text-sm text-muted sm:text-base">
          Everything you need to sell your work from a single link.
        </p>
      </div>

      <ol className="mt-10 grid gap-6 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="rounded-2xl border border-border bg-surface p-6 shadow-sm"
          >
            <span className="inline-flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground">
              <step.icon className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
              Step {index + 1}
            </p>
            <h3 className="mt-1 text-base font-semibold text-foreground">{step.title}</h3>
            <p className="mt-2 text-sm text-muted">{step.description}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
