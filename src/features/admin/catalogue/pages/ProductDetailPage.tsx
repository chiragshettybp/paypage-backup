import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BadgeCheck,
  Download,
  FileBox,
  Gavel,
  Star,
  TrendingUp,
} from 'lucide-react'
import { Button } from '@heroui/react'
import { PageHeader } from '../../../../components/ui/PageHeader'
import { StatGrid } from '../../../../components/ui/StatGrid'
import { PageMetaBar } from '../../../../components/admin/PageMetaBar'
import { StatusPill } from '../../../../components/ui/StatusPill'
import { Amount } from '../../../../components/ui/Amount'
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog'
import { ErrorState } from '../../../../components/ui/ErrorState'
import { ListSkeleton, StatCardSkeleton } from '../../../../components/ui/LoadingState'
import { StatCard } from '../../../dashboard/components/StatCard'
import { formatDateTime, formatInr } from '../../../../lib/format'
import {
  formatPricingLabel,
  formatPricingMode,
  getDisplayPrice,
  toPricingConfig,
} from '../../../../lib/pricing'
import { useAdminProduct, useModerateProduct } from '../hooks/useAdminCatalogue'
import { merchandisingMeta, productStatusMeta } from '../lib/catalogueMeta'
import { useAdminPin } from '../../pin/context/AdminPinProvider'
import { ProductFilePreview } from '../components/ProductFilePreview'

type ModerationAction =
  | 'archive'
  | 'publish'
  | 'restore'
  | 'toggle-featured'
  | 'toggle-bestseller'

function isModerationAction(value: string | null): value is ModerationAction {
  return (
    value === 'archive' ||
    value === 'publish' ||
    value === 'restore' ||
    value === 'toggle-featured' ||
    value === 'toggle-bestseller'
  )
}

