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
  const editHref = `/dashboard/products/${product.id}`
  const description = product.description?.trim() || 'No description yet.'
  const hasFile = Boolean(product.file_path)

  return (
    <li className="card card-hover rounded-xl p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <Link
          to={editHref}
          aria-label={`Edit ${product.title}`}
          className="relative block size-14 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-secondary transition-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:scale-[0.97] motion-reduce:transform-none"
        >
          {product.thumbnail_url ? (
            <img src={product.thumbnail_url} alt="" className="size-full object-cover" loading="lazy" />
          ) : (
            <span className="flex size-full items-center justify-center text-muted">
              <ImageOff className="size-5" aria-hidden="true" />
            </span>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <h3 className="min-w-0 flex-1 truncate">
                <Link
                  to={editHref}
                  className="text-[15px]/[22px] font-semibold tracking-tight text-foreground transition-colors hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {product.title}
                </Link>
              </h3>
              <div className="shrink-0">
                <StatusPill tone={meta.tone} label={meta.label} />
              </div>
            </div>
            <Amount
              value={product.price}
              className="shrink-0 text-[15px]/[22px] font-semibold tracking-tight"
            />
          </div>

          <p className="mt-1.5 line-clamp-2 text-xs leading-4 text-muted">{description}</p>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-4 text-muted">
            <span className="inline-flex items-center gap-1">
              <FileText className="size-3.5" aria-hidden="true" />
              {hasFile ? 'File attached' : 'No file'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Updated {timeAgo(product.updated_at)}</span>
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-separator/70 pt-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <MerchTagButton
                size="sm"
                tag="is_featured"
                active={product.is_featured}
                pending={tags.isPending}
                onToggle={() =>
                  tags.mutate({ item: product, tag: 'is_featured', on: !product.is_featured })
                }
              />
              <MerchTagButton
                size="sm"
                tag="is_bestseller"
                active={product.is_bestseller}
                pending={tags.isPending}
                onToggle={() =>
                  tags.mutate({ item: product, tag: 'is_bestseller', on: !product.is_bestseller })
                }
              />
            </div>
            <div className="shrink-0">
              <ProductStatusActions product={product} />
            </div>
          </div>
        </div>
      </div>
    </li>
  )
}