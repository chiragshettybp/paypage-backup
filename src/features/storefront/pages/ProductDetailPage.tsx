import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@heroui/react'
import { PackageOpen } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { formatInrWhole } from '../../../lib/format'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { BackToStorefront, StorefrontMiniHeader } from '../components/StorefrontMiniHeader'
import { StorefrontMerchBadges } from '../components/StorefrontMerchBadges'
import { usePublicProduct } from '../hooks/usePublicItem'
import { useStorefrontHeader } from '../hooks/useStorefront'
import { usePublicStorefrontRealtime } from '../hooks/useStorefrontRealtime'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'
import { storefrontThemeVars } from '../lib/themeVars'
import { isUUID } from '../../../lib/validators'
import { useAuth } from '../../../hooks/useAuth'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'

export function ProductDetailPage() {
  const { username: rawUsername, productId: rawProductId } = useParams()
  const username = parseUsernameParam(rawUsername)
  const productId = rawProductId && isUUID(rawProductId) ? rawProductId : null
  const navigate = useNavigate()
  const { user } = useAuth()

  const header = useStorefrontHeader(username)
  const creatorId = header.data?.profile.id ?? null
  usePublicStorefrontRealtime(username, creatorId)
  const productQuery = usePublicProduct(creatorId, productId)

  const product = productQuery.data
  useDocumentTitle(product ? `${product.title} · @${username}` : '@PayPage')

  const isLoading =
    !username || !productId || header.isLoading || (Boolean(creatorId) && productQuery.isLoading)
  const isError = header.isError || productQuery.isError

  if (!username || !productId) return <StorefrontUnavailable username={username} />

  if (isLoading) return <StorefrontSkeleton />

  if (isError) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn’t load this product"
          description="Something went wrong on our end. Please try again."
          isRetrying={header.isFetching || productQuery.isFetching}
          onRetry={() => {
            void header.refetch()
            void productQuery.refetch()
          }}
        />
      </div>
    )
  }

  const profile = header.data?.profile
  if (!profile || !profile.storefront_visible) {
    return <StorefrontUnavailable username={username} />
  }

  const config = resolveStorefrontConfig(header.data?.config ?? null)

  if (!product) {
    return (
      <StorefrontTheme accentColor={config.accentColor}>
        <div className="page-narrow page-pad-airy">
          <div className="mb-6">
            <BackToStorefront username={username} />
          </div>
          <EmptyState
            icon={PackageOpen}
            title="This product isn’t available"
            description="It may have been unpublished or removed by the creator."
          />
        </div>
      </StorefrontTheme>
    )
  }

  const isOwn = Boolean(user && user.id === creatorId)

  return (
    <StorefrontTheme accentColor={config.accentColor}>
      <div
        style={{ ...storefrontThemeVars(config.theme), background: 'var(--storefront-page-bg)' }}
        className="min-h-screen"
      >
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
          <BackToStorefront username={username} />
          <div className="mt-4">
            <StorefrontMiniHeader profile={profile} username={username} accent={config.theme.accent} />
          </div>

          <div className="mt-6 grid gap-8 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-border bg-surface-secondary shadow-sm">
            <div className="aspect-[4/3] w-full">
              {product.thumbnail_url ? (
                <img
                  src={product.thumbnail_url}
                  alt={product.title}
                  className="size-full object-cover"
                />
              ) : (
                <span className="flex size-full items-center justify-center text-muted">
                  <PackageOpen className="size-10" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-5">
            <div className="space-y-2">
              <h1 className="text-balance text-2xl font-bold leading-8 tracking-tight text-foreground sm:text-3xl sm:leading-9">
                {product.title}
              </h1>
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-semibold tabular-nums text-foreground">
                  {formatInrWhole(product.price)}
                </span>
                <StorefrontMerchBadges
                  featured={product.is_featured}
                  bestseller={product.is_bestseller}
                />
              </span>
            </div>

            {product.description?.trim() ? (
              <div className="whitespace-pre-line text-sm leading-6 text-muted">
                {product.description}
              </div>
            ) : (
              <p className="text-sm leading-5 text-muted">This is a digital product. You’ll get access right after payment.</p>
            )}

            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
              <Button
                fullWidth
                size="lg"
                variant="primary"
                className="min-h-12"
                isDisabled={isOwn}
                aria-describedby="product-buy-hint"
                onPress={() => navigate(`/checkout/product/${product.id}`)}
              >
                Buy now
              </Button>
              {isOwn ? (
                <p id="product-buy-hint" className="mt-2 text-center text-xs leading-4 text-muted">
                  This is your own product, so you can’t buy it. Buyers see this button.
                </p>
              ) : (
                <p id="product-buy-hint" className="mt-2 text-center text-xs leading-4 text-muted">
                  Secure checkout · Instant access after payment
                </p>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
    </StorefrontTheme>
  )
}
