import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'

export function LandingCta() {
  const navigate = useNavigate()

  return (
    <section className="container-marketing py-16 sm:py-20">
      <div className="relative isolate overflow-hidden rounded-2xl border border-border bg-accent-soft px-6 py-12 text-center shadow-sm sm:px-12 sm:py-16">
        <h2 className="mx-auto max-w-xl text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          Ready to share one link that sells?
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-5 text-muted sm:text-base sm:leading-6">
          Claim your username, add your first product or session, and share your link with your
          audience.
        </p>
        <div className="mt-8 flex justify-center">
          <Button size="lg" variant="primary" className="min-h-12" onPress={() => navigate('/signup')}>
            Create your PayPage
          </Button>
        </div>
      </div>
    </section>
  )
}
