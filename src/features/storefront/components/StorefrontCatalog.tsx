import { PackageOpen, CalendarClock } from 'lucide-react'
import type { StorefrontConfig, StorefrontProduct, StorefrontSession } from '../../../lib/types'
import { EmptyState } from '../../../components/ui/EmptyState'
import { StorefrontSection } from './StorefrontSection'
import { StorefrontProductCard } from './StorefrontProductCard'
import { StorefrontSessionCard } from './StorefrontSessionCard'

interface StorefrontCatalogProps {
  username: string
  creatorId: string | null
  config: StorefrontConfig
  products: StorefrontProduct[]
  sessions: StorefrontSession[]
  showEmptyStates?: boolean
}

export function StorefrontCatalog({
  username,
  creatorId,
  config,
  products,
  sessions,
  showEmptyStates = false,
}: StorefrontCatalogProps) {
  const hasProducts = config.showProducts && products.length > 0
  const hasSessions = config.showSessions && sessions.length > 0

  if (!hasProducts && !hasSessions) {
    if (!showEmptyStates) return null
    return (
      <EmptyState
        icon={PackageOpen}
        title="Nothing here yet"
        description="This creator hasn’t published any products or sessions. Check back soon."
      />
    )
  }

  return (
    <div className="space-y-10">
      {config.showProducts ? (
        <StorefrontSection id="products" title="Digital products" subtitle="Instant downloads">
          {products.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <StorefrontProductCard key={product.id} username={username} product={product} />
              ))}
            </ul>
          ) : showEmptyStates ? (
            <EmptyState
              icon={PackageOpen}
              title="No products yet"
              description="Published digital products will appear here."
            />
          ) : null}
        </StorefrontSection>
      ) : null}

      {config.showSessions ? (
        <StorefrontSection id="sessions" title="1:1 sessions" subtitle="Book time with a creator">
          {sessions.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sessions.map((session) => (
                <StorefrontSessionCard key={session.id} username={username} session={session} />
              ))}
            </ul>
          ) : showEmptyStates ? (
            <EmptyState
              icon={CalendarClock}
              title="No sessions yet"
              description="Active 1:1 sessions will appear here."
            />
          ) : null}
        </StorefrontSection>
      ) : null}

      {config.showTestimonials && creatorId ? (
        <TestimonialsCarousel
          creatorId={creatorId}
          username={username}
          hostTheme={config.theme ?? DEFAULT_STOREFRONT_THEME}
          heading="What students and buyers say"
        />
      ) : null}
    </div>
  )
}
