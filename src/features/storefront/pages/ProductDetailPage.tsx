import { useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { Button } from '@heroui/react'
import { PackageOpen } from 'lucide-react'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { StorefrontSkeleton } from '../components/StorefrontSkeleton'
import { StorefrontTheme } from '../components/StorefrontTheme'
import { PageDetailShell } from '../components/PageDetailShell'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'
import { BackToStorefront, StorefrontMiniHeader } from '../components/StorefrontMiniHeader'
import { StorefrontMerchBadges } from '../components/StorefrontMerchBadges'
import { PricingLabel } from '../../../components/ui/PricingLabel'
import { usePublicProduct } from '../hooks/usePublicItem'
import { useStorefrontHeader } from '../hooks/useStorefront'
import { usePublicStorefrontRealtime } from '../hooks/useStorefrontRealtime'
import { usePublishedPageCustomization, useRelatedPublicItems } from '../../pages/hooks/usePublicPage'
import { PageRenderer } from '../../pages/render/PageRenderer'
import { buildPageThemeVars } from '../../pages/lib/tokens'
import { StickyPurchaseBar } from '../../pages/components/StickyPurchaseBar'
import { AnimatedBackground } from '../../pages/components/AnimatedBackground'
import { DEFAULT_PAGE_ANIMATION } from '../../pages/lib/animationPresets'
import { parseUsernameParam, resolveStorefrontConfig } from '../lib/storefront'
import { pageDesignTokensFromStorefrontTheme, storefrontThemeVars, withStorefrontColors } from '../lib/themeVars'
import { isUUID } from '../../../lib/validators'
import { useAuth } from '../../../hooks/useAuth'
import { clipDescription, useSeo } from '../../../lib/seo'

export function ProductDetailPage() {
  const { username: rawUsername, productId: rawProductId } = useParams()
  const username = parseUsernameParam(rawUsername)
  const productId = rawProductId && isUUID(rawProductId) ? rawProductId : null
  const navigate = useNavigate()
  const { user } = useAuth()

  // Real height of the sticky purchase bar, so page content can reserve exactly
  // that much space and nothing is ever hidden behind it.
  // Initialized to a reasonable mobile estimate (~140px) to prevent layout shift
  // before the first measurement completes.
  const [barHeight, setBarHeight] = useState(140)
  const [isStarting, setIsStarting] = useState(false)

  const header = useStorefrontHeader(username)
  const creatorId = header.data?.profile.id ?? null
  usePublicStorefrontRealtime(username, creatorId)
  const productQuery = usePublicProduct(creatorId, productId)
  const pageQuery = usePublishedPageCustomization('product', productId)
  const published = pageQuery.data?.published_config ?? null
  const wantsRelated = Boolean(published?.sections.some((s) => s.visible && s.type === 'related'))
  const relatedQuery = useRelatedPublicItems(creatorId, 'product', productId ?? '', wantsRelated)

  const product = productQuery.data
  useSeo(
    product
      ? {
          title: `${product.title} · @${username}`,
          description: clipDescription(
            product.description || `Buy ${product.title} from @${username} on PayPage.`,
          ),
          path: `/@${username}/product/${productId}`,
          image: product.thumbnail_url ?? undefined,
          type: 'product',
        }
      : { noindex: true },
  )

  const isLoading =
    !username ||
    !productId ||
    header.isLoading ||
    pageQuery.isLoading ||
    (Boolean(creatorId) && productQuery.isLoading)
  const isError = header.isError || productQuery.isError

  if (!username || !productId) return <StorefrontUnavailable username={username} />

  if (isLoading) return <StorefrontSkeleton />

  if (isError) {
    return (
      <div className="page-narrow page-pad-airy">
        <ErrorState
          title="We couldn’t load this product"
          description="Check your connection and try again."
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
            description="The creator removed it or made it private."
          />
        </div>
      </StorefrontTheme>
    )
  }

  const isOwn = Boolean(user && user.id === creatorId)

  if (published) {
    // Page studio keeps layout/typography; colours come from the storefront
    // theme so the detail page belongs to the same branded page as the hub.
    const themedConfig = { ...published, design: withStorefrontColors(published.design, config.theme) }
    const pageVars = buildPageThemeVars(themedConfig.design)
    const buy = () => {
      // One checkout request per tap: the bar stays disabled while the SPA
      // navigates to the checkout owned product id.
      if (isStarting || isOwn) return
      setIsStarting(true)
      navigate(`/checkout/product/${product.id}`)
    }
    const note = isOwn ? 'Preview only — buyers see Buy now here.' : null
    return (
      <PageDetailShell
        username={username}
        profile={profile}
        theme={config.theme}
        accentColor={config.accentColor}
        animation={themedConfig.animation}
        config={themedConfig}
        barHeight={barHeight}
        shellTestId="product-page-shell"
        surfaceTestId="product-content-surface"
        stickyBar={
          <StickyPurchaseBar
            priceFields={product}
            ctaLabel="Buy now"
            note={note}
            isDisabled={isOwn}
            isPending={isStarting}
            onPurchase={buy}
            themeVars={pageVars}
            onHeightChange={setBarHeight}
          />
        }
      >
        <PageRenderer
          entityType="product"
          entity={product}
          config={themedConfig}
          author={{ name: profile.name, username: profile.username, avatarUrl: profile.avatar_url, bio: profile.bio }}
          mode="public"
          related={relatedQuery.data ?? []}
          hrefForRelated={(item) =>
            `/${username}/${item.entityType === 'product' ? 'product' : 'session'}/${item.id}`
          }
          cta={
            <div className="hidden cq-lg:block">
              <div className="w-full">
                <Button
                  fullWidth
                  size="lg"
                  variant="primary"
                  className="min-h-12"
                  isDisabled={isOwn}
                  aria-describedby="product-buy-hint"
                  onPress={buy}
                >
                  Buy now
                </Button>
                <p
                  id="product-buy-hint"
                  className="mt-2 text-center text-xs leading-4"
                  style={{ color: 'var(--page-muted)' }}
                >
                  {note ?? 'Instant access after payment'}
                </p>
              </div>
            </div>
          }
        />
      </PageDetailShell>
    )
  }

  const defaultPageVars = buildPageThemeVars(pageDesignTokensFromStorefrontTheme(config.theme))

  return (
    <StorefrontTheme accentColor={config.accentColor}>
      <div
        style={{
          ...storefrontThemeVars(config.theme),
          ...defaultPageVars,
          background: 'var(--storefront-page-bg)',
          paddingBottom: `${barHeight + 8}px`,
        }}
        className="relative isolate min-h-screen"
      >
        {/* 1. Hero: animated bars + creator header. The floor sits just under the
            header content so the bars never collapse, and the content — not the
            floor — sets the real height. */}
        <div className="relative min-h-[110px] sm:min-h-[120px]">
          <AnimatedBackground
            preset={DEFAULT_PAGE_ANIMATION.preset}
            enabled={DEFAULT_PAGE_ANIMATION.enabled}
            intensity={DEFAULT_PAGE_ANIMATION.intensity}
          />
          <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-[45px] pt-6 sm:px-6 sm:pb-[53px] sm:pt-8">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3">
            <BackToStorefront username={username} />
            <StorefrontMiniHeader profile={profile} username={username} accent={config.theme.accent} />
          </div>
          </div>
        </div>

        {/* 2. Full-bleed content card overlapping the hero's lower edge. */}
        <div className="relative z-20 -mt-10 sm:-mt-12">
          <div className="rounded-t-[1.75rem] bg-surface shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.35)] sm:rounded-t-[2rem]">
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
              <div className="grid gap-8 lg:grid-cols-2">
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
                <PricingLabel fields={product} size="lg" showSuggestion showCompareAt />
                <StorefrontMerchBadges
                  featured={product.is_featured}
                  bestseller={product.is_bestseller}
                  variant="image"
                />
              </span>
            </div>

            {product.description?.trim() ? (
              <div className="whitespace-pre-line text-sm leading-6 text-muted">
                {product.description}
              </div>
            ) : (
              <p className="text-sm leading-5 text-muted">You'll get instant access after payment.</p>
            )}

            <div className="rounded-xl border border-border bg-surface p-4 shadow-sm sm:p-5">
              <Button
                fullWidth
                size="lg"
                variant="primary"
                className="min-h-12 hidden lg:block"
                isDisabled={isOwn}
                aria-describedby="product-buy-hint"
                onPress={() => navigate(`/checkout/product/${product.id}`)}
              >
                Buy now
              </Button>
              {isOwn ? (
                <p id="product-buy-hint" className="mt-2 text-center text-xs leading-4 text-muted">
                  Preview only — buyers see Buy now here.
                </p>
              ) : (
                <p id="product-buy-hint" className="mt-2 text-center text-xs leading-4 text-muted">
                  Secure checkout · Instant access
                </p>
              )}
            </div>
          </div>
        </div>
        </div>
        </div>
        </div>

        <StickyPurchaseBar
          priceFields={product}
          ctaLabel="Buy now"
          note={isOwn ? 'Preview only — buyers see Buy now here.' : null}
          isDisabled={isOwn}
          isPending={false}
          onPurchase={() => navigate(`/checkout/product/${product.id}`)}
          themeVars={defaultPageVars}
          onHeightChange={setBarHeight}
        />
      </div>
    </StorefrontTheme>
  )
}


