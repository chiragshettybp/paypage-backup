import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'

export function LandingCta() {
  const navigate = useNavigate()

  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="relative isolate overflow-hidden rounded-3xl border border-border bg-accent-soft px-6 py-12 text-center sm:px-12 sm:py-16">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Ready to share one link that sells?
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-muted sm:text-base">
          Claim your username, add your first product or session, and start earning from your
          audience.
        </p>
        <div className="mt-8 flex justify-center">
          <Button size="lg" variant="primary" onPress={() => navigate('/signup')}>
            Create your PayPage
          </Button>
        </div>
      </div>
    </section>
  )
}
