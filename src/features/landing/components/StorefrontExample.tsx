import { StorefrontRenderer } from '../../storefront/components/StorefrontRenderer'
import { StorefrontTheme } from '../../storefront/components/StorefrontTheme'
import { EXAMPLE_STOREFRONT, EXAMPLE_USERNAME } from '../lib/example'
import { Eyebrow } from '../../../components/ui/Eyebrow'

export function StorefrontExample() {
  return (
    <section id="example" className="container-marketing scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <Eyebrow>Example</Eyebrow>
        <h2 className="mt-4 text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
          This is what your PayPage looks like
        </h2>
        <p className="mt-2 text-sm leading-5 text-muted sm:text-base sm:leading-6">
          A preview of a creator storefront — mobile-first, themeable and ready to sell. This is an
          illustrative example, not a real account.
        </p>
      </div>

      <div className="card mt-10 overflow-hidden !p-0">
        <div className="flex items-center gap-1.5 border-b border-border bg-surface-secondary px-4 py-3">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-danger/50" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-warning/60" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-success/50" />
          <span className="ml-3 truncate rounded-md bg-surface px-3 py-1 text-xs leading-4 text-muted">
            paypage.com/@{EXAMPLE_USERNAME}
          </span>
        </div>

        <div inert className="pointer-events-none select-none">
          <StorefrontTheme accentColor={EXAMPLE_STOREFRONT.config?.accentColor}>
            <div className="mx-auto w-full max-w-[390px]">
              <StorefrontRenderer data={EXAMPLE_STOREFRONT} interactive={false} />
            </div>
          </StorefrontTheme>
        </div>
      </div>
    </section>
  )
}