export function ProductDetailPage() {
  const params = useParams<{ id: string }>()
  const productId = params.id ?? ''
  const pin = useAdminPin()

  const detail = useAdminProduct(productId)
  const moderate = useModerateProduct()

  const [confirm, setConfirm] = useState<string | null>(null)
  const busy = moderate.isPending

  const product = detail.data?.product ?? null
  const creator = detail.data?.creator ?? null
  const sales = detail.data?.sales ?? null
  const accessCount = detail.data?.access_count ?? 0
  const pricingConfig = useMemo(() => toPricingConfig(product ?? {}), [product])

  const confirmCopy = useMemo(() => {
    if (!product || !confirm || !isModerationAction(confirm)) return null
    const title = product.title || 'this product'
    switch (confirm) {
      case 'archive':
        return {
          title: 'Archive this product?',
          description: (
            <>
              “{title}” will be hidden from storefronts and checkout immediately. Order history,
              downloads and revenue calculations are preserved. Type the product title to confirm.
            </>
          ),
          confirmLabel: 'Archive product',
          tone: 'danger' as const,
          confirmType: { label: 'Type the product title to confirm', value: title },
        }
      case 'publish':
        return {
          title: 'Publish this product?',
          description: (
            <>“{title}” becomes visible on the creator’s storefront and can be purchased again.</>
          ),
          confirmLabel: 'Publish product',
          tone: 'default' as const,
        }
      case 'restore':
        return {
          title: 'Restore this product?',
          description: (
            <>“{title}” becomes visible on the creator’s storefront and can be purchased again.</>
          ),
          confirmLabel: 'Restore product',
          tone: 'default' as const,
        }
      case 'toggle-featured':
        return {
          title: product.is_featured ? 'Remove “Featured”?' : 'Mark as “Featured”?',
          description: product.is_featured
            ? 'The product will no longer be surfaced as featured on storefronts.'
            : 'The product will be surfaced as featured on storefronts.',
          confirmLabel: product.is_featured ? 'Remove featured' : 'Mark featured',
          tone: 'default' as const,
        }
      case 'toggle-bestseller':
        return {
          title: product.is_bestseller ? 'Remove “Bestseller”?' : 'Mark as “Bestseller”?',
          description: product.is_bestseller
            ? 'The product will no longer be surfaced as a bestseller.'
            : 'The product will be surfaced as a bestseller on storefronts.',
          confirmLabel: product.is_bestseller ? 'Remove bestseller' : 'Mark bestseller',
          tone: 'default' as const,
        }
      default:
        return null
    }
  }, [confirm, product])

  function runConfirm() {
    if (!product || !confirm || !isModerationAction(confirm)) return
    const id = { product_id: product.id }
    switch (confirm) {
      case 'archive':
        moderate.run({ ...id, status: 'archived' })
        break
      case 'publish':
        moderate.run({ ...id, status: 'published' })
        break
      case 'restore':
        moderate.run({ ...id, status: 'published' })
        break
      case 'toggle-featured':
        moderate.run({ ...id, is_featured: !product.is_featured })
        break
      case 'toggle-bestseller':
        moderate.run({ ...id, is_bestseller: !product.is_bestseller })
        break
    }
    setConfirm(null)
  }

  if (detail.isLoading) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </StatGrid>
        <ListSkeleton rows={3} />
      </div>
    )
  }

  if (detail.isError || !product || !creator) {
    return (
      <div className="space-y-6">
        <DetailBackLink />
        <ErrorState
          title="We couldn’t load this product"
          description="It may no longer exist, or something went wrong while fetching the record. Please go back and try again."
          isRetrying={detail.isFetching}
          onRetry={() => void detail.refetch()}
          action={
            <Button variant="secondary" size="md" className="min-h-11" onPress={() => void detail.refetch()}>
              Reload
            </Button>
          }
        />
      </div>
    )
  }

  const status = productStatusMeta(product.status)
  const merch = merchandisingMeta(product.is_featured, product.is_bestseller)

  const statusActions: ReadonlyArray<{
    key: ModerationAction
    title: string
    description: string
    buttonLabel: string
    buttonTone: 'primary' | 'secondary' | 'danger'
  }> =
    product.status === 'archived'
      ? [
          {
            key: 'restore',
            title: 'Restore to published',
            description: 'Make this product purchasable again and visible across the platform.',
            buttonLabel: 'Restore',
            buttonTone: 'primary',
          },
        ]
      : product.status === 'draft'
        ? [
            {
              key: 'publish',
              title: 'Publish product',
              description: 'Make this product purchasable and visible on the creator’s storefront.',
              buttonLabel: 'Publish',
              buttonTone: 'primary',
            },
          ]
        : [
            {
              key: 'archive',
              title: 'Archive product',
              description: 'Hide this product from storefronts and checkout immediately. History is preserved.',
              buttonLabel: 'Archive',
              buttonTone: 'danger',
            },
          ]

  return (
    <div className="space-y-6">
      <DetailBackLink />

      <PageHeader
        title={product.title}
        description={
          creator.name || (creator.username ? `@${creator.username}` : 'Unknown creator')
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={status.tone} label={status.label} />
            <StatusPill tone={merch.tone} label={merch.label} />
          </div>
        }
      />
      <PageMetaBar
        sources={[
          { label: 'Revenue = paid-order fee snapshots', kind: 'derived' },
          { label: `Pricing ${formatPricingLabel(pricingConfig)}`, kind: 'authoritative' },
          { label: 'Updated ' + formatDateTime(product.updated_at), kind: 'authoritative' },
        ]}
      />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={TrendingUp}
          label="Paid gross"
          value={<Amount value={sales?.paid_gross} />}
          hint={`${sales?.paid_units ?? 0} paid of ${sales?.orders_count ?? 0} orders`}
          source={{ label: 'Order-derived', kind: 'derived' }}
        />
        <StatCard
          icon={Download}
          label="Net to creator"
          value={<Amount value={sales?.net} />}
          hint={`${sales?.commission ?? 0} commission · ${sales?.transaction_fees ?? 0} fees`}
          source={{ label: 'After platform take', kind: 'derived' }}
        />
        <StatCard
          icon={FileBox}
          label="Deliveries"
          value={accessCount}
          hint="Rows in product_access"
          source={{ label: 'Authoritative count', kind: 'derived' }}
        />
        <StatCard
          icon={BadgeCheck}
          label="Orders"
          value={sales?.orders_count ?? 0}
          hint="Across all statuses"
          source={{ label: 'Full purchase ledger', kind: 'derived' }}
        />
      </StatGrid>

      <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
              <Gavel className="size-4 text-muted" aria-hidden="true" />
              Moderation & merchandising
            </h2>
            <p className="mt-1 text-xs leading-4 text-muted">
              PIN-protected and recorded in the audit trail. Price and description are never modified.
            </p>
          </div>
          {!pin.sessionVerified ? (
            <span className="text-xs leading-4 text-muted">Enter your PIN to unlock moderation actions.</span>
          ) : null}
        </div>
        <ul className="mt-4 divide-y divide-separator">
          {statusActions.map((action) => (
            <ModerationRow
              key={action.key}
              title={action.title}
              description={action.description}
              buttonLabel={action.buttonLabel}
              buttonTone={action.buttonTone}
              isPending={busy}
              onPress={() => setConfirm(action.key)}
            />
          ))}
          <ModerationRow
            title={product.is_featured ? 'Remove “Featured” flag' : 'Mark as “Featured”'}
            description="Featured products are surfaced by the storefront merchandising sort."
            buttonLabel={product.is_featured ? 'Remove featured' : 'Mark featured'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm('toggle-featured')}
          />
          <ModerationRow
            title={product.is_bestseller ? 'Remove “Bestseller” flag' : 'Mark as “Bestseller”'}
            description="Bestsellers rank higher in the storefront merchandising sort."
            buttonLabel={product.is_bestseller ? 'Remove bestseller' : 'Mark bestseller'}
            buttonTone="secondary"
            isPending={busy}
            onPress={() => setConfirm('toggle-bestseller')}
          />
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Star className="size-4 text-muted" aria-hidden="true" />
            Listing
          </h2>
          <dl className="mt-3 space-y-2.5 text-sm leading-5">
            <InfoRow label="Status" value={status.label} />
            <InfoRow label="Pricing" value={formatPricingMode(pricingConfig)} />
            <InfoRow
              label={pricingConfig.type === 'fixed' ? 'Fixed price' : 'Minimum price'}
              value={
                pricingConfig.type === 'fixed'
                  ? pricingConfig.fixedPrice === 0
                    ? 'Free'
                    : formatInr(pricingConfig.fixedPrice)
                  : pricingConfig.minimumPrice === 0
                    ? 'Free minimum'
                    : formatInr(pricingConfig.minimumPrice)
              }
            />
            {pricingConfig.type === 'customer_decides' ? (
              <InfoRow
                label="Suggested price"
                value={
                  pricingConfig.suggestedPrice === null
                    ? 'Not set'
                    : formatInr(pricingConfig.suggestedPrice)
                }
              />
            ) : null}
            <InfoRow label="Public price" value={getDisplayPrice(pricingConfig)} />
            <InfoRow label="Created" value={formatDateTime(product.created_at)} />
            <InfoRow label="Updated" value={formatDateTime(product.updated_at)} />
            <InfoRow
              label="Owner"
              value={
                creator ? (
                  <Link
                    to={`/admin/creators/${creator.id}`}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    {creator.name || creator.username || 'Unknown creator'}
                  </Link>
                ) : undefined
              }
            />
            <InfoRow
              label="Description"
              value={product.description || 'No description'}
            />
          </dl>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Download className="size-4 text-muted" aria-hidden="true" />
            Fee breakdown {sales ? `· ${sales.paid_units} paid` : ''}
          </h2>
          {sales && sales.orders_count > 0 ? (
            <dl className="mt-3 space-y-2.5 text-sm leading-5">
              <InfoRow label="Gross (paid)" value={formatInr(sales.paid_gross)} />
              <InfoRow label="Platform commission" value={formatInr(sales.commission)} />
              <InfoRow label="Transaction fees" value={formatInr(sales.transaction_fees)} />
              <InfoRow label="Net to creator" value={formatInr(sales.net)} />
            </dl>
          ) : (
            <p className="mt-3 text-sm leading-5 text-muted">No paid orders yet for this product.</p>
          )}
        </section>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold leading-5 tracking-tight text-foreground">Product file</h2>
        <ProductFilePreview filePath={product.file_path} />
      </section>

      <ConfirmDialog
        isOpen={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null)
        }}
        title={confirmCopy?.title ?? 'Confirm action'}
        description={confirmCopy?.description}
        confirmLabel={confirmCopy?.confirmLabel}
        cancelLabel="Cancel"
        tone={confirmCopy?.tone}
        confirmType={confirmCopy?.confirmType}
        isPending={busy}
        onConfirm={runConfirm}
      />
    </div>
  )
}

function DetailBackLink() {
  return (
    <Link
      to="/admin?view=products"
      className="inline-flex items-center gap-2 text-sm leading-5 text-muted transition-colors hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Back to products
    </Link>
  )
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{value ?? '—'}</dd>
    </div>
  )
}

interface ModerationRowProps {
  title: string
  description: string
  buttonLabel: string
  buttonTone: 'primary' | 'secondary' | 'danger'
  isPending: boolean
  onPress: () => void
}

function ModerationRow({ title, description, buttonLabel, buttonTone, isPending, onPress }: ModerationRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1">
      <div className="min-w-0">
        <p className="text-sm font-medium leading-5 text-foreground">{title}</p>
        <p className="mt-0.5 text-xs leading-4 text-muted">{description}</p>
      </div>
      <Button
        variant={buttonTone}
        size="md"
        className="min-h-11"
        isDisabled={isPending}
        isPending={isPending}
        onPress={onPress}
      >
        {buttonLabel}
      </Button>
    </li>
  )
}