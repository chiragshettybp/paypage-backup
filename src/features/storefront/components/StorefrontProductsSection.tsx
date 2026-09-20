import type { StorefrontProduct, StorefrontTheme } from '../../../lib/types'
import { StorefrontDigitalProductCard } from './StorefrontDigitalProductCard'

interface StorefrontProductsSectionProps {
  username: string
  products: StorefrontProduct[]
  contentType: StorefrontTheme['contentType']
  interactive?: boolean
  hidden?: boolean
}

export function StorefrontProductsSection({
  username,
  products,
  contentType,
  interactive = true,
  hidden = false,
}: StorefrontProductsSectionProps) {
  if (hidden || products.length === 0) return null

  const gridMode = contentType === 'grid'

  return (
    <section className="pt-2" data-purpose="digital-products-section">
      <div className="mb-2.5 flex items-center justify-between px-0.5">
        <div className="flex items-center space-x-1.5">
          <h2 className="text-sm font-bold tracking-tight" style={{ color: 'var(--storefront-primary-text)' }}>
            Digital Products
          </h2>
          <span
            className="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              backgroundColor: 'var(--storefront-badge-bg)',
              borderColor: 'var(--storefront-badge-text)',
              color: 'var(--storefront-badge-text)',
            }}
          >
            {products.length} available
          </span>
        </div>
      </div>
      {gridMode ? (
        <ul className="grid grid-cols-2 gap-2.5">
          {products.map((product) => (
            <StorefrontDigitalProductCard
              key={product.id}
              username={username}
              product={product}
              interactive={interactive}
              compact
            />
          ))}
        </ul>
      ) : (
        <div className="no-scrollbar min-w-0 overflow-x-auto">
          <ul className="flex w-max gap-3 pb-2" aria-label="Digital products">
            {products.map((product) => (
              <StorefrontDigitalProductCard
                key={product.id}
                username={username}
                product={product}
                interactive={interactive}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}