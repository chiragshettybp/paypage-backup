import { Link } from 'react-router-dom'
import { PackageOpen } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import type { StorefrontProduct } from '../../../lib/types'

interface StorefrontProductCardProps {
  username: string
  product: StorefrontProduct
}

export function StorefrontProductCard({ username, product }: StorefrontProductCardProps) {
  return (
    <li className="group">
      <Link
        to={`/@${username}/product/${product.id}`}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-secondary">
          {product.thumbnail_url ? (
            <img
              src={product.thumbnail_url}
              alt=""
              loading="lazy"
              className="size-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-muted">
              <PackageOpen className="size-8" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-2 text-sm font-semibold text-foreground">{product.title}</h3>
          {product.description?.trim() ? (
            <p className="line-clamp-2 text-xs text-muted">{product.description}</p>
          ) : null}
          <div className="mt-auto flex items-center justify-between pt-1">
            <Amount value={product.price} className="text-sm font-semibold" />
            <span className="text-xs font-medium text-accent">View details</span>
          </div>
        </div>
      </Link>
    </li>
  )
}
