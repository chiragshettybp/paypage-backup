import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { formatInrWhole } from '../../../lib/format'
import { productGradient } from '../lib/storefront'
import type { StorefrontProduct } from '../../../lib/types'
import { StorefrontMerchBadges } from './StorefrontMerchBadges'

interface StorefrontDigitalProductCardProps {
  username: string
  product: StorefrontProduct
  interactive?: boolean
  compact?: boolean
}

export function StorefrontDigitalProductCard({
  username,
  product,
  interactive = true,
  compact = false,
}: StorefrontDigitalProductCardProps) {
  const titleId = useId()
  const [imgBroken, setImgBroken] = useState(false)
  const usesGradient = !product.thumbnail_url || imgBroken

  const card = (
    <>
      <div>
        <div
          className={
            compact
              ? 'relative mb-2 h-16 w-full overflow-hidden rounded-lg shadow-xs'
              : 'relative mb-2.5 h-24 w-full overflow-hidden rounded-xl shadow-xs'
          }
          style={usesGradient ? { backgroundImage: productGradient(product.id) } : undefined}
        >
          <StorefrontMerchBadges
            featured={product.is_featured}
            bestseller={product.is_bestseller}
            className="absolute left-1.5 top-1.5 z-10 flex flex-wrap gap-1"
          />
          {usesGradient ? (
            <>
              <div className="absolute inset-0 flex flex-col justify-between p-2 text-white">
                {compact ? (
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <FileText className="h-3.5 w-3.5 text-white/90" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate">{product.title}</span>
                  </span>
                ) : (
                  <>
                    <span className="self-end font-mono text-xs text-white/80">Digital download</span>
                      <span className="flex items-center gap-1.5 text-white">
                      <FileText className="h-5 w-5 text-white/90" strokeWidth={2} aria-hidden="true" />
                      <span className="truncate text-left text-xs font-semibold text-white">
                        {product.title}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </>
          ) : (
            <img
              src={product.thumbnail_url ?? undefined}
              alt=""
              loading="lazy"
              onError={() => setImgBroken(true)}
              className="size-full object-cover"
            />
          )}
        </div>
        <h3
          id={titleId}
          className={compact ? 'mb-1 line-clamp-2 text-xs font-bold leading-4 tracking-tight' : 'mb-1 line-clamp-2 text-sm font-bold leading-5 tracking-tight'}
          style={{ color: 'var(--storefront-primary-text)' }}
        >
          {product.title}
        </h3>
        {!compact && product.description?.trim() ? (
          <p
            className="line-clamp-2 text-xs font-medium leading-4"
            style={{ color: 'var(--storefront-secondary-text)' }}
          >
            {product.description}
          </p>
        ) : null}
      </div>
      <div
        className={compact ? 'mt-2 flex items-center justify-between border-t pt-2' : 'mt-2.5 flex items-center justify-between border-t pt-2.5'}
        style={{ borderColor: 'var(--storefront-card-border)' }}
      >
        <span
          className={compact ? 'text-xs font-extrabold tabular-nums' : 'text-sm font-extrabold tabular-nums'}
          style={{ color: 'var(--storefront-primary-text)' }}
        >
          {formatInrWhole(product.price)}
        </span>
        <span
          className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold leading-4 transition-standard press-strong motion-reduce:transform-none"
          style={{ backgroundColor: 'var(--storefront-button-bg)', color: 'var(--storefront-button-text)' }}
        >
          <span>Get</span>
          <svg className="h-2.5 w-2.5 fill-current" viewBox="0 0 20 20" aria-hidden="true">
            <path
              clipRule="evenodd"
              d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z"
              fillRule="evenodd"
            />
          </svg>
        </span>
      </div>
    </>
  )

  const classes = compact
    ? 'flex w-auto cursor-pointer flex-col justify-between rounded-2xl border p-3 shadow-xs transition-shadow hover:shadow-md'
    : 'flex w-[230px] flex-shrink-0 cursor-pointer flex-col justify-between rounded-2xl border p-4 shadow-sm transition-shadow hover:shadow-md'
  const style = {
    backgroundColor: 'var(--storefront-card-bg)',
    borderColor: 'var(--storefront-card-border)',
  }

  const href = `/@${username}/product/${product.id}`

  if (interactive) {
    return (
      <li>
        <Link to={href} aria-labelledby={titleId} className={classes} style={style}>
          {card}
        </Link>
      </li>
    )
  }
  return (
    <li>
      <a href={href} target="_blank" rel="noreferrer" aria-labelledby={titleId} className={classes} style={style}>
        {card}
      </a>
    </li>
  )
}