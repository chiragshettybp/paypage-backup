import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, PackageX } from 'lucide-react'
import { Button, toast } from '@heroui/react'
import { PageHeader } from '../../../components/ui/PageHeader'
import { ErrorState } from '../../../components/ui/ErrorState'
import { EmptyState } from '../../../components/ui/EmptyState'
import { PageSkeleton } from '../../../components/ui/LoadingState'
import { StatusPill } from '../../../components/ui/StatusPill'
import { MerchTagChips } from '../../../components/ui/MerchTagChips'
import { formatDateTime } from '../../../lib/format'
import { ProductForm } from '../components/ProductForm'
import { ProductStatusActions } from '../components/ProductStatusActions'
import { CustomizePageButton } from '../../pages/components/CustomizePageButton'
import { PRODUCT_STATUS_META, productToFormValues, type ProductFormValues } from '../lib/productForm'
import { useProduct, useUpdateProduct } from '../hooks/useProductMutations'

export function ProductEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: product, isLoading, isFetching, isError, refetch } = useProduct(id)
  const updateMutation = useUpdateProduct()

  const initialValues = useMemo<ProductFormValues | null>(
    () => (product ? productToFormValues(product) : null),
    [product],
  )

  async function handleSubmit(values: ProductFormValues) {
    if (!product) return
    try {
      await updateMutation.mutateAsync({ values, previous: product })
      toast.success('Product updated.')
    } catch (error) {
      toast.danger(error instanceof Error ? error.message : 'Could not update the product.')
    }
  }

  if (isLoading) return <PageSkeleton />

  if (isError) {
    return (
      <ErrorState
        title="We couldn’t load this product"
        description="Something went wrong while fetching the product. Please try again."
        isRetrying={isFetching}
        onRetry={() => refetch()}
      />
    )
  }

  if (!product || !initialValues) {
    return (
      <div className="space-y-6">
        <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=products')}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to products
        </Button>
        <EmptyState
          icon={PackageX}
          title="Product not found"
          description="This product may have been deleted, or it doesn’t belong to your account."
          action={
            <Button onPress={() => navigate('/dashboard?view=products')}>Back to products</Button>
          }
        />
      </div>
    )
  }

  const meta = PRODUCT_STATUS_META[product.status]

  return (
    <div className="space-y-6">
      <Button variant="tertiary" size="md" className="min-h-11 self-start" onPress={() => navigate('/dashboard?view=products')}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to products
      </Button>

      <PageHeader
        title={product.title}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPill tone={meta.tone} label={meta.label} />
            <MerchTagChips isFeatured={product.is_featured} isBestseller={product.is_bestseller} />
            <span className="text-xs text-muted">
              Created {formatDateTime(product.created_at)} · Updated {formatDateTime(product.updated_at)}
            </span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <CustomizePageButton entityType="product" entityId={product.id} />
            <ProductStatusActions product={product} />
          </div>
        }
      />

      <ProductForm
        initialValues={initialValues}
        onSubmit={handleSubmit}
        isSubmitting={updateMutation.isPending}
        submitLabel="Save changes"
        requireFile={product.status === 'published'}
        onCancel={() => navigate('/dashboard?view=products')}
      />
    </div>
  )
}
