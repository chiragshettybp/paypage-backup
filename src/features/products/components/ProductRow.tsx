import { Link } from 'react-router-dom'
import { FileText, ImageOff } from 'lucide-react'
import { Amount } from '../../../components/ui/Amount'
import { StatusPill } from '../../../components/ui/StatusPill'
import { MerchTagButton } from '../../../components/ui/MerchTagButton'
import { timeAgo } from '../../../lib/format'
import type { Product } from '../../../lib/types'
import { PRODUCT_STATUS_META } from '../lib/productForm'
import { ProductStatusActions } from './ProductStatusActions'
import { useProductTags } from '../hooks/useProductMutations'

export function ProductRow({ product }: { product: Product }) {
  const meta = PRODUCT_STATUS_META[product.status]
  const tags = useProductTags()

  return (
    <li className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-secondary/50">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-secondary">
        {product.thumbnail_url ? (
          <img
            src={product.thumbnail_url}
            alt=""
            className="size-full object-cover"
            loading="lazy"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-muted">
            <ImageOff className="size-5" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/dashboard/products/${product.id}`}
            className="truncate rounded text-sm font-semibold leading-5 tracking-tight text-foreground hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {product.title}
          </Link>
          <StatusPill tone={meta.tone} label={meta.label} />
        </div>
        <p className="mt-0.5 line-clamp-1 text-xs leading-4 text-muted">
          {product.description?.trim() || 'No description yet.'}
        </p>
        <div className="mt-1 flex items-center gap-2 text-xs leading-4 text-muted">
          <span className="inline-flex items-center gap-1">
            <FileText className="size-3.5" aria-hidden="true" />
            {product.file_path ? 'File attached' : 'No file'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Updated {timeAgo(product.updated_at)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <MerchTagButton
            tag="is_featured"
            active={product.is_featured}
            pending={tags.isPending}
            onToggle={() =>
              tags.mutate({ item: product, tag: 'is_featured', on: !product.is_featured })
            }
          />
          <MerchTagButton
            tag="is_bestseller"
            active={product.is_bestseller}
            pending={tags.isPending}
            onToggle={() =>
              tags.mutate({ item: product, tag: 'is_bestseller', on: !product.is_bestseller })
            }
          />
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <Amount value={product.price} className="text-sm font-semibold" />
        <ProductStatusActions product={product} />
      </div>
    </li>
  )
}
