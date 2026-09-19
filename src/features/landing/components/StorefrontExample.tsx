import { StorefrontCatalog } from '../../storefront/components/StorefrontCatalog'
import { StorefrontBanner, StorefrontHero } from '../../storefront/components/StorefrontHero'
import { StorefrontTheme } from '../../storefront/components/StorefrontTheme'
import {
  EXAMPLE_CONFIG,
  EXAMPLE_PRODUCTS,
  EXAMPLE_PROFILE,
  EXAMPLE_SESSIONS,
  EXAMPLE_USERNAME,
} from '../lib/example'

export function StorefrontExample() {
  return (
    <section id="example" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
          Example
        </span>
        <h2 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          This is what your PayPage looks like
        </h2>
        <p className="mt-2 text-sm text-muted sm:text-base">
          A preview of a creator storefront — mobile-first, themeable and ready to sell. This is an
          illustrative example, not a real account.
        </p>
      </div>

      <div className="mt-10 overflow-hidden rounded-3xl border border-border bg-surface shadow-xl">
        <div className="flex items-center gap-1.5 border-b border-border bg-surface-secondary px-4 py-3">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-danger/50" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-warning/60" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-success/50" />
          <span className="ml-3 truncate rounded-md bg-surface px-3 py-1 text-xs text-muted">
            paypage.com/@{EXAMPLE_USERNAME}
          </span>
        </div>

        <div inert className="pointer-events-none select-none">
          <StorefrontTheme accentColor={EXAMPLE_CONFIG.accentColor}>
            <StorefrontBanner text={EXAMPLE_CONFIG.bannerText} />
            <StorefrontHero profile={EXAMPLE_PROFILE} config={EXAMPLE_CONFIG} />
            <div className="px-4 py-8 sm:px-6">
              <StorefrontCatalog
                username={EXAMPLE_USERNAME}
                config={EXAMPLE_CONFIG}
                products={EXAMPLE_PRODUCTS}
                sessions={EXAMPLE_SESSIONS}
              />
            </div>
          </StorefrontTheme>
        </div>
      </div>
    </section>
  )
}
