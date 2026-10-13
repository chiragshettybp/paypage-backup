import { storefrontBadge } from '../../lib/badges'
import { cn } from '../../lib/utils'
import type { StorefrontBadgeId } from '../../lib/types'

interface StorefrontBadgeImageProps {
  id: StorefrontBadgeId
  /** Sizing classes for the image. Defaults to a header-sized mark. */
  className?: string
}

/**
 * One storefront badge, rendered as its catalogue artwork. The PNG carries the
 * badge's own styling, so there is no text chip, icon or colour here — the same
 * image is used by the builder preview, the profile header and detail pages.
 */
export function StorefrontBadgeImage({ id, className = 'h-8 w-auto' }: StorefrontBadgeImageProps) {
  const def = storefrontBadge(id)
  if (!def) return null
  return (
    <img
      src={def.image}
      alt={def.label}
      loading="lazy"
      decoding="async"
      className={cn('shrink-0 object-contain', className)}
    />
  )
}

interface StorefrontBadgeImagesProps {
  ids: StorefrontBadgeId[]
  className?: string
  /** Sizing classes forwarded to each image. */
  imageClassName?: string
}

/** A compact row of the selected storefront badges. Renders nothing when empty. */
export function StorefrontBadgeImages({ ids, className, imageClassName }: StorefrontBadgeImagesProps) {
  if (ids.length === 0) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {ids.map((id) => (
        <StorefrontBadgeImage key={id} id={id} className={imageClassName} />
      ))}
    </div>
  )
}